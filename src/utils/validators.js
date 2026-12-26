const ALLOWED_CURRENCIES = ['UZS', 'USD', 'EUR', 'RUB'];
const ALLOWED_STATUSES = ['active', 'draft', 'archived'];

function parsePrice(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return NaN;
  const cleaned = value.replace(/\s+/g, '').replace(/,/g, '.').replace(/[^\d.-]/g, '');
  if (!cleaned) return NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function parseNonNegativeInt(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return Math.floor(num);
}

function validateProductPayload(body, { isUpdate = false } = {}) {
  const errors = [];
  const data = {};

  if (!isUpdate || body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      errors.push('Mahsulot nomi kiritilishi shart.');
    } else if (name.length > 160) {
      errors.push('Mahsulot nomi 160 belgidan oshmasligi kerak.');
    } else {
      data.name = name;
    }
  }

  if (!isUpdate || body.price !== undefined) {
    const price = parsePrice(body.price);
    if (Number.isNaN(price) || price < 0) {
      errors.push('Narx to‘g‘ri musbat raqam bo‘lishi kerak.');
    } else {
      data.price = Math.round(price * 100) / 100;
    }
  }

  if (body.description !== undefined) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length > 3000) {
      errors.push('Tavsif 3000 belgidan oshmasligi kerak.');
    } else {
      data.description = description;
    }
  } else if (!isUpdate) {
    data.description = '';
  }

  if (body.currency !== undefined) {
    const currency = String(body.currency).trim().toUpperCase();
    if (!ALLOWED_CURRENCIES.includes(currency)) {
      errors.push(`Valyuta quyidagilardan biri bo‘lishi kerak: ${ALLOWED_CURRENCIES.join(', ')}`);
    } else {
      data.currency = currency;
    }
  } else if (!isUpdate) {
    data.currency = 'UZS';
  }

  if (body.category !== undefined) {
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    if (category.length > 80) {
      errors.push('Kategoriya nomi 80 belgidan oshmasligi kerak.');
    } else {
      data.category = category || 'Umumiy';
    }
  } else if (!isUpdate) {
    data.category = 'Umumiy';
  }

  if (body.sku !== undefined) {
    const sku = typeof body.sku === 'string' ? body.sku.trim() : '';
    if (sku.length > 64) {
      errors.push('SKU 64 belgidan oshmasligi kerak.');
    } else {
      data.sku = sku;
    }
  }

  if (body.stock !== undefined) {
    const stock = parseNonNegativeInt(body.stock, 0);
    if (Number.isNaN(stock)) {
      errors.push('Qoldiq (stock) manfiy bo‘lmagan butun son bo‘lishi kerak.');
    } else {
      data.stock = stock;
    }
  } else if (!isUpdate) {
    data.stock = 0;
  }

  if (body.status !== undefined) {
    const status = String(body.status).trim().toLowerCase();
    if (!ALLOWED_STATUSES.includes(status)) {
      errors.push(`Status quyidagilardan biri bo‘lishi kerak: ${ALLOWED_STATUSES.join(', ')}`);
    } else {
      data.status = status;
    }
  } else if (!isUpdate) {
    data.status = 'active';
  }

  return { valid: errors.length === 0, errors, data };
}

function parseBooleanFlag(value, defaultValue = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(v)) return true;
    if (['false', '0', 'no', 'off'].includes(v)) return false;
  }
  return defaultValue;
}

module.exports = {
  ALLOWED_CURRENCIES,
  ALLOWED_STATUSES,
  parsePrice,
  validateProductPayload,
  parseBooleanFlag,
};

