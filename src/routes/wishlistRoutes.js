const express = require('express');
const router = express.Router();
const wishlistController = require('../controllers/wishlistController');

// Toggle item in user's wishlist
router.post('/toggle', wishlistController.toggleWishlist);

// Fetch user's wishlist items
router.get('/', wishlistController.getWishlist);

// Remove item from wishlist
router.delete('/:productId', wishlistController.removeFromWishlist);
router.post('/remove', wishlistController.removeFromWishlist);

module.exports = router;
