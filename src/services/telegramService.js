const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Product = require('../models/Product');
const SyncState = require('../models/SyncState');
const { config, isTelegramConfigured } = require('../config/env');
const { ensureUploadDir, getSafeFilePath, buildPublicImageUrl, deleteUploadedFile } = require('../utils/fileHelper');
const { formatProductForTelegram, parseTelegramPostText } = require('../utils/telegramParser');

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const SYNC_STATE_KEY = 'telegram_channel_sync';

class TelegramService {
  constructor() {
    this.pollTimer = null;
    this.isPolling = false;
    this.botInfo = null;
    this.chatInfo = null;
    this.lastError = null;
    this.lastSyncAt = null;
  }

  get configured() {
    return isTelegramConfigured();
  }

  getApiUrl(method) {
    return `${TELEGRAM_API_BASE}/bot${config.telegram.botToken}/${method}`;
  }

  getFileUrl(filePath) {
    return `${TELEGRAM_API_BASE}/file/bot${config.telegram.botToken}/${filePath}`;
  }

  async callApi(method, payload = null, { isMultipart = false, timeoutMs = 20000 } = {}) {
    if (!config.telegram.botToken) {
      throw new Error('TELEGRAM_BOT_TOKEN .env faylida ko‘rsatilmagan.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const options = {
        method: payload ? 'POST' : 'GET',
        signal: controller.signal,
      };

      if (payload) {
        if (isMultipart) {
          options.body = payload;
        } else {
          options.headers = { 'Content-Type': 'application/json' };
          options.body = JSON.stringify(payload);
        }
      }

      const response = await fetch(this.getApiUrl(method), options);
      const data = await response.json().catch(() => null);

      if (!response.ok || !data || !data.ok) {
        const desc = data?.description || `HTTP ${response.status}`;
        const err = new Error(`Telegram API xatosi (${method}): ${desc}`);
        err.telegramCode = data?.error_code || response.status;
        err.description = desc;
        throw err;
      }

      return data.result;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error(`Telegram API so‘rovi vaqti tugadi (${method}).`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async getStatus() {
    const status = {
      configured: this.configured,
      syncMode: config.telegram.syncMode,
      channelConfigured: Boolean(config.telegram.channelId),
      channelIdMasked: config.telegram.channelId
        ? config.telegram.channelId.startsWith('@')
          ? config.telegram.channelId
          : `${config.telegram.channelId.slice(0, 5)}***${config.telegram.channelId.slice(-3)}`
        : null,
      botUsername: this.botInfo?.username || null,
      botName: this.botInfo?.first_name || null,
      channelTitle:
        this.chatInfo?.title ||
        [this.chatInfo?.first_name, this.chatInfo?.last_name].filter(Boolean).join(' ') ||
        this.chatInfo?.username ||
        null,
      chatType: this.chatInfo?.type || null,
      isPolling: Boolean(this.pollTimer),
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      capabilities: {
        canReadHistoryAutomatically: false,
        note: 'Telegram Bot API eski kanal postlari tarixini avtomatik o‘qiy olmaydi. Yangi postlar avtomatik sinxronlanadi, eski postlarni esa Import bo‘limi yoki botga forward qilish orqali qo‘shishingiz mumkin.',
      },
    };

    if (this.configured && !this.botInfo) {
      try {
        await this.verifyConnection();
        status.botUsername = this.botInfo?.username || null;
        status.botName = this.botInfo?.first_name || null;
        status.channelTitle = this.chatInfo?.title || null;
      } catch (err) {
        status.lastError = err.message;
      }
    }

    return status;
  }

  async verifyConnection() {
    if (!this.configured) {
      throw new Error('TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID .env faylida sozlanmagan.');
    }

    const me = await this.callApi('getMe');
    this.botInfo = me;

    const chat = await this.callApi('getChat', { chat_id: config.telegram.channelId });
    this.chatInfo = chat;
    this.lastError = null;

    const displayTitle = chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || String(chat.id);
    return {
      bot: {
        id: me.id,
        username: me.username,
        name: me.first_name,
      },
      channel: {
        id: String(chat.id),
        title: displayTitle,
        username: chat.username || null,
        type: chat.type,
      },
    };
  }

  normalizeChatId(chatId) {
    if (chatId === undefined || chatId === null) return '';
    return String(chatId).trim();
  }

  matchesConfiguredChannel(chat) {
    if (!chat || !config.telegram.channelId) return false;
    const configured = config.telegram.channelId.trim().toLowerCase();
    const chatId = String(chat.id).toLowerCase();
    const chatUsername = chat.username ? `@${chat.username.toLowerCase()}` : '';
    const knownChatId = this.chatInfo?.id ? String(this.chatInfo.id).toLowerCase() : '';

    return (
      chatId === configured ||
      (chatUsername && chatUsername === configured) ||
      (knownChatId && chatId === knownChatId)
    );
  }

  async downloadTelegramPhoto(fileId) {
    if (!fileId) return null;
    const fileInfo = await this.callApi('getFile', { file_id: fileId });
    if (!fileInfo?.file_path) return null;

    const ext = path.extname(fileInfo.file_path).toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    const filename = `tg-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${safeExt}`;

    ensureUploadDir();
    const targetPath = getSafeFilePath(filename);
    if (!targetPath) return null;

    const res = await fetch(this.getFileUrl(fileInfo.file_path));
    if (!res.ok) {
      throw new Error(`Telegram rasmini yuklab olishda xato: HTTP ${res.status}`);
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    await fs.promises.writeFile(targetPath, buffer);

    const mimeMap = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
    };

    return {
      filename,
      originalName: path.basename(fileInfo.file_path),
      mimeType: mimeMap[safeExt] || 'image/jpeg',
      size: buffer.length,
      url: buildPublicImageUrl(filename),
      source: 'telegram',
    };
  }

  async publishProduct(product) {
    if (!this.configured) {
      return {
        synced: false,
        status: 'not_synced',
        error: 'Telegram sozlanmagan (.env faylida TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID ni kiriting).',
      };
    }

    const chatId = config.telegram.channelId;
    const hasLocalImage = Boolean(product.image?.filename && getSafeFilePath(product.image.filename));
    const localImagePath = hasLocalImage ? getSafeFilePath(product.image.filename) : null;
    const imageExists = localImagePath && fs.existsSync(localImagePath);

    try {
      let result;
      let mediaType = 'text';
      let telegramFileId = null;

      if (imageExists) {
        const caption = formatProductForTelegram(product, { isCaption: true });
        const formData = new FormData();
        formData.append('chat_id', chatId);
        formData.append('caption', caption);
        formData.append('parse_mode', 'HTML');

        const fileBuffer = await fs.promises.readFile(localImagePath);
        const blob = new Blob([fileBuffer], { type: product.image.mimeType || 'image/jpeg' });
        formData.append('photo', blob, product.image.originalName || product.image.filename);

        result = await this.callApi('sendPhoto', formData, { isMultipart: true, timeoutMs: 30000 });
        mediaType = 'photo';
        telegramFileId = Array.isArray(result.photo) && result.photo.length > 0
          ? result.photo[result.photo.length - 1].file_id
          : null;
      } else {
        const text = formatProductForTelegram(product, { isCaption: false });
        result = await this.callApi('sendMessage', {
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
        });
      }

      this.lastSyncAt = new Date();
      this.lastError = null;

      return {
        synced: true,
        status: 'synced',
        messageId: result.message_id,
        chatId: String(result.chat?.id || chatId),
        mediaType,
        fileId: telegramFileId,
        postDate: result.date ? new Date(result.date * 1000) : new Date(),
        canManage: true,
        error: null,
      };
    } catch (err) {
      this.lastError = err.message;
      return {
        synced: false,
        status: 'failed',
        error: err.message,
      };
    }
  }

  async updateProductPost(product, { imageChanged = false, imageRemoved = false } = {}) {
    if (!this.configured) {
      return {
        synced: false,
        status: 'not_synced',
        error: 'Telegram sozlanmagan.',
      };
    }

    if (!product.telegramMessageId || !product.telegramChatId) {
      return this.publishProduct(product);
    }

    if (!product.telegramCanManage) {
      return {
        synced: false,
        status: 'external',
        error: 'Bu post boshqa foydalanuvchi yoki bot tomonidan joylangan — avtomatik tahrirlash xavfsizlik uchun o‘chirilgan.',
      };
    }

    const chatId = product.telegramChatId;
    const messageId = product.telegramMessageId;
    const localImagePath = product.image?.filename ? getSafeFilePath(product.image.filename) : null;
    const imageExists = Boolean(localImagePath && fs.existsSync(localImagePath));

    try {
      let result = null;
      let mediaType = product.telegramMediaType || 'text';
      let telegramFileId = product.telegramFileId || null;

      // Case 1: Image was replaced with a new uploaded file
      if (imageChanged && imageExists && product.telegramMediaType === 'photo') {
        const caption = formatProductForTelegram(product, { isCaption: true });
        const formData = new FormData();
        formData.append('chat_id', chatId);
        formData.append('message_id', String(messageId));

        const fileBuffer = await fs.promises.readFile(localImagePath);
        const blob = new Blob([fileBuffer], { type: product.image.mimeType || 'image/jpeg' });
        formData.append('photo', blob, product.image.originalName || product.image.filename);
        formData.append(
          'media',
          JSON.stringify({
            type: 'photo',
            media: 'attach://photo',
            caption,
            parse_mode: 'HTML',
          })
        );

        result = await this.callApi('editMessageMedia', formData, { isMultipart: true, timeoutMs: 30000 });
        mediaType = 'photo';
        telegramFileId = Array.isArray(result.photo) && result.photo.length > 0
          ? result.photo[result.photo.length - 1].file_id
          : telegramFileId;
      } else if (imageChanged && imageExists && product.telegramMediaType !== 'photo') {
        // Telegram cannot convert a text message to a photo via editMessageText; replace safely
        const oldMessageId = messageId;
        const republish = await this.publishProduct(product);
        if (republish.synced) {
          await this.safeDeleteByIds(chatId, oldMessageId).catch(() => {});
        }
        return republish;
      } else if (imageRemoved && product.telegramMediaType === 'photo') {
        // Telegram cannot strip media from a photo post; replace with text post
        const oldMessageId = messageId;
        const republish = await this.publishProduct(product);
        if (republish.synced) {
          await this.safeDeleteByIds(chatId, oldMessageId).catch(() => {});
        }
        return republish;
      } else if (product.telegramMediaType === 'photo') {
        const caption = formatProductForTelegram(product, { isCaption: true });
        await this.callApi('editMessageCaption', {
          chat_id: chatId,
          message_id: messageId,
          caption,
          parse_mode: 'HTML',
        });
      } else {
        const text = formatProductForTelegram(product, { isCaption: false });
        await this.callApi('editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
        });
      }

      this.lastSyncAt = new Date();
      this.lastError = null;

      return {
        synced: true,
        status: 'synced',
        messageId,
        chatId,
        mediaType,
        fileId: telegramFileId,
        canManage: true,
        error: null,
      };
    } catch (err) {
      // Ignore Telegram's harmless "message is not modified" error
      if (err.description && /message is not modified/i.test(err.description)) {
        return {
          synced: true,
          status: 'synced',
          messageId,
          chatId,
          mediaType: product.telegramMediaType,
          fileId: product.telegramFileId,
          canManage: true,
          error: null,
        };
      }
      this.lastError = err.message;
      return {
        synced: false,
        status: 'failed',
        error: err.message,
      };
    }
  }

  async safeDeleteByIds(chatId, messageId) {
    if (!this.configured || !chatId || !messageId) return { deleted: false, skipped: true };
    await this.callApi('deleteMessage', {
      chat_id: chatId,
      message_id: messageId,
    });
    return { deleted: true, skipped: false };
  }

  async deleteProductPost(product) {
    if (!this.configured) {
      return { deleted: false, skipped: true, reason: 'Telegram sozlanmagan.' };
    }
    if (!product.telegramMessageId || !product.telegramChatId) {
      return { deleted: false, skipped: true, reason: 'Mahsulot Telegram postiga ulanmagan.' };
    }
    if (!product.telegramCanManage) {
      return {
        deleted: false,
        skipped: true,
        reason: 'Bu post bot tomonidan joylanmagan, shuning uchun xavfsizlik maqsadida o‘chirilmadi.',
      };
    }

    try {
      await this.safeDeleteByIds(product.telegramChatId, product.telegramMessageId);
      this.lastSyncAt = new Date();
      this.lastError = null;
      return { deleted: true, skipped: false, reason: null };
    } catch (err) {
      // If message was already deleted in Telegram, consider it non-fatal
      if (err.description && /message to delete not found/i.test(err.description)) {
        return { deleted: true, skipped: false, reason: 'Post Telegramda allaqachon o‘chirilgan.' };
      }
      this.lastError = err.message;
      return { deleted: false, skipped: false, reason: err.message };
    }
  }

  async upsertFromChannelMessage(msg, { source = 'telegram', isEdit = false, forceCanManage = false } = {}) {
    if (!msg || !msg.message_id) return { action: 'ignored', reason: 'No message_id' };

    const chatId = this.normalizeChatId(msg.chat?.id || config.telegram.channelId);
    const messageId = msg.message_id;
    const rawText = msg.caption || msg.text || '';
    const photos = Array.isArray(msg.photo) ? msg.photo : [];
    const largestPhoto = photos.length > 0 ? photos[photos.length - 1] : null;

    // Ignore empty service messages
    if (!rawText.trim() && !largestPhoto) {
      return { action: 'ignored', reason: 'Empty message' };
    }

    const parsed = parseTelegramPostText(rawText);
    const existing = await Product.findOne({ telegramChatId: chatId, telegramMessageId: messageId });

    if (existing) {
      if (!isEdit && source !== 'import') {
        return { action: 'duplicate', product: existing };
      }

      // Update fields from edited Telegram post
      existing.name = parsed.name || existing.name;
      if (parsed.price > 0) existing.price = parsed.price;
      if (parsed.currency) existing.currency = parsed.currency;
      if (parsed.category && parsed.category !== 'Umumiy') existing.category = parsed.category;
      if (parsed.sku) existing.sku = parsed.sku;
      if (parsed.stock > 0) existing.stock = parsed.stock;
      existing.description = parsed.description || existing.description;
      existing.telegramSyncStatus = existing.telegramCanManage ? 'synced' : 'external';
      existing.telegramSyncedAt = new Date();
      existing.telegramLastError = null;

      if (largestPhoto && largestPhoto.file_id !== existing.telegramFileId) {
        try {
          const downloaded = await this.downloadTelegramPhoto(largestPhoto.file_id);
          if (downloaded) {
            if (existing.image?.filename) {
              await deleteUploadedFile(existing.image.filename);
            }
            existing.image = downloaded;
            existing.telegramFileId = largestPhoto.file_id;
            existing.telegramMediaType = 'photo';
          }
        } catch (err) {
          console.warn('[TelegramService] Failed to download updated photo:', err.message);
        }
      }

      await existing.save();
      return { action: 'updated', product: existing };
    }

    // Download image if attached
    let imageData = { source: 'none', filename: null, originalName: null, mimeType: null, size: 0, url: null };
    let mediaType = 'text';
    let telegramFileId = null;

    if (largestPhoto) {
      mediaType = 'photo';
      telegramFileId = largestPhoto.file_id;
      try {
        const downloaded = await this.downloadTelegramPhoto(largestPhoto.file_id);
        if (downloaded) {
          imageData = downloaded;
        }
      } catch (err) {
        console.warn('[TelegramService] Failed to download channel photo:', err.message);
      }
    }

    const canManage = forceCanManage || Boolean(msg.from?.id && this.botInfo?.id && msg.from.id === this.botInfo.id);

    try {
      const product = await Product.create({
        name: parsed.name,
        description: parsed.description,
        price: parsed.price,
        currency: parsed.currency,
        category: parsed.category,
        sku: parsed.sku,
        stock: parsed.stock,
        status: 'active',
        image: imageData,
        source,
        telegramMessageId: messageId,
        telegramChatId: chatId,
        telegramMediaType: mediaType,
        telegramFileId,
        telegramCanManage: canManage,
        telegramSyncStatus: canManage ? 'synced' : 'external',
        telegramSyncedAt: new Date(),
        telegramPostDate: msg.date ? new Date(msg.date * 1000) : new Date(),
      });

      return { action: 'created', product };
    } catch (err) {
      if (err.code === 11000) {
        const dup = await Product.findOne({ telegramChatId: chatId, telegramMessageId: messageId });
        return { action: 'duplicate', product: dup };
      }
      throw err;
    }
  }

  async handleBotCommand(msg) {
    const text = (msg.text || '').trim();
    const chatId = msg.chat.id;
    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase().split('@')[0];
    const arg = parts.slice(1).join(' ').trim();

    if (cmd === '/start' || cmd === '/help') {
      const help = [
        `👋 <b>ProductHub Bot</b>ga xush kelibsiz!`,
        ``,
        `Bu bot orqali mahsulotlarni to‘g‘ridan-to‘g‘ri MongoDB bazasiga qo‘shishingiz va boshqarishingiz mumkin.`,
        ``,
        `<b>Mahsulot qo‘shish uchun</b> rasm (caption bilan) yoki matn yuboring:`,
        `<pre>iPhone 15 Pro\nNarx: 13 500 000 so'm\nKategoriya: Telefonlar\nSKU: IP15P-256\nMavjud: 5\nYangi qutida, kafolat 1 yil</pre>`,
        ``,
        `<b>Buyruqlar:</b>`,
        `/list — oxirgi mahsulotlar ro‘yxati`,
        `/search <i>so‘z</i> — mahsulot qidirish`,
        `/stats — baza statistikasi`,
        `/help — yordam`,
        ``,
        `💡 Shuningdek, admin panelda qo‘shgan/tahrirlagan/o‘chirgan mahsulotlaringiz shu bot bilan avtomatik sinxronlanadi!`,
      ].join('\n');

      await this.callApi('sendMessage', {
        chat_id: chatId,
        text: help,
        parse_mode: 'HTML',
      });
      return { action: 'command_help' };
    }

    if (cmd === '/stats') {
      const [total, active, withImg] = await Promise.all([
        Product.countDocuments(),
        Product.countDocuments({ status: 'active' }),
        Product.countDocuments({ 'image.url': { $nin: [null, ''] } }),
      ]);
      await this.callApi('sendMessage', {
        chat_id: chatId,
        text: `📊 <b>Baza statistikasi</b>\n\n📦 Jami mahsulotlar: <b>${total}</b>\n✅ Faol: <b>${active}</b>\n🖼 Rasmli: <b>${withImg}</b>`,
        parse_mode: 'HTML',
      });
      return { action: 'command_stats' };
    }

    if (cmd === '/list' || cmd === '/mahsulotlar') {
      const items = await Product.find().sort({ createdAt: -1 }).limit(15);
      if (items.length === 0) {
        await this.callApi('sendMessage', {
          chat_id: chatId,
          text: `📭 Bazada hozircha mahsulot yo‘q.\nYangi mahsulot qo‘shish uchun rasm yoki matn yuboring!`,
        });
        return { action: 'command_list_empty' };
      }

      const lines = items.map((p, idx) => {
        const price = `${Number(p.price || 0).toLocaleString('en-US').replace(/,/g, ' ')} ${p.currency || 'UZS'}`;
        return `${idx + 1}. <b>${p.name}</b> — ${price}${p.category ? ` <i>(${p.category})</i>` : ''}`;
      });
      await this.callApi('sendMessage', {
        chat_id: chatId,
        text: `📦 <b>Oxirgi mahsulotlar (${items.length} ta):</b>\n\n${lines.join('\n')}`,
        parse_mode: 'HTML',
      });
      return { action: 'command_list' };
    }

    if (cmd === '/search') {
      if (!arg) {
        await this.callApi('sendMessage', {
          chat_id: chatId,
          text: `🔎 Qidiruv uchun so‘z kiriting. Masalan: <code>/search iphone</code>`,
          parse_mode: 'HTML',
        });
        return { action: 'command_search_usage' };
      }
      const escaped = arg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const items = await Product.find({
        $or: [{ name: regex }, { description: regex }, { category: regex }, { sku: regex }],
      })
        .sort({ createdAt: -1 })
        .limit(10);

      if (items.length === 0) {
        await this.callApi('sendMessage', {
          chat_id: chatId,
          text: `😕 "<b>${arg}</b>" bo‘yicha mahsulot topilmadi.`,
          parse_mode: 'HTML',
        });
        return { action: 'command_search_empty' };
      }

      const lines = items.map((p, idx) => {
        const price = `${Number(p.price || 0).toLocaleString('en-US').replace(/,/g, ' ')} ${p.currency || 'UZS'}`;
        return `${idx + 1}. <b>${p.name}</b> — ${price}`;
      });
      await this.callApi('sendMessage', {
        chat_id: chatId,
        text: `🔎 <b>"${arg}" bo‘yicha topildi (${items.length} ta):</b>\n\n${lines.join('\n')}`,
        parse_mode: 'HTML',
      });
      return { action: 'command_search' };
    }

    await this.callApi('sendMessage', {
      chat_id: chatId,
      text: `❓ Noma’lum buyruq. Mavjud buyruqlar uchun /help ni bosing.`,
    });
    return { action: 'command_unknown' };
  }

  async processUpdate(update) {
    if (!update) return { action: 'ignored' };

    // 1. New channel post
    if (update.channel_post) {
      const msg = update.channel_post;
      if (this.matchesConfiguredChannel(msg.chat)) {
        return this.upsertFromChannelMessage(msg, { source: 'telegram', isEdit: false });
      }
      return { action: 'ignored', reason: 'Different channel' };
    }

    // 2. Edited channel post
    if (update.edited_channel_post) {
      const msg = update.edited_channel_post;
      if (this.matchesConfiguredChannel(msg.chat)) {
        return this.upsertFromChannelMessage(msg, { source: 'telegram', isEdit: true });
      }
      return { action: 'ignored', reason: 'Different channel' };
    }

    // 3. Edited private message sent directly to the bot
    if (update.edited_message) {
      const msg = update.edited_message;
      if (msg.chat?.type === 'private' && this.matchesConfiguredChannel(msg.chat)) {
        const res = await this.upsertFromChannelMessage(msg, {
          source: 'telegram',
          isEdit: true,
          forceCanManage: false,
        });
        if (res.action === 'updated') {
          await this.callApi('sendMessage', {
            chat_id: msg.chat.id,
            text: `✏️ Mahsulot bazada yangilandi: <b>${res.product.name}</b>`,
            parse_mode: 'HTML',
            reply_to_message_id: msg.message_id,
          }).catch(() => {});
        }
        return res;
      }
      return { action: 'ignored', reason: 'Ignored edited_message' };
    }

    // 4. Direct message in private chat with the bot (bot-only mode) or forwarded channel post
    if (update.message) {
      const msg = update.message;

      // 4a. Forwarded post from a channel
      if (msg.forward_from_chat || msg.forward_origin?.chat) {
        const fwdChat = msg.forward_from_chat || msg.forward_origin.chat;
        const fwdMessageId = msg.forward_from_message_id || msg.forward_origin?.message_id;

        if (fwdMessageId && (this.matchesConfiguredChannel(fwdChat) || this.matchesConfiguredChannel(msg.chat))) {
          const synthetic = {
            message_id: fwdMessageId,
            chat: fwdChat,
            date: msg.forward_date || msg.forward_origin?.date || msg.date,
            caption: msg.caption,
            text: msg.text,
            photo: msg.photo,
          };
          const res = await this.upsertFromChannelMessage(synthetic, {
            source: 'import',
            isEdit: false,
            forceCanManage: false,
          });

          try {
            const replyText =
              res.action === 'created'
                ? `✅ Mahsulot import qilindi: <b>${res.product.name}</b>`
                : res.action === 'duplicate'
                  ? `ℹ️ Bu post allaqachon bazada mavjud: <b>${res.product.name}</b>`
                  : `⚠️ Post import qilinmadi (${res.reason || res.action})`;
            await this.callApi('sendMessage', {
              chat_id: msg.chat.id,
              text: replyText,
              parse_mode: 'HTML',
              reply_to_message_id: msg.message_id,
            });
          } catch (_err) {
            // Non-fatal
          }
          return res;
        }
      }

      // 4b. Bot commands (/start, /help, /list, /stats, /search)
      if (typeof msg.text === 'string' && msg.text.trim().startsWith('/')) {
        return this.handleBotCommand(msg);
      }

      // 4c. Private chat direct product add (bot-only mode!)
      if (msg.chat?.type === 'private' && this.matchesConfiguredChannel(msg.chat)) {
        const res = await this.upsertFromChannelMessage(msg, {
          source: 'telegram',
          isEdit: false,
          forceCanManage: false,
        });

        if (res.action === 'created') {
          const p = res.product;
          const price = `${Number(p.price || 0).toLocaleString('en-US').replace(/,/g, ' ')} ${p.currency || 'UZS'}`;
          await this.callApi('sendMessage', {
            chat_id: msg.chat.id,
            text: `✅ <b>Mahsulot bazaga qo‘shildi!</b>\n\n📦 Nomi: <b>${p.name}</b>\n💰 Narx: <b>${price}</b>\n🏷 Kategoriya: ${p.category || 'Umumiy'}\n🆔 TG Message ID: <code>${p.telegramMessageId}</code>`,
            parse_mode: 'HTML',
            reply_to_message_id: msg.message_id,
          }).catch(() => {});
        } else if (res.action === 'duplicate') {
          await this.callApi('sendMessage', {
            chat_id: msg.chat.id,
            text: `ℹ️ Bu mahsulot allaqachon bazada mavjud: <b>${res.product.name}</b>`,
            parse_mode: 'HTML',
            reply_to_message_id: msg.message_id,
          }).catch(() => {});
        }
        return res;
      }
    }

    return { action: 'ignored', reason: 'Unhandled update type' };
  }

  async getSyncState() {
    let state = await SyncState.findOne({ key: SYNC_STATE_KEY });
    if (!state) {
      state = await SyncState.create({ key: SYNC_STATE_KEY, lastUpdateId: 0 });
    }
    return state;
  }

  async pollOnce() {
    if (!this.configured || this.isPolling) {
      return { fetched: 0, created: 0, updated: 0, duplicates: 0, ignored: 0 };
    }

    this.isPolling = true;
    const summary = { fetched: 0, created: 0, updated: 0, duplicates: 0, ignored: 0 };

    try {
      const state = await this.getSyncState();
      const updates = await this.callApi('getUpdates', {
        offset: state.lastUpdateId > 0 ? state.lastUpdateId + 1 : undefined,
        timeout: 0,
        limit: 50,
        allowed_updates: ['channel_post', 'edited_channel_post', 'message', 'edited_message'],
      });

      summary.fetched = Array.isArray(updates) ? updates.length : 0;

      if (summary.fetched > 0) {
        let maxUpdateId = state.lastUpdateId;
        for (const update of updates) {
          try {
            const result = await this.processUpdate(update);
            if (result.action === 'created') summary.created += 1;
            else if (result.action === 'updated') summary.updated += 1;
            else if (result.action === 'duplicate') summary.duplicates += 1;
            else summary.ignored += 1;
          } catch (err) {
            console.error('[TelegramService] Error processing update:', update.update_id, err.message);
          }

          if (update.update_id > maxUpdateId) {
            maxUpdateId = update.update_id;
          }
        }

        state.lastUpdateId = maxUpdateId;
      }

      state.lastSyncAt = new Date();
      state.lastError = null;
      await state.save();

      this.lastSyncAt = state.lastSyncAt;
      this.lastError = null;
    } catch (err) {
      this.lastError = err.message;
      try {
        await SyncState.findOneAndUpdate(
          { key: SYNC_STATE_KEY },
          { lastError: err.message },
          { upsert: true }
        );
      } catch (_e) {
        // Ignore secondary error
      }
      console.warn('[TelegramService] Poll error:', err.message);
    } finally {
      this.isPolling = false;
    }

    return summary;
  }

  async startPolling() {
    if (!this.configured) {
      console.log('[Telegram] Bot token or channel ID not set — sync standby mode.');
      return;
    }
    if (config.telegram.syncMode !== 'polling') {
      console.log(`[Telegram] Sync mode is "${config.telegram.syncMode}" — polling disabled.`);
      return;
    }
    if (this.pollTimer) return;

    try {
      const info = await this.verifyConnection();
      console.log(`[Telegram] Connected as @${info.bot.username} -> channel "${info.channel.title}"`);
    } catch (err) {
      console.warn('[Telegram] Initial connection check failed (will keep retrying):', err.message);
    }

    // Make sure webhook is cleared when using polling
    this.callApi('deleteWebhook').catch(() => {});

    this.pollTimer = setInterval(() => {
      this.pollOnce().catch(() => {});
    }, config.telegram.pollIntervalMs);

    // Trigger an immediate initial poll
    this.pollOnce().catch(() => {});
  }

  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

const telegramService = new TelegramService();

module.exports = telegramService;

