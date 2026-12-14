const dataService = require('../services/dataService');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const logger = require('../utils/logger');

/**
 * Helper to extract or fallback User ID from request
 */
const getUserId = (req) => {
    return req.user?.id || 
           req.admin?.username || 
           req.headers['x-user-id'] || 
           req.cookies?.user_id || 
           req.body?.userId || 
           req.query?.userId || 
           'guest_user_default';
};

const wishlistController = {
    /**
     * POST /api/wishlist/toggle
     * Add or remove an item from user's wishlist
     */
    async toggleWishlist(req, res) {
        try {
            const { productId } = req.body;
            if (!productId) {
                return errorResponse(res, 'Product ID is required', 400);
            }

            const userId = getUserId(req);
            const result = await dataService.toggleWishlist(userId, productId);

            logger.info(`Wishlist toggled for user ${userId}, product ${productId} -> ${result.isWishlisted ? 'Added' : 'Removed'}`);

            return successResponse(res, {
                isWishlisted: result.isWishlisted,
                count: result.count,
                products: result.products
            }, result.isWishlisted ? 'Item added to wishlist' : 'Item removed from wishlist');

        } catch (err) {
            logger.error('Error in toggleWishlist:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * GET /api/wishlist
     * Fetch user's wishlist items
     */
    async getWishlist(req, res) {
        try {
            const userId = getUserId(req);
            const products = await dataService.getWishlist(userId);

            return successResponse(res, {
                count: products.length,
                products: products
            }, 'Wishlist retrieved successfully');

        } catch (err) {
            logger.error('Error in getWishlist:', err);
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * DELETE /api/wishlist/:productId or POST /api/wishlist/remove
     * Remove item explicitly from wishlist
     */
    async removeFromWishlist(req, res) {
        try {
            const productId = req.params.productId || req.body.productId;
            if (!productId) {
                return errorResponse(res, 'Product ID is required', 400);
            }

            const userId = getUserId(req);
            const result = await dataService.removeFromWishlist(userId, productId);

            logger.info(`Product ${productId} removed from wishlist for user ${userId}`);

            return successResponse(res, {
                count: result.count,
                products: result.products
            }, 'Product removed from wishlist');

        } catch (err) {
            logger.error('Error in removeFromWishlist:', err);
            return errorResponse(res, err.message, 500);
        }
    }
};

module.exports = wishlistController;
