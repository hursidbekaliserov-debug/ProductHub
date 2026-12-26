const mongoose = require('mongoose');

const imageSchema = new mongoose.Schema(
  {
    filename: { type: String, default: null },
    originalName: { type: String, default: null },
    mimeType: { type: String, default: null },
    size: { type: Number, default: 0 },
    url: { type: String, default: null },
    source: {
      type: String,
      enum: ['upload', 'telegram', 'none'],
      default: 'none',
    },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Mahsulot nomi majburiy'],
      trim: true,
      maxlength: [160, 'Mahsulot nomi 160 belgidan oshmasligi kerak'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [3000, 'Tavsif 3000 belgidan oshmasligi kerak'],
    },
    price: {
      type: Number,
      required: [true, 'Narx majburiy'],
      min: [0, 'Narx manfiy bo‘lishi mumkin emas'],
    },
    currency: {
      type: String,
      enum: ['UZS', 'USD', 'EUR', 'RUB'],
      default: 'UZS',
      uppercase: true,
      trim: true,
    },
    category: {
      type: String,
      trim: true,
      default: 'Umumiy',
      maxlength: [80, 'Kategoriya nomi 80 belgidan oshmasligi kerak'],
    },
    sku: {
      type: String,
      trim: true,
      default: '',
      maxlength: [64, 'SKU 64 belgidan oshmasligi kerak'],
    },
    stock: {
      type: Number,
      min: [0, 'Qoldiq manfiy bo‘lishi mumkin emas'],
      default: 0,
    },
    status: {
      type: String,
      enum: ['active', 'draft', 'archived'],
      default: 'active',
    },
    image: {
      type: imageSchema,
      default: () => ({}),
    },
    source: {
      type: String,
      enum: ['admin', 'telegram', 'import'],
      default: 'admin',
    },
    // Telegram synchronization fields
    telegramMessageId: {
      type: Number,
      default: null,
    },
    telegramChatId: {
      type: String,
      default: null,
      trim: true,
    },
    telegramMediaType: {
      type: String,
      enum: ['photo', 'text', 'document', 'none'],
      default: 'none',
    },
    telegramFileId: {
      type: String,
      default: null,
    },
    telegramCanManage: {
      // True when the post was created by our bot (safe to edit/delete automatically)
      type: Boolean,
      default: false,
    },
    telegramSyncStatus: {
      type: String,
      enum: ['synced', 'pending', 'failed', 'not_synced', 'external'],
      default: 'not_synced',
    },
    telegramLastError: {
      type: String,
      default: null,
    },
    telegramSyncedAt: {
      type: Date,
      default: null,
    },
    telegramPostDate: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Prevent duplicate Telegram posts for the same chat + message ID
productSchema.index(
  { telegramChatId: 1, telegramMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      telegramChatId: { $type: 'string' },
      telegramMessageId: { $type: 'number' },
    },
  }
);

// Speed up search and filtering
productSchema.index({ name: 'text', description: 'text', category: 'text', sku: 'text' });
productSchema.index({ category: 1, status: 1, createdAt: -1 });
productSchema.index({ telegramSyncStatus: 1 });

productSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id;
    return ret;
  },
});

const Product = mongoose.model('Product', productSchema);

module.exports = Product;

