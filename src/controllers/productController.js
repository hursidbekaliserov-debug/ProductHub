const productService = require('../services/productService');
const { AppError } = require('../middleware/errorHandler');
const { validateProductPayload, parseBooleanFlag } = require('../utils/validators');
const { deleteUploadedFile } = require('../utils/fileHelper');

async function getProducts(req, res, next) {
  try {
    const result = await productService.listProducts(req.query);
    res.json({
      success: true,
      data: result.items,
      pagination: result.pagination,
      categories: result.categories,
      stats: result.stats,
    });
  } catch (err) {
    next(err);
  }
}

async function getProduct(req, res, next) {
  try {
    const product = await productService.getProductById(req.params.id);
    res.json({
      success: true,
      data: product,
    });
  } catch (err) {
    next(err);
  }
}

async function createProduct(req, res, next) {
  try {
    const validation = validateProductPayload(req.body, { isUpdate: false });
    if (!validation.valid) {
      if (req.file?.filename) await deleteUploadedFile(req.file.filename);
      throw new AppError(validation.errors[0], 400, validation.errors);
    }

    const syncToTelegram = parseBooleanFlag(req.body.syncToTelegram, true);
    const { product, telegramResult } = await productService.createProduct(validation.data, req.file, {
      syncToTelegram,
    });

    res.status(201).json({
      success: true,
      message:
        telegramResult?.synced
          ? 'Mahsulot saqlandi va Telegram kanaliga joylandi.'
          : 'Mahsulot MongoDB bazasiga saqlandi.',
      data: product,
      telegram: telegramResult,
    });
  } catch (err) {
    if (req.file?.filename) {
      await deleteUploadedFile(req.file.filename).catch(() => {});
    }
    next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    const validation = validateProductPayload(req.body, { isUpdate: true });
    if (!validation.valid) {
      if (req.file?.filename) await deleteUploadedFile(req.file.filename);
      throw new AppError(validation.errors[0], 400, validation.errors);
    }

    const removeImage = parseBooleanFlag(req.body.removeImage, false);
    const syncToTelegram = parseBooleanFlag(req.body.syncToTelegram, true);

    const { product, telegramResult } = await productService.updateProduct(
      req.params.id,
      validation.data,
      req.file,
      { removeImage, syncToTelegram }
    );

    res.json({
      success: true,
      message:
        telegramResult?.synced
          ? 'Mahsulot va Telegram posti yangilandi.'
          : 'Mahsulot MongoDB bazasida yangilandi.',
      data: product,
      telegram: telegramResult,
    });
  } catch (err) {
    if (req.file?.filename) {
      await deleteUploadedFile(req.file.filename).catch(() => {});
    }
    next(err);
  }
}

async function deleteProduct(req, res, next) {
  try {
    const deleteFromTelegram = parseBooleanFlag(req.query.deleteFromTelegram, true);
    const result = await productService.deleteProduct(req.params.id, { deleteFromTelegram });

    res.json({
      success: true,
      message: result.telegramResult?.deleted
        ? 'Mahsulot va Telegram posti o‘chirildi.'
        : 'Mahsulot MongoDB bazasidan o‘chirildi.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function removeProductImage(req, res, next) {
  try {
    const syncToTelegram = parseBooleanFlag(req.query.syncToTelegram, true);
    const { product, telegramResult } = await productService.deleteProductImage(req.params.id, {
      syncToTelegram,
    });

    res.json({
      success: true,
      message: 'Mahsulot rasmi o‘chirildi.',
      data: product,
      telegram: telegramResult,
    });
  } catch (err) {
    next(err);
  }
}

async function syncProductToTelegram(req, res, next) {
  try {
    const { product, telegramResult } = await productService.syncSingleProductToTelegram(req.params.id);

    res.json({
      success: true,
      message: telegramResult?.synced
        ? 'Mahsulot Telegram bilan sinxronlandi.'
        : telegramResult?.error || 'Sinxronlash amalga oshmadi.',
      data: product,
      telegram: telegramResult,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  removeProductImage,
  syncProductToTelegram,
};

