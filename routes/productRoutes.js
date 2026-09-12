const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const dataFilePath = path.join(__dirname, '..', 'data', 'products.json');
const uploadDir = path.join(__dirname, '..', 'public', 'uploads');

if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const getProducts = () => {
    if (!fs.existsSync(dataFilePath)) return [];
    try {
        const data = fs.readFileSync(dataFilePath, 'utf8');
        return JSON.parse(data || '[]');
    } catch (err) {
        return [];
    }
};

const saveProducts = (products) => {
    fs.writeFileSync(dataFilePath, JSON.stringify(products, null, 2));
};

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const upload = multer({ storage });

// Get all products
router.get('/', (req, res) => {
    res.json(getProducts());
});

// Add product
router.post('/', upload.fields([{ name: 'image' }, { name: 'video' }]), (req, res) => {
    try {
        const { name, price, category, stockBadge } = req.body;
        const products = getProducts();

        const newProduct = {
            _id: 'PROD-' + Date.now(),
            name,
            price: parseFloat(price),
            category: category ? category.toLowerCase() : 't-shirts',
            stockBadge: stockBadge || '',
            image: req.files && req.files['image'] ? `/uploads/${req.files['image'][0].filename}` : '',
            video: req.files && req.files['video'] ? `/uploads/${req.files['video'][0].filename}` : ''
        };

        products.push(newProduct);
        saveProducts(products);
        res.json({ success: true, product: newProduct });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Edit product
router.put('/:id', upload.fields([{ name: 'image' }, { name: 'video' }]), (req, res) => {
    try {
        const { name, price, category, stockBadge } = req.body;
        let products = getProducts();
        const index = products.findIndex(p => p._id === req.params.id);

        if (index === -1) {
            return res.status(404).json({ success: false, message: 'Product not found.' });
        }

        products[index].name = name;
        products[index].price = parseFloat(price);
        products[index].category = category ? category.toLowerCase() : products[index].category;
        products[index].stockBadge = stockBadge !== undefined ? stockBadge : products[index].stockBadge;

        if (req.files && req.files['image']) {
            products[index].image = `/uploads/${req.files['image'][0].filename}`;
        }
        if (req.files && req.files['video']) {
            products[index].video = `/uploads/${req.files['video'][0].filename}`;
        }

        saveProducts(products);
        res.json({ success: true, product: products[index] });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Delete product
router.delete('/:id', (req, res) => {
    let products = getProducts();
    products = products.filter(p => p._id !== req.params.id);
    saveProducts(products);
    res.json({ success: true });
});

module.exports = router;