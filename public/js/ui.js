window.UI = (() => {
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatPrice(amount, currency = 'UZS') {
    const num = Number(amount) || 0;
    const formatted = new Intl.NumberFormat('en-US', {
      maximumFractionDigits: num % 1 === 0 ? 0 : 2,
    })
      .format(num)
      .replace(/,/g, ' ');
    return `${formatted} ${currency}`;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('uz-UZ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function statusBadge(status) {
    const map = {
      active: ['badge-active', 'Faol'],
      draft: ['badge-draft', 'Qoralama'],
      archived: ['badge-archived', 'Arxiv'],
    };
    const [cls, label] = map[status] || map.active;
    return `<span class="badge ${cls}">${label}</span>`;
  }

  function telegramBadge(product) {
    const s = product.telegramSyncStatus || 'not_synced';
    if (s === 'synced') {
      return `<span class="badge badge-tg-synced" title="Telegram ID: ${escapeHtml(product.telegramMessageId || '')}">✈ TG #${escapeHtml(product.telegramMessageId || '')}</span>`;
    }
    if (s === 'external') {
      return `<span class="badge badge-tg-external" title="Tashqi/import qilingan Telegram posti">↓ TG #${escapeHtml(product.telegramMessageId || '')}</span>`;
    }
    if (s === 'failed') {
      return `<span class="badge badge-tg-failed" title="${escapeHtml(product.telegramLastError || 'Sinxronlash xatosi')}">⚠ TG xato</span>`;
    }
    return `<span class="badge badge-tg-none">TG yo‘q</span>`;
  }

  function toast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  function renderProductsGrid(items) {
    return `
      <div class="products-grid">
        ${items
          .map((p) => {
            const hasImg = Boolean(p.image && p.image.url);
            const mediaHtml = hasImg
              ? `<img src="${escapeHtml(p.image.url)}" alt="${escapeHtml(p.name)}" loading="lazy" />`
              : `<div class="media-placeholder">
                  <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  <span>Rasm yo‘q</span>
                </div>`;

            return `
              <article class="product-card" data-id="${escapeHtml(p._id)}">
                <div class="product-media" data-action="preview" data-url="${escapeHtml(hasImg ? p.image.url : '')}" data-name="${escapeHtml(p.name)}">
                  ${mediaHtml}
                  <div class="media-badges">
                    ${statusBadge(p.status)}
                    ${telegramBadge(p)}
                  </div>
                </div>
                <div class="product-body">
                  <div class="product-category">${escapeHtml(p.category || 'Umumiy')}</div>
                  <h3 class="product-name">${escapeHtml(p.name)}</h3>
                  <p class="product-desc">${escapeHtml(p.description || 'Tavsif kiritilmagan')}</p>
                  <div class="product-price-row">
                    <span class="product-price">${escapeHtml(formatPrice(p.price, p.currency))}</span>
                    <span class="product-stock">Qoldiq: ${Number(p.stock) || 0}</span>
                  </div>
                  ${p.sku ? `<div class="product-meta">SKU: <code>${escapeHtml(p.sku)}</code></div>` : ''}
                </div>
                <div class="product-footer">
                  <button class="btn btn-secondary btn-sm" data-action="edit" data-id="${escapeHtml(p._id)}">Tahrirlash</button>
                  <div class="row-actions">
                    <button class="icon-btn" title="Telegram bilan sinxronlash" data-action="sync" data-id="${escapeHtml(p._id)}">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 2 11 13"/><path d="M22 2 15 22 11 13 2 9l20-7z"/></svg>
                    </button>
                    <button class="icon-btn" title="O‘chirish" data-action="delete" data-id="${escapeHtml(p._id)}" style="color:#ef4444">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                    </button>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderProductsTable(items) {
    return `
      <div class="table-wrap">
        <table class="products-table">
          <thead>
            <tr>
              <th>Mahsulot</th>
              <th>Kategoriya</th>
              <th>Narx</th>
              <th>Qoldiq</th>
              <th>Holat</th>
              <th>Telegram</th>
              <th>Amallar</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map((p) => {
                const hasImg = Boolean(p.image && p.image.url);
                const thumb = hasImg
                  ? `<img class="table-thumb" src="${escapeHtml(p.image.url)}" alt="${escapeHtml(p.name)}" data-action="preview" data-url="${escapeHtml(p.image.url)}" data-name="${escapeHtml(p.name)}" />`
                  : `<div class="table-thumb" style="color:#94a3b8;font-size:11px;">—</div>`;
                return `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:12px;">
                        ${thumb}
                        <div>
                          <div style="font-weight:600;">${escapeHtml(p.name)}</div>
                          <div style="font-size:12px;color:#64748b;">${p.sku ? `SKU: ${escapeHtml(p.sku)}` : escapeHtml((p.description || '').slice(0, 48))}</div>
                        </div>
                      </div>
                    </td>
                    <td>${escapeHtml(p.category || 'Umumiy')}</td>
                    <td style="font-weight:700;white-space:nowrap;">${escapeHtml(formatPrice(p.price, p.currency))}</td>
                    <td>${Number(p.stock) || 0}</td>
                    <td>${statusBadge(p.status)}</td>
                    <td>${telegramBadge(p)}</td>
                    <td>
                      <div class="row-actions">
                        <button class="btn btn-secondary btn-sm" data-action="edit" data-id="${escapeHtml(p._id)}">Tahrir</button>
                        <button class="icon-btn" title="Telegram sinxron" data-action="sync" data-id="${escapeHtml(p._id)}">
                          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 2 11 13"/><path d="M22 2 15 22 11 13 2 9l20-7z"/></svg>
                        </button>
                        <button class="icon-btn" title="O‘chirish" data-action="delete" data-id="${escapeHtml(p._id)}" style="color:#ef4444">
                          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderTelegramDetails(status) {
    const rows = [
      ['Sozlash holati', status.configured ? 'Ulangan (.env)' : 'Sozlanmagan'],
      ['Sinxron rejimi', status.syncMode || 'polling'],
      ['Bot username', status.botUsername ? `@${status.botUsername}` : '—'],
      ['Kanal nomi', status.channelTitle || '—'],
      ['Kanal ID', status.channelIdMasked || '—'],
      ['Polling faolmi', status.isPolling ? 'Ha' : 'Yo‘q'],
      ['Oxirgi sinxronlash', formatDate(status.lastSyncAt)],
    ];

    if (status.lastError) {
      rows.push(['Oxirgi xato', status.lastError]);
    }

    return rows
      .map(
        ([label, val]) => `
          <div class="info-row">
            <span class="info-row-label">${escapeHtml(label)}</span>
            <span class="info-row-value">${escapeHtml(val)}</span>
          </div>
        `
      )
      .join('');
  }

  return {
    escapeHtml,
    formatPrice,
    formatDate,
    toast,
    renderProductsGrid,
    renderProductsTable,
    renderTelegramDetails,
  };
})();

