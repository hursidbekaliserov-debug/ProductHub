const Product = require('../models/Product');
const telegramService = require('./telegramService');
const { AppError } = require('../middleware/errorHandler');
const { buildPublicImageUrl, deleteUploadedFile } = require('../utils/fileHelper');
const { parseTelegramPostText } = require('../utils/telegramParser');

async function listProducts(query = {}) {
  const {
    search = '',
    category = '',
    status = '',
    syncStatus = '',
    source = '',
    sort = 'newest',
    page = 1,
    limit = 50,
  } = query;

  const filter = {};

  if (search && search.trim()) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [
      { name: regex },
      { description: regex },
      { category: regex },
      { sku: regex },
    ];
  }

  if (category && category !== 'all') {
    filter.category = category.trim();
  }

  if (status && status !== 'all') {
    filter.status = status.trim().toLowerCase();
  }

  if (syncStatus && syncStatus !== 'all') {
    filter.telegramSyncStatus = syncStatus.trim().toLowerCase();
  }

  if (source && source !== 'all') {
    filter.source = source.trim().toLowerCase();
  }

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    name_asc: { name: 1 },
    name_desc: { name: -1 },
  };
  const sortOrder = sortMap[sort] || sortMap.newest;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const [items, total, categories, statsAgg] = await Promise.all([
    Product.find(filter).sort(sortOrder).skip(skip).limit(limitNum),
    Product.countDocuments(filter),
    Product.distinct('category'),
    Product.aggregate([
      {
        $group: {
          _id: null,
          totalProducts: { $sum: 1 },
          activeProducts: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          syncedProducts: { $sum: { $cond: [{ $eq: ['$telegramSyncStatus', 'synced'] }, 1, 0] } },
          failedSyncProducts: { $sum: { $cond: [{ $eq: ['$telegramSyncStatus', 'failed'] }, 1, 0] } },
          externalProducts: { $sum: { $cond: [{ $eq: ['$telegramSyncStatus', 'external'] }, 1, 0] } },
          withImages: {
            $sum: {
              $cond: [{ $and: [{ $ne: ['$image.url', null] }, { $ne: ['$image.url', ''] }] }, 1, 0],
            },
          },
          totalStock: { $sum: '$stock' },
        },
      },
    ]),
  ]);

  const stats = statsAgg[0] || {
    totalProducts: 0,
    activeProducts: 0,
    syncedProducts: 0,
    failedSyncProducts: 0,
    externalProducts: 0,
    withImages: 0,
    totalStock: 0,
  };
  delete stats._id;

  return {
    items,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum) || 1,
    },
    categories: categories.filter(Boolean).sort((a, b) => a.localeCompare(b)),
    stats,
  };
}

async function getProductById(id) {
  const product = await Product.findById(id);
  if (!product) {
    throw new AppError('Mahsulot topilmadi.', 404);
  }
  return product;
}

async function createProduct(data, file = null, { syncToTelegram = true } = {}) {
  const image = file
    ? {
        filename: file.filename,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        url: buildPublicImageUrl(file.filename),
        source: 'upload',
      }
    : {
        filename: null,
        originalName: null,
        mimeType: null,
        size: 0,
        url: null,
        source: 'none',
      };

  const product = await Product.create({
    ...data,
    image,
    source: 'admin',
    telegramSyncStatus: syncToTelegram && telegramService.configured ? 'pending' : 'not_synced',
  });

  let telegramResult = null;
  if (syncToTelegram) {
    telegramResult = await telegramService.publishProduct(product);
    if (telegramResult.synced) {
      product.telegramMessageId = telegramResult.messageId;
      product.telegramChatId = telegramResult.chatId;
      product.telegramMediaType = telegramResult.mediaType;
      product.telegramFileId = telegramResult.fileId;
      product.telegramCanManage = true;
      product.telegramSyncStatus = 'synced';
      product.telegramSyncedAt = new Date();
      product.telegramPostDate = telegramResult.postDate;
      product.telegramLastError = null;
    } else {
      product.telegramSyncStatus = telegramResult.status || 'failed';
      product.telegramLastError = telegramResult.error || null;
    }
    await product.save();
  }

  return { product, telegramResult };
}

