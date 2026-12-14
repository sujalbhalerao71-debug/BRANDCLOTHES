const dataService = require('../services/dataService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

const productController = {
    /**
     * Get all products with optional filters
     */
    async getAllProducts(req, res) {
        try {
            const { category, search } = req.query;
            const products = await dataService.getProducts({ category, search });
            // For backwards-compatibility with existing frontend, return array directly or wrapped
            return res.json(products);
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Get single product by ID
     */
    async getProductById(req, res) {
        try {
            const product = await dataService.getProductById(req.params.id);
            if (!product) {
                return errorResponse(res, 'Product not found', 404);
            }
            return successResponse(res, product);
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Create a new product (Admin Only)
     */
    async createProduct(req, res) {
        try {
            const { name, price, category, stockBadge, description } = req.body;

            if (!name || !price) {
                return errorResponse(res, 'Product name and price are required', 400);
            }

            const parsedPrice = parseFloat(price);
            if (isNaN(parsedPrice) || parsedPrice <= 0) {
                return errorResponse(res, 'Price must be a positive number', 400);
            }

            let imagePath = '';
            let videoPath = '';

            if (req.files) {
                if (req.files['image'] && req.files['image'][0]) {
                    imagePath = `/uploads/${req.files['image'][0].filename}`;
                }
                if (req.files['video'] && req.files['video'][0]) {
                    videoPath = `/uploads/${req.files['video'][0].filename}`;
                }
            }

            const newProduct = await dataService.createProduct({
                name: name.trim(),
                price: parsedPrice,
                category: category ? category.toLowerCase().trim() : 't-shirts',
                stockBadge: stockBadge ? stockBadge.trim() : '',
                description: description ? description.trim() : '',
                image: imagePath,
                video: videoPath
            });

            return res.status(201).json({ success: true, product: newProduct });
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Update an existing product (Admin Only)
     */
    async updateProduct(req, res) {
        try {
            const { id } = req.params;
            const existing = await dataService.getProductById(id);

            if (!existing) {
                return errorResponse(res, 'Product not found', 404);
            }

            const { name, price, category, stockBadge, description } = req.body;
            const updatePayload = {};

            if (name) updatePayload.name = name.trim();
            if (price) {
                const parsedPrice = parseFloat(price);
                if (isNaN(parsedPrice) || parsedPrice <= 0) {
                    return errorResponse(res, 'Invalid price amount', 400);
                }
                updatePayload.price = parsedPrice;
            }
            if (category) updatePayload.category = category.toLowerCase().trim();
            if (stockBadge !== undefined) updatePayload.stockBadge = stockBadge.trim();
            if (description !== undefined) updatePayload.description = description.trim();

            if (req.files) {
                if (req.files['image'] && req.files['image'][0]) {
                    updatePayload.image = `/uploads/${req.files['image'][0].filename}`;
                }
                if (req.files['video'] && req.files['video'][0]) {
                    updatePayload.video = `/uploads/${req.files['video'][0].filename}`;
                }
            }

            const updatedProduct = await dataService.updateProduct(id, updatePayload);
            return res.json({ success: true, product: updatedProduct });
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    },

    /**
     * Delete product (Admin Only)
     */
    async deleteProduct(req, res) {
        try {
            const { id } = req.params;
            const deleted = await dataService.deleteProduct(id);

            if (!deleted) {
                return errorResponse(res, 'Product not found or already deleted', 404);
            }

            return res.json({ success: true, message: 'Product deleted successfully' });
        } catch (err) {
            return errorResponse(res, err.message, 500);
        }
    }
};

module.exports = productController;
