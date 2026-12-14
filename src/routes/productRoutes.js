const express = require('express');
const router = express.Router();
const productController = require('../controllers/productController');
const { requireAdminAuth } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');

// Public Product Routes
router.get('/', productController.getAllProducts);
router.get('/:id', productController.getProductById);

// Admin-Protected Product Routes
router.post(
    '/',
    requireAdminAuth,
    upload.fields([{ name: 'image', maxCount: 1 }, { name: 'video', maxCount: 1 }]),
    productController.createProduct
);

router.put(
    '/:id',
    requireAdminAuth,
    upload.fields([{ name: 'image', maxCount: 1 }, { name: 'video', maxCount: 1 }]),
    productController.updateProduct
);

router.delete(
    '/:id',
    requireAdminAuth,
    productController.deleteProduct
);

module.exports = router;
