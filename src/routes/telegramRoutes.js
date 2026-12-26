const express = require('express');
const telegramController = require('../controllers/telegramController');

const router = express.Router();

router.get('/status', telegramController.getTelegramStatus);
router.post('/test', telegramController.testConnection);
router.post('/sync', telegramController.pullUpdates);
router.post('/webhook', telegramController.handleWebhook);
router.post('/import', telegramController.importPosts);

module.exports = router;

