const mongoose = require('mongoose');

class AppError extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `So‘ralgan manzil topilmadi: ${req.method} ${req.originalUrl}`,
  });
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Serverda ichki xatolik yuz berdi.';
  let details = err.details || undefined;

  if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Noto‘g‘ri ID formati: ${err.value}`;
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    details = Object.values(err.errors).map((e) => e.message);
    message = details[0] || 'Ma‘lumotlar validatsiyadan o‘tmadi.';
  } else if (err.code === 11000) {
    statusCode = 409;
    message = 'Bu ma‘lumot bazada allaqachon mavjud (takroriy yozuv).';
  }

  if (statusCode >= 500) {
    console.error('[ErrorHandler]', err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(details ? { details } : {}),
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};

