(() => {
  const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

  const state = {
    products: [],
    categories: [],
    viewMode: localStorage.getItem('ph_view_mode') || 'grid',
    filters: {
      search: '',
      category: 'all',
      status: 'all',
      syncStatus: 'all',
      sort: 'newest',
      page: 1,
      limit: 24,
    },
    editingProduct: null,
    selectedFile: null,
    removeExistingImage: false,
    deleteTarget: null,
    searchTimer: null,
  };

  // Elements
  const el = {
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    menuToggleBtn: document.getElementById('menuToggleBtn'),
    pageTitle: document.getElementById('pageTitle'),
    pageSubtitle: document.getElementById('pageSubtitle'),
    navTotalBadge: document.getElementById('navTotalBadge'),
    navTgDot: document.getElementById('navTgDot'),
    dbStatusDot: document.getElementById('dbStatusDot'),
    dbStatusLabel: document.getElementById('dbStatusLabel'),
    tgStatusDot: document.getElementById('tgStatusDot'),
    tgStatusLabel: document.getElementById('tgStatusLabel'),
    statTotal: document.getElementById('statTotal'),
    statActive: document.getElementById('statActive'),
    statSynced: document.getElementById('statSynced'),
    statImages: document.getElementById('statImages'),
    searchInput: document.getElementById('searchInput'),
    categoryFilter: document.getElementById('categoryFilter'),
    statusFilter: document.getElementById('statusFilter'),
    syncFilter: document.getElementById('syncFilter'),
    sortSelect: document.getElementById('sortSelect'),
    viewGridBtn: document.getElementById('viewGridBtn'),
    viewTableBtn: document.getElementById('viewTableBtn'),
    productsContainer: document.getElementById('productsContainer'),
    paginationBar: document.getElementById('paginationBar'),
    addProductBtn: document.getElementById('addProductBtn'),
    syncTelegramBtn: document.getElementById('syncTelegramBtn'),
    manualSyncTabBtn: document.getElementById('manualSyncTabBtn'),
    testTelegramBtn: document.getElementById('testTelegramBtn'),
    telegramStatusDetails: document.getElementById('telegramStatusDetails'),
    importForm: document.getElementById('importForm'),
    importChatId: document.getElementById('importChatId'),
    importFormat: document.getElementById('importFormat'),
    importPayload: document.getElementById('importPayload'),
    importResult: document.getElementById('importResult'),
    importSubmitBtn: document.getElementById('importSubmitBtn'),
    // Product modal
    productModal: document.getElementById('productModal'),
    modalTitle: document.getElementById('modalTitle'),
    productForm: document.getElementById('productForm'),
    productId: document.getElementById('productId'),
    prodName: document.getElementById('prodName'),
    prodPrice: document.getElementById('prodPrice'),
    prodCurrency: document.getElementById('prodCurrency'),
    prodCategory: document.getElementById('prodCategory'),
    categorySuggestions: document.getElementById('categorySuggestions'),
    prodSku: document.getElementById('prodSku'),
    prodStock: document.getElementById('prodStock'),
    prodStatus: document.getElementById('prodStatus'),
    prodDescription: document.getElementById('prodDescription'),
    prodSyncTelegram: document.getElementById('prodSyncTelegram'),
    dropZone: document.getElementById('dropZone'),
    imageInput: document.getElementById('imageInput'),
    imagePreview: document.getElementById('imagePreview'),
    dropZoneEmpty: document.getElementById('dropZoneEmpty'),
    chooseImageBtn: document.getElementById('chooseImageBtn'),
    removeImageBtn: document.getElementById('removeImageBtn'),
    imageFileInfo: document.getElementById('imageFileInfo'),
    formError: document.getElementById('formError'),
    saveProductBtn: document.getElementById('saveProductBtn'),
    // Delete modal
    deleteModal: document.getElementById('deleteModal'),
    deleteMessage: document.getElementById('deleteMessage'),
    deleteTelegramRow: document.getElementById('deleteTelegramRow'),
    deleteFromTelegramCheck: document.getElementById('deleteFromTelegramCheck'),
    deleteExternalWarn: document.getElementById('deleteExternalWarn'),
    confirmDeleteBtn: document.getElementById('confirmDeleteBtn'),
    // Lightbox
    lightboxModal: document.getElementById('lightboxModal'),
    lightboxImg: document.getElementById('lightboxImg'),
    lightboxCaption: document.getElementById('lightboxCaption'),
  };

  // --- Tabs & Sidebar ---
  function switchTab(tab) {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.tab-content').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `tab-${tab}`);
    });

    const meta = {
      products: ['Mahsulotlar', 'MongoDB Atlas bazasi bilan real vaqtda ishlaydi'],
      telegram: ['Telegram Sinxronizatsiya', 'Bot API orqali kanal postlari bilan ikki tomonlama bog‘lanish'],
      import: ['Post Import', 'Eski kanal mahsulotlarini takrorlanishsiz bazaga qo‘shish'],
    };
    const [title, subtitle] = meta[tab] || meta.products;
    el.pageTitle.textContent = title;
    el.pageSubtitle.textContent = subtitle;

    closeSidebar();
    if (tab === 'telegram') loadTelegramStatus();
  }

  function openSidebar() {
    el.sidebar.classList.add('open');
    el.sidebarBackdrop.classList.add('open');
  }
  function closeSidebar() {
    el.sidebar.classList.remove('open');
    el.sidebarBackdrop.classList.remove('open');
  }

  // --- Modals ---
  function openModal(modal) {
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal(modal) {
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  // --- Health & Telegram status ---
  async function loadHealth() {
    try {
      const res = await API.getHealth();
      const dbOk = Boolean(res.database && res.database.connected);
      el.dbStatusDot.className = `status-dot ${dbOk ? 'dot-green' : 'dot-red'}`;
      el.dbStatusLabel.textContent = dbOk ? 'Ulangan' : 'Ulanmagan';
    } catch (_err) {
      el.dbStatusDot.className = 'status-dot dot-red';
      el.dbStatusLabel.textContent = 'Aloqa yo‘q';
    }
  }

  async function loadTelegramStatus() {
    try {
      const res = await API.getTelegramStatus();
      const st = res.data;

      if (!st.configured) {
        el.tgStatusDot.className = 'status-dot dot-amber';
        el.navTgDot.className = 'status-dot dot-amber';
        el.tgStatusLabel.textContent = 'Sozlanmagan (.env)';
      } else if (st.lastError) {
        el.tgStatusDot.className = 'status-dot dot-red';
        el.navTgDot.className = 'status-dot dot-red';
        el.tgStatusLabel.textContent = 'Xatolik';
      } else {
        el.tgStatusDot.className = 'status-dot dot-green';
        el.navTgDot.className = 'status-dot dot-green';
        el.tgStatusLabel.textContent = st.botUsername ? `@${st.botUsername}` : 'Faol';
      }

      el.telegramStatusDetails.innerHTML = UI.renderTelegramDetails(st);
    } catch (err) {
      el.tgStatusDot.className = 'status-dot dot-red';
      el.tgStatusLabel.textContent = 'Xatolik';
      el.telegramStatusDetails.innerHTML = `<div class="callout callout-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  // --- Products ---
  async function loadProducts() {
    try {
      const res = await API.listProducts(state.filters);
      state.products = res.data || [];
      state.categories = res.categories || [];

      const stats = res.stats || {};
      el.statTotal.textContent = stats.totalProducts || 0;
      el.statActive.textContent = stats.activeProducts || 0;
      el.statSynced.textContent = (stats.syncedProducts || 0) + (stats.externalProducts || 0);
      el.statImages.textContent = stats.withImages || 0;
      el.navTotalBadge.textContent = stats.totalProducts || 0;

      updateCategoryControls();
      renderProducts();
      renderPagination(res.pagination);
    } catch (err) {
      el.productsContainer.innerHTML = `
        <div class="empty-state">
          <h3>Ma'lumotlarni yuklashda xatolik</h3>
          <p>${UI.escapeHtml(err.message)}</p>
        </div>`;
      UI.toast(err.message, 'error');
    }
  }

  function updateCategoryControls() {
    const current = el.categoryFilter.value;
    const options = ['<option value="all">Barcha kategoriyalar</option>']
      .concat(
        state.categories.map(
          (cat) => `<option value="${UI.escapeHtml(cat)}">${UI.escapeHtml(cat)}</option>`
        )
      )
      .join('');
    el.categoryFilter.innerHTML = options;
    if (state.categories.includes(current)) {
      el.categoryFilter.value = current;
    }

    el.categorySuggestions.innerHTML = state.categories
      .map((cat) => `<option value="${UI.escapeHtml(cat)}"></option>`)
      .join('');
  }

  function renderProducts() {
    el.viewGridBtn.classList.toggle('active', state.viewMode === 'grid');
    el.viewTableBtn.classList.toggle('active', state.viewMode === 'table');

    if (state.products.length === 0) {
      el.productsContainer.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
          <h3>Mahsulot topilmadi</h3>
          <p>Yangi mahsulot qo‘shing yoki qidiruv/filter shartlarini o‘zgartiring.</p>
          <button class="btn btn-primary" id="emptyAddBtn" style="margin-top:10px;">+ Yangi mahsulot qo‘shish</button>
        </div>`;
      const btn = document.getElementById('emptyAddBtn');
      if (btn) btn.addEventListener('click', openCreateModal);
      return;
    }

    el.productsContainer.innerHTML =
      state.viewMode === 'table'
        ? UI.renderProductsTable(state.products)
        : UI.renderProductsGrid(state.products);
  }

  function renderPagination(pg) {
    if (!pg || pg.pages <= 1) {
      el.paginationBar.hidden = true;
      return;
    }
    el.paginationBar.hidden = false;
    el.paginationBar.innerHTML = `
      <button class="btn btn-secondary btn-sm" ${pg.page <= 1 ? 'disabled' : ''} data-page="${pg.page - 1}">← Oldingi</button>
      <span style="font-size:13px;color:#64748b;">Sahifa <strong>${pg.page}</strong> / ${pg.pages} (${pg.total} ta)</span>
      <button class="btn btn-secondary btn-sm" ${pg.page >= pg.pages ? 'disabled' : ''} data-page="${pg.page + 1}">Keyingi →</button>
    `;
  }

  // --- Image preview helper ---
  function resetImageUI() {
    state.selectedFile = null;
    state.removeExistingImage = false;
    el.imageInput.value = '';
    el.imagePreview.src = '';
    el.imagePreview.hidden = true;
    el.dropZoneEmpty.hidden = false;
    el.removeImageBtn.hidden = true;
    el.imageFileInfo.textContent = '';
  }

  function showImagePreview(src, label = '') {
    el.imagePreview.src = src;
    el.imagePreview.hidden = false;
    el.dropZoneEmpty.hidden = true;
    el.removeImageBtn.hidden = false;
    el.imageFileInfo.textContent = label;
  }

  function handleSelectedFile(file) {
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      el.formError.textContent = 'Faqat JPG, PNG, WEBP yoki GIF formatdagi rasmlar ruxsat etiladi.';
      el.formError.hidden = false;
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      el.formError.textContent = 'Rasm hajmi 5 MB dan oshmasligi kerak.';
      el.formError.hidden = false;
      return;
    }

    el.formError.hidden = true;
    state.selectedFile = file;
    state.removeExistingImage = false;
    const reader = new FileReader();
    reader.onload = (e) => {
      const sizeKb = Math.round(file.size / 1024);
      showImagePreview(e.target.result, `${file.name} (${sizeKb} KB)`);
    };
    reader.readAsDataURL(file);
  }

  // --- Create / Edit modal ---
  function openCreateModal() {
    state.editingProduct = null;
    el.modalTitle.textContent = 'Yangi mahsulot qo‘shish';
    el.saveProductBtn.textContent = 'Saqlash';
    el.productForm.reset();
    el.productId.value = '';
    el.prodCurrency.value = 'UZS';
    el.prodStatus.value = 'active';
    el.prodStock.value = '0';
    el.prodSyncTelegram.checked = true;
    el.formError.hidden = true;
    resetImageUI();
    openModal(el.productModal);
    setTimeout(() => el.prodName.focus(), 50);
  }

  function openEditModal(product) {
    state.editingProduct = product;
    el.modalTitle.textContent = 'Mahsulotni tahrirlash';
    el.saveProductBtn.textContent = 'O‘zgarishlarni saqlash';
    el.productId.value = product._id;
    el.prodName.value = product.name || '';
    el.prodPrice.value = product.price ?? 0;
    el.prodCurrency.value = product.currency || 'UZS';
    el.prodCategory.value = product.category || 'Umumiy';
    el.prodSku.value = product.sku || '';
    el.prodStock.value = product.stock ?? 0;
    el.prodStatus.value = product.status || 'active';
    el.prodDescription.value = product.description || '';
    el.prodSyncTelegram.checked = product.telegramCanManage !== false;
    el.formError.hidden = true;

    resetImageUI();
    if (product.image && product.image.url) {
      const kb = product.image.size ? ` (${Math.round(product.image.size / 1024)} KB)` : '';
      showImagePreview(product.image.url, `${product.image.originalName || 'Joriy rasm'}${kb}`);
    }

    openModal(el.productModal);
  }

  async function handleProductSubmit(e) {
    e.preventDefault();
    el.formError.hidden = true;

    const name = el.prodName.value.trim();
    const price = el.prodPrice.value;
    if (!name) {
      el.formError.textContent = 'Mahsulot nomini kiriting.';
      el.formError.hidden = false;
      return;
    }
    if (price === '' || Number(price) < 0) {
      el.formError.textContent = 'Narxni to‘g‘ri kiriting.';
      el.formError.hidden = false;
      return;
    }

    const fd = new FormData();
    fd.append('name', name);
    fd.append('price', price);
    fd.append('currency', el.prodCurrency.value);
    fd.append('category', el.prodCategory.value.trim() || 'Umumiy');
    fd.append('sku', el.prodSku.value.trim());
    fd.append('stock', el.prodStock.value || '0');
    fd.append('status', el.prodStatus.value);
    fd.append('description', el.prodDescription.value.trim());
    fd.append('syncToTelegram', el.prodSyncTelegram.checked ? 'true' : 'false');

    if (state.selectedFile) {
      fd.append('image', state.selectedFile);
    } else if (state.removeExistingImage) {
      fd.append('removeImage', 'true');
    }

    el.saveProductBtn.disabled = true;
    const origText = el.saveProductBtn.textContent;
    el.saveProductBtn.textContent = 'Saqlanmoqda...';

    try {
      const isEdit = Boolean(state.editingProduct);
      const res = isEdit
        ? await API.updateProduct(state.editingProduct._id, fd)
        : await API.createProduct(fd);

      closeModal(el.productModal);
      if (res.telegram && res.telegram.status === 'failed') {
        UI.toast(`${res.message} (Telegram xatosi: ${res.telegram.error})`, 'warning');
      } else {
        UI.toast(res.message || 'Saqlandi!', 'success');
      }
      await loadProducts();
    } catch (err) {
      el.formError.textContent = err.message;
      el.formError.hidden = false;
    } finally {
      el.saveProductBtn.disabled = false;
      el.saveProductBtn.textContent = origText;
    }
  }

  // --- Delete modal ---
  function openDeleteModal(product) {
    state.deleteTarget = product;
    el.deleteMessage.textContent = `"${product.name}" mahsulotini bazadan o‘chirmoqchimisiz? Bu amal orqaga qaytmaydi.`;

    const hasManagedTg = Boolean(product.telegramMessageId && product.telegramCanManage);
    const hasExternalTg = Boolean(product.telegramMessageId && !product.telegramCanManage);

    el.deleteTelegramRow.hidden = !hasManagedTg;
    el.deleteFromTelegramCheck.checked = hasManagedTg;
    el.deleteExternalWarn.hidden = !hasExternalTg;

    openModal(el.deleteModal);
  }

  async function confirmDelete() {
    if (!state.deleteTarget) return;
    el.confirmDeleteBtn.disabled = true;
    el.confirmDeleteBtn.textContent = 'O‘chirilmoqda...';

    try {
      const delTg = !el.deleteTelegramRow.hidden && el.deleteFromTelegramCheck.checked;
      const res = await API.deleteProduct(state.deleteTarget._id, delTg);
      closeModal(el.deleteModal);
      UI.toast(res.message || 'Mahsulot o‘chirildi.', 'success');
      await loadProducts();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      el.confirmDeleteBtn.disabled = false;
      el.confirmDeleteBtn.textContent = 'O‘chirish';
      state.deleteTarget = null;
    }
  }

  // --- Single product Telegram sync ---
  async function syncSingleProduct(id) {
    try {
      const res = await API.syncProductToTelegram(id);
      if (res.telegram && res.telegram.synced) {
        UI.toast(res.message || 'Telegram bilan sinxronlandi!', 'success');
      } else {
        UI.toast(res.message || 'Sinxronlash amalga oshmadi.', 'warning');
      }
      await loadProducts();
    } catch (err) {
      UI.toast(err.message, 'error');
    }
  }

  // --- Channel sync ---
  async function syncTelegramChannel(button) {
    button.disabled = true;
    try {
      const res = await API.syncTelegramChannel();
      UI.toast(res.message, 'success');
      await Promise.all([loadProducts(), loadTelegramStatus()]);
    } catch (err) {
      UI.toast(err.message, 'warning');
    } finally {
      button.disabled = false;
    }
  }

  async function testTelegramConnection() {
    el.testTelegramBtn.disabled = true;
    try {
      const res = await API.testTelegram();
      UI.toast(res.message, 'success');
      await loadTelegramStatus();
    } catch (err) {
      UI.toast(err.message, 'error');
      await loadTelegramStatus();
    } finally {
      el.testTelegramBtn.disabled = false;
    }
  }

  // --- Import ---
  async function handleImportSubmit(e) {
    e.preventDefault();
    const raw = el.importPayload.value.trim();
    if (!raw) {
      UI.toast('Import uchun ma‘lumot kiriting.', 'warning');
      return;
    }

    let posts = [];
    if (el.importFormat.value === 'json') {
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) throw new Error('JSON massiv ([...]) bo‘lishi kerak.');
        posts = parsed;
      } catch (err) {
        UI.toast(`JSON xatosi: ${err.message}`, 'error');
        return;
      }
    } else {
      posts = raw
        .split(/\n\s*\n+/)
        .map((block) => block.trim())
        .filter(Boolean);
    }

    el.importSubmitBtn.disabled = true;
    el.importResult.hidden = true;

    try {
      const res = await API.importTelegramPosts(posts, el.importChatId.value.trim());
      el.importResult.className = 'callout callout-success';
      el.importResult.textContent = res.message + (res.data.errors?.length ? ` Xatolar: ${res.data.errors.join('; ')}` : '');
      el.importResult.hidden = false;
      UI.toast(res.message, 'success');
      await loadProducts();
    } catch (err) {
      el.importResult.className = 'callout callout-error';
      el.importResult.textContent = err.message;
      el.importResult.hidden = false;
      UI.toast(err.message, 'error');
    } finally {
      el.importSubmitBtn.disabled = false;
    }
  }

  // --- Events ---
  function bindEvents() {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    el.menuToggleBtn.addEventListener('click', openSidebar);
    el.sidebarBackdrop.addEventListener('click', closeSidebar);

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modal = document.getElementById(btn.dataset.closeModal);
        if (modal) closeModal(modal);
      });
    });

    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay);
      });
    });

    el.addProductBtn.addEventListener('click', openCreateModal);
    el.productForm.addEventListener('submit', handleProductSubmit);
    el.confirmDeleteBtn.addEventListener('click', confirmDelete);
    el.syncTelegramBtn.addEventListener('click', () => syncTelegramChannel(el.syncTelegramBtn));
    el.manualSyncTabBtn.addEventListener('click', () => syncTelegramChannel(el.manualSyncTabBtn));
    el.testTelegramBtn.addEventListener('click', testTelegramConnection);
    el.importForm.addEventListener('submit', handleImportSubmit);

    // Search & filters
    el.searchInput.addEventListener('input', () => {
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => {
        state.filters.search = el.searchInput.value.trim();
        state.filters.page = 1;
        loadProducts();
      }, 280);
    });

    el.categoryFilter.addEventListener('change', () => {
      state.filters.category = el.categoryFilter.value;
      state.filters.page = 1;
      loadProducts();
    });
    el.statusFilter.addEventListener('change', () => {
      state.filters.status = el.statusFilter.value;
      state.filters.page = 1;
      loadProducts();
    });
    el.syncFilter.addEventListener('change', () => {
      state.filters.syncStatus = el.syncFilter.value;
      state.filters.page = 1;
      loadProducts();
    });
    el.sortSelect.addEventListener('change', () => {
      state.filters.sort = el.sortSelect.value;
      state.filters.page = 1;
      loadProducts();
    });

    el.viewGridBtn.addEventListener('click', () => {
      state.viewMode = 'grid';
      localStorage.setItem('ph_view_mode', 'grid');
      renderProducts();
    });
    el.viewTableBtn.addEventListener('click', () => {
      state.viewMode = 'table';
      localStorage.setItem('ph_view_mode', 'table');
      renderProducts();
    });

    // Delegated product actions
    el.productsContainer.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      const id = target.dataset.id;

      if (action === 'preview') {
        const url = target.dataset.url;
        if (!url) return;
        el.lightboxImg.src = url;
        el.lightboxCaption.textContent = target.dataset.name || '';
        openModal(el.lightboxModal);
        return;
      }

      const product = state.products.find((p) => p._id === id);
      if (!product) return;

      if (action === 'edit') openEditModal(product);
      if (action === 'delete') openDeleteModal(product);
      if (action === 'sync') syncSingleProduct(id);
    });

    // Pagination clicks
    el.paginationBar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-page]');
      if (!btn || btn.disabled) return;
      state.filters.page = Number(btn.dataset.page) || 1;
      loadProducts();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Image upload controls
    el.dropZone.addEventListener('click', () => el.imageInput.click());
    el.chooseImageBtn.addEventListener('click', () => el.imageInput.click());
    el.imageInput.addEventListener('change', (e) => handleSelectedFile(e.target.files[0]));

    el.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.dropZone.classList.add('dragover');
    });
    el.dropZone.addEventListener('dragleave', () => el.dropZone.classList.remove('dragover'));
    el.dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      el.dropZone.classList.remove('dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) handleSelectedFile(file);
    });

    el.removeImageBtn.addEventListener('click', () => {
      const hadExisting = Boolean(state.editingProduct?.image?.url);
      resetImageUI();
      if (hadExisting) {
        state.removeExistingImage = true;
        el.imageFileInfo.textContent = 'Saqlanganda rasm o‘chiriladi.';
      }
    });

    // Close modals with ESC
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay').forEach((m) => {
          if (!m.hidden) closeModal(m);
        });
      }
    });
  }

  // Init
  bindEvents();
  loadHealth();
  loadTelegramStatus();
  loadProducts();
})();

