window.API = (() => {
  async function request(url, options = {}) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({
      success: false,
      message: `Serverdan noto‘g‘ri javob (HTTP ${res.status})`,
    }));

    if (!res.ok || data.success === false) {
      const err = new Error(data.message || `Xatolik yuz berdi (HTTP ${res.status})`);
      err.status = res.status;
      err.details = data.details;
      throw err;
    }

    return data;
  }

  return {
    getHealth() {
      return request('/api/health');
    },

    listProducts(params = {}) {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') {
          qs.set(k, String(v));
        }
      });
      return request(`/api/products?${qs.toString()}`);
    },

    getProduct(id) {
      return request(`/api/products/${encodeURIComponent(id)}`);
    },

    createProduct(formData) {
      return request('/api/products', {
        method: 'POST',
        body: formData,
      });
    },

    updateProduct(id, formData) {
      return request(`/api/products/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: formData,
      });
    },

    deleteProduct(id, deleteFromTelegram = true) {
      return request(
        `/api/products/${encodeURIComponent(id)}?deleteFromTelegram=${deleteFromTelegram ? 'true' : 'false'}`,
        { method: 'DELETE' }
      );
    },

    removeProductImage(id) {
      return request(`/api/products/${encodeURIComponent(id)}/image`, {
        method: 'DELETE',
      });
    },

    syncProductToTelegram(id) {
      return request(`/api/products/${encodeURIComponent(id)}/sync-telegram`, {
        method: 'POST',
      });
    },

    getTelegramStatus() {
      return request('/api/telegram/status');
    },

    testTelegram() {
      return request('/api/telegram/test', { method: 'POST' });
    },

    syncTelegramChannel() {
      return request('/api/telegram/sync', { method: 'POST' });
    },

    importTelegramPosts(posts, chatId) {
      return request('/api/telegram/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ posts, chatId }),
      });
    },
  };
})();

