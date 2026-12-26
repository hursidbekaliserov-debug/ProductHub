const express = require('express');
const productController = require('../controllers/productController');
const { handleImageUpload } = require('../middleware/upload');

const router = express.Router();

router.get('/', productController.getProducts);
router.get('/:id', productController.getProduct);
router.post('/', handleImageUpload, productController.createProduct);
router.put('/:id', handleImageUpload, productController.updateProduct);
router.delete('/:id', productController.deleteProduct);
router.delete('/:id/image', productController.removeProductImage);
router.post('/:id/sync-telegram', productController.syncProductToTelegram);

module.exports = router;