async function updateProduct(id, data, file = null, { removeImage = false, syncToTelegram = true } = {}) {
  const product = await getProductById(id);
  const oldFilename = product.image?.filename || null;

  Object.assign(product, data);

  let imageChanged = false;
  let imageRemoved = false;

  if (file) {
    product.image = {
      filename: file.filename,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
      url: buildPublicImageUrl(file.filename),
      source: 'upload',
    };
    imageChanged = true;
  } else if (removeImage && oldFilename) {
    product.image = {
      filename: null,
      originalName: null,
      mimeType: null,
      size: 0,
      url: null,
      source: 'none',
    };
    imageRemoved = true;
  }

  await product.save();

  // Delete old image file only after MongoDB save succeeds
  if ((imageChanged || imageRemoved) && oldFilename) {
    await deleteUploadedFile(oldFilename);
  }

  let telegramResult = null;
  if (syncToTelegram && (product.telegramMessageId || telegramService.configured)) {
    telegramResult = await telegramService.updateProductPost(product, { imageChanged, imageRemoved });
    if (telegramResult.synced) {
      product.telegramMessageId = telegramResult.messageId;
      product.telegramChatId = telegramResult.chatId;
      product.telegramMediaType = telegramResult.mediaType;
      product.telegramFileId = telegramResult.fileId;
      product.telegramCanManage = telegramResult.canManage;
      product.telegramSyncStatus = 'synced';
      product.telegramSyncedAt = new Date();
      product.telegramLastError = null;
    } else if (telegramResult.status === 'external') {
      product.telegramSyncStatus = 'external';
      product.telegramLastError = telegramResult.error;
    } else {
      product.telegramSyncStatus = telegramResult.status || 'failed';
      product.telegramLastError = telegramResult.error || null;
    }
    await product.save();
  }

  return { product, telegramResult };
}

async function deleteProduct(id, { deleteFromTelegram = true } = {}) {
  const product = await getProductById(id);

  let telegramResult = { deleted: false, skipped: true, reason: null };
  if (deleteFromTelegram && product.telegramMessageId && product.telegramCanManage) {
    telegramResult = await telegramService.deleteProductPost(product);
  } else if (product.telegramMessageId && !product.telegramCanManage) {
    telegramResult = {
      deleted: false,
      skipped: true,
      reason: 'Bu post boshqa bot/foydalanuvchi tomonidan joylangan — Telegram post saqlab qolindi.',
    };
  }

  const filename = product.image?.filename || null;
  await product.deleteOne();

  if (filename) {
    await deleteUploadedFile(filename);
  }

  return { deletedId: id, name: product.name, telegramResult };
}

async function deleteProductImage(id, { syncToTelegram = true } = {}) {
  const product = await getProductById(id);
  const oldFilename = product.image?.filename || null;

  if (!oldFilename && !product.image?.url) {
    return { product, telegramResult: null };
  }

  product.image = {
    filename: null,
    originalName: null,
    mimeType: null,
    size: 0,
    url: null,
    source: 'none',
  };
  await product.save();

  if (oldFilename) {
    await deleteUploadedFile(oldFilename);
  }

  let telegramResult = null;
  if (syncToTelegram && product.telegramMessageId && product.telegramCanManage) {
    telegramResult = await telegramService.updateProductPost(product, { imageRemoved: true });
    if (telegramResult.synced) {
      product.telegramMessageId = telegramResult.messageId;
      product.telegramChatId = telegramResult.chatId;
      product.telegramMediaType = telegramResult.mediaType;
      product.telegramFileId = telegramResult.fileId;
      product.telegramSyncStatus = 'synced';
      product.telegramSyncedAt = new Date();
      product.telegramLastError = null;
    } else {
      product.telegramSyncStatus = telegramResult.status || 'failed';
      product.telegramLastError = telegramResult.error || null;
    }
    await product.save();
  }

  return { product, telegramResult };
}

