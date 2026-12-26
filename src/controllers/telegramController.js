const telegramService = require('../services/telegramService');
const productService = require('../services/productService');
const { config } = require('../config/env');
const { AppError } = require('../middleware/errorHandler');

async function getTelegramStatus(_req, res, next) {
  try {
    const status = await telegramService.getStatus();
    res.json({
      success: true,
      data: status,
    });
  } catch (err) {
    next(err);
  }
}

async function pullUpdates(_req, res, next) {
  try {
    if (!telegramService.configured) {
      throw new AppError(
        'Telegram sozlanmagan. .env faylida TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID ni kiriting.',
        400
      );
    }
    const summary = await telegramService.pollOnce();
    res.json({
      success: true,
      message: `Telegram tekshirildi: ${summary.created} yangi, ${summary.updated} yangilangan, ${summary.duplicates} takroriy.`,
      data: summary,
    });
  } catch (err) {
    next(err);
  }
}

async function handleWebhook(req, res, next) {
  try {
    if (config.telegram.webhookSecret) {
      const incomingSecret = req.get('x-telegram-bot-api-secret-token') || '';
      if (incomingSecret !== config.telegram.webhookSecret) {
        return res.status(401).json({ success: false, message: 'Invalid webhook secret.' });
      }
    }

    const result = await telegramService.processUpdate(req.body);
    res.json({ ok: true, result: result.action });
  } catch (err) {
    next(err);
  }
}

async function importPosts(req, res, next) {
  try {
    const { posts, chatId } = req.body || {};
    const summary = await productService.importTelegramPosts(posts, chatId || config.telegram.channelId);

    res.status(201).json({
      success: true,
      message: `Import yakunlandi: ${summary.created} qo‘shildi, ${summary.duplicates} takroriy o‘tkazib yuborildi.`,
      data: summary,
    });
  } catch (err) {
    next(err);
  }
}

async function testConnection(_req, res, next) {
  try {
    const result = await telegramService.verifyConnection();
    res.json({
      success: true,
      message: `Bot (@${result.bot.username}) va kanal (${result.channel.title}) muvaffaqiyatli ulandi!`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTelegramStatus,
  pullUpdates,
  handleWebhook,
  importPosts,
  testConnection,
};

