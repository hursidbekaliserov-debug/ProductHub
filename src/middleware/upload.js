const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { config } = require('../config/env');
const { ensureUploadDir } = require('../utils/fileHelper');

ensureUploadDir();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadDir();
    cb(null, config.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = MIME_TO_EXT[file.mimetype] || path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    const uniqueId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `product-${uniqueId}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    const err = new Error('Faqat rasm fayllari ruxsat etiladi (JPG, PNG, WEBP, GIF).');
    err.statusCode = 400;
    return cb(err, false);
  }
  return cb(null, true);
}

const uploadSingleImage = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.maxFileSizeBytes,
    files: 1,
  },
}).single('image');

function handleImageUpload(req, res, next) {
  uploadSingleImage(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: `Rasm hajmi ${config.maxFileSizeMb} MB dan oshmasligi kerak.`,
        });
      }
      return res.status(400).json({
        success: false,
        message: `Rasm yuklash xatosi: ${err.message}`,
      });
    }

    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Rasm yuklashda xatolik yuz berdi.',
    });
  });
}

module.exports = {
  handleImageUpload,
  ALLOWED_MIME_TYPES,
  MIME_TO_EXT,
};

