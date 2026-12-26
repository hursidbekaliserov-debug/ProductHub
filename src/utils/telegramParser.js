function formatPrice(amount, currency = 'UZS') {
  const num = Number(amount) || 0;
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  })
    .format(num)
    .replace(/,/g, ' ');
  return `${formatted} ${currency}`;
}

function escapeHtml(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function truncateText(text, maxLength) {
  if (!text || text.length <= maxLength) return text || '';
  return `${text.slice(0, Math.max(0, maxLength - 3)).trim()}...`;
}

/**
 * Formats a product into a Telegram HTML message or caption.
 * Telegram photo captions are limited to 1024 characters; text messages to 4096.
 */
function formatProductForTelegram(product, { isCaption = false } = {}) {
  const limit = isCaption ? 1024 : 4096;
  const lines = [];

  lines.push(`<b>${escapeHtml(product.name)}</b>`);
  lines.push(`💰 Narx: <b>${escapeHtml(formatPrice(product.price, product.currency))}</b>`);

  if (product.category) {
    lines.push(`🏷 Kategoriya: ${escapeHtml(product.category)}`);
  }
  if (product.sku) {
    lines.push(`🔢 SKU: <code>${escapeHtml(product.sku)}</code>`);
  }
  if (typeof product.stock === 'number' && product.stock > 0) {
    lines.push(`📦 Mavjud: ${product.stock} dona`);
  }

  const header = lines.join('\n');
  const desc = (product.description || '').trim();
  if (!desc) {
    return truncateText(header, limit);
  }

  const descPrefix = '\n\n📝 ';
  const available = limit - header.length - descPrefix.length;
  if (available <= 10) {
    return truncateText(header, limit);
  }

  const safeDesc = escapeHtml(desc);
  if (safeDesc.length <= available) {
    return `${header}${descPrefix}${safeDesc}`;
  }

  // Safely truncate raw description before escaping
  const rawTruncated = truncateText(desc, Math.max(10, Math.floor(available * 0.85)));
  return `${header}${descPrefix}${escapeHtml(rawTruncated)}`;
}

/**
 * Detects currency from a string like "150 000 so'm" or "$25"
 */
function detectCurrency(text = '') {
  const lower = text.toLowerCase();
  if (/(\$|usd|dollar)/.test(lower)) return 'USD';
  if (/(€|eur|euro|yevro)/.test(lower)) return 'EUR';
  if (/(₽|rub|ruble|rubl)/.test(lower)) return 'RUB';
  return 'UZS';
}

/**
 * Extracts a numeric price from text line or caption
 */
function extractPrice(text = '') {
  const patterns = [
    /(?:narx[i]?|price|стоимость|цена|summa)\s*[:\-–—]?\s*([\$€₽]?\s*\d[\d\s.,]*)\s*(?:uzs|usd|eur|rub|so['‘’`]?m|sum|\$|€|₽)?/i,
    /([\$€₽]\s*\d[\d\s.,]*)/i,
    /(\d[\d\s.,]{1,15})\s*(?:uzs|usd|eur|rub|so['‘’`]?m|sum)/i,
  ];

  for (const regex of patterns) {
    const match = text.match(regex);
    if (match) {
      const raw = match[1];
      const currency = detectCurrency(match[0]);
      const normalized = raw
        .replace(/[\$€₽\s]/g, '')
        .replace(/,(?=\d{3}\b)/g, '')
        .replace(/\.(?=\d{3}\b)/g, '')
        .replace(/,/g, '.');
      const num = parseFloat(normalized);
      if (Number.isFinite(num) && num >= 0) {
        return { price: num, currency, matched: match[0] };
      }
    }
  }
  return { price: 0, currency: 'UZS', matched: null };
}

/**
 * Parses a Telegram channel post text/caption into structured product fields.
 */
function parseTelegramPostText(rawText = '') {
  const cleanText = String(rawText || '').trim();
  if (!cleanText) {
    return {
      name: 'Nomsiz mahsulot (Telegram)',
      price: 0,
      currency: 'UZS',
      category: 'Umumiy',
      sku: '',
      stock: 0,
      description: '',
    };
  }

  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // First non-empty line is usually the product name (strip leading emojis/labels)
  const firstLine = lines[0]
    .replace(/^(?:mahsulot|nomi|product|title|товар)\s*[:\-–—]?\s*/i, '')
    .replace(/^[📦🛍🔥✨⭐💎🆕]+\s*/, '')
    .trim();

  const name = (firstLine || lines[0]).slice(0, 160);

  let price = 0;
  let currency = 'UZS';
  let category = 'Umumiy';
  let sku = '';
  let stock = 0;
  const descriptionLines = [];

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    const plain = line.replace(/^[💰🏷🔢📦📝ℹ️•\-–—]+\s*/, '').trim();

    if (/^(?:narx[i]?|price|цена|стоимость)\s*[:\-–—]?/i.test(plain)) {
      const extracted = extractPrice(plain);
      price = extracted.price;
      currency = extracted.currency;
      continue;
    }
    if (/^(?:kategoriya|category|bo['‘’`]?lim|категория)\s*[:\-–—]/i.test(plain)) {
      category = plain.replace(/^(?:kategoriya|category|bo['‘’`]?lim|категория)\s*[:\-–—]\s*/i, '').trim().slice(0, 80) || 'Umumiy';
      continue;
    }
    if (/^(?:sku|kod|code|artikul|артикул)\s*[:\-–—]/i.test(plain)) {
      sku = plain.replace(/^(?:sku|kod|code|artikul|артикул)\s*[:\-–—]\s*/i, '').trim().slice(0, 64);
      continue;
    }
    if (/^(?:mavjud|qoldiq|stock|soni|количество)\s*[:\-–—]/i.test(plain)) {
      const m = plain.match(/\d+/);
      if (m) stock = parseInt(m[0], 10);
      continue;
    }
    if (/^(?:tavsif|description|izoh|описание)\s*[:\-–—]/i.test(plain)) {
      const stripped = plain.replace(/^(?:tavsif|description|izoh|описание)\s*[:\-–—]\s*/i, '').trim();
      if (stripped) descriptionLines.push(stripped);
      continue;
    }

    descriptionLines.push(line);
  }

  // Fallback price scan across the entire text if no explicit price line matched
  if (price === 0) {
    const fallback = extractPrice(cleanText);
    if (fallback.price > 0) {
      price = fallback.price;
      currency = fallback.currency;
    }
  }

  return {
    name,
    price,
    currency,
    category,
    sku,
    stock,
    description: descriptionLines.join('\n').trim().slice(0, 3000),
  };
}

module.exports = {
  formatPrice,
  escapeHtml,
  formatProductForTelegram,
  parseTelegramPostText,
};