async function syncSingleProductToTelegram(id) {
  const product = await getProductById(id);
  if (!telegramService.configured) {
    throw new AppError('Telegram sozlanmagan. Avval .env faylida TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID ni kiriting.', 400);
  }

  const result = product.telegramMessageId && product.telegramCanManage
    ? await telegramService.updateProductPost(product)
    : product.telegramMessageId && !product.telegramCanManage
      ? {
          synced: false,
          status: 'external',
          error: 'Bu post tashqi manbadan import qilingan, shuning uchun qayta tahrirlanmadi.',
        }
      : await telegramService.publishProduct(product);

  if (result.synced) {
    product.telegramMessageId = result.messageId;
    product.telegramChatId = result.chatId;
    product.telegramMediaType = result.mediaType;
    product.telegramFileId = result.fileId;
    product.telegramCanManage = true;
    product.telegramSyncStatus = 'synced';
    product.telegramSyncedAt = new Date();
    product.telegramPostDate = result.postDate || product.telegramPostDate || new Date();
    product.telegramLastError = null;
  } else {
    product.telegramSyncStatus = result.status || 'failed';
    product.telegramLastError = result.error || null;
  }

  await product.save();
  return { product, telegramResult: result };
}

async function importTelegramPosts(posts = [], chatIdOverride = '') {
  if (!Array.isArray(posts) || posts.length === 0) {
    throw new AppError('Import qilish uchun kamida bitta post kiritilishi kerak.', 400);
  }

  const defaultChatId = (chatIdOverride || '').trim() || 'manual-import';
  const summary = {
    total: posts.length,
    created: 0,
    duplicates: 0,
    errors: [],
  };

  for (let i = 0; i < posts.length; i += 1) {
    const entry = posts[i];
    try {
      const rawText = typeof entry === 'string' ? entry : entry.text || entry.caption || '';
      const parsed = parseTelegramPostText(rawText);

      const messageId =
        entry && typeof entry === 'object' && entry.messageId !== undefined && entry.messageId !== ''
          ? Number(entry.messageId)
          : null;
      const chatId =
        (entry && typeof entry === 'object' && entry.chatId ? String(entry.chatId).trim() : '') ||
        defaultChatId;

      if (messageId !== null && Number.isFinite(messageId)) {
        const existing = await Product.findOne({ telegramChatId: chatId, telegramMessageId: messageId });
        if (existing) {
          summary.duplicates += 1;
          continue;
        }
      }

      const name = (entry?.name || parsed.name || '').trim();
      if (!name) {
        summary.errors.push(`Post #${i + 1}: mahsulot nomi topilmadi.`);
        continue;
      }

      const price = entry?.price !== undefined && entry?.price !== '' ? Number(entry.price) : parsed.price;

      await Product.create({
        name: name.slice(0, 160),
        description: (entry?.description ?? parsed.description ?? '').trim().slice(0, 3000),
        price: Number.isFinite(price) && price >= 0 ? price : 0,
        currency: (entry?.currency || parsed.currency || 'UZS').toUpperCase(),
        category: (entry?.category || parsed.category || 'Umumiy').trim().slice(0, 80),
        sku: (entry?.sku || parsed.sku || '').trim().slice(0, 64),
        stock: Number.isFinite(Number(entry?.stock)) ? Math.max(0, Math.floor(Number(entry.stock))) : parsed.stock,
        status: 'active',
        source: 'import',
        telegramMessageId: Number.isFinite(messageId) ? messageId : null,
        telegramChatId: Number.isFinite(messageId) ? chatId : null,
        telegramMediaType: entry?.hasPhoto ? 'photo' : 'text',
        telegramCanManage: false,
        telegramSyncStatus: Number.isFinite(messageId) ? 'external' : 'not_synced',
        telegramPostDate: entry?.date ? new Date(entry.date) : new Date(),
      });

      summary.created += 1;
    } catch (err) {
      if (err.code === 11000) {
        summary.duplicates += 1;
      } else {
        summary.errors.push(`Post #${i + 1}: ${err.message}`);
      }
    }
  }

  return summary;
}

module.exports = {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  deleteProductImage,
  syncSingleProductToTelegram,
  importTelegramPosts,
};

