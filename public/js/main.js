let allProducts = [];
let cart = [];
let currentCategory = 'all';

// ⚠️ YAHAN APNI PERSONAL UPI ID DALEIN (PhonePe / GPay / Paytm UPI ID)
const MY_PERSONAL_UPI_ID = "sujalbhalerao71@okhdfcbank"; 

document.addEventListener('DOMContentLoaded', () => {
    fetchProducts();

    // Search bar event
    const searchInput = document.getElementById('search-input');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            renderProducts(e.target.value);
        });
    }

    // Category filter events
    const catContainer = document.getElementById('category-filters');
    if (catContainer) {
        catContainer.addEventListener('click', (e) => {
            if (e.target.classList.contains('filter-btn')) {
                document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                currentCategory = e.target.getAttribute('data-cat');
                renderProducts(document.getElementById('search-input').value);
            }
        });
    }

    // Cart Modal Controls
    const cartBtn = document.getElementById('cart-btn');
    const closeCart = document.getElementById('close-cart');
    const cartModal = document.getElementById('cart-modal');

    if (cartBtn) cartBtn.addEventListener('click', () => { cartModal.style.display = 'flex'; renderCart(); });
    if (closeCart) closeCart.addEventListener('click', () => { cartModal.style.display = 'none'; });

    // Size Guide Controls
    const sizeGuideModal = document.getElementById('size-guide-modal');
    const closeSizeGuide = document.getElementById('close-size-guide');
    if (closeSizeGuide) closeSizeGuide.addEventListener('click', () => { sizeGuideModal.style.display = 'none'; });
});

function openSizeGuide() {
    const sizeGuideModal = document.getElementById('size-guide-modal');
    if (sizeGuideModal) sizeGuideModal.style.display = 'flex';
}

async function fetchProducts() {
    try {
        const res = await fetch('/api/products');
        allProducts = await res.json();
        renderProducts();
    } catch (err) {
        console.error('Error fetching products:', err);
    }
}

function renderProducts(searchQuery = '') {
    const container = document.getElementById('product-list');
    if (!container) return;

    let filtered = allProducts;

    if (currentCategory !== 'all') {
        filtered = filtered.filter(p => p.category && p.category.toLowerCase() === currentCategory.toLowerCase());
    }

    if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        filtered = filtered.filter(p => p.name.toLowerCase().includes(q) || (p.category && p.category.toLowerCase().includes(q)));
    }

    if (filtered.length === 0) {
        container.innerHTML = `<div class="no-products"><p>No items found matching your criteria.</p></div>`;
        return;
    }

    container.innerHTML = filtered.map(p => {
        const safeName = p.name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
        const productId = p._id || p.id;

        return `
            <div class="product-card">
                <div class="product-media">
                    ${p.stockBadge ? `<span class="stock-badge">${p.stockBadge}</span>` : ''}
                    <span class="category-badge">${p.category || ''}</span>
                    ${p.video 
                        ? `<video src="${p.video}" autoplay loop muted playsinline></video>` 
                        : `<img src="${p.image || 'https://via.placeholder.com/350x420?text=Brand+Clothes'}" alt="${safeName}">`}
                </div>
                <div class="product-info">
                    <h3>${p.name}</h3>
                    <div class="price-row">
                        <span class="price">₹${Number(p.price).toFixed(2)}</span>
                        <a href="javascript:void(0)" class="size-chart-link" onclick="openSizeGuide()">Size Chart</a>
                    </div>
                    
                    <div class="size-selector">
                        <label>Select Size:</label>
                        <div class="size-options" id="size-group-${productId}">
                            <button type="button" class="size-btn" onclick="selectSize('${productId}', 'S', this)">S</button>
                            <button type="button" class="size-btn active" onclick="selectSize('${productId}', 'M', this)">M</button>
                            <button type="button" class="size-btn" onclick="selectSize('${productId}', 'L', this)">L</button>
                            <button type="button" class="size-btn" onclick="selectSize('${productId}', 'XL', this)">XL</button>
                        </div>
                    </div>

                    <button class="btn-cart" onclick="addToCart('${productId}', '${safeName}', ${p.price})">
                        <i class="fa-solid fa-bag-shopping"></i> Add To Bag
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

const selectedSizes = {};

function selectSize(productId, size, btn) {
    selectedSizes[productId] = size;
    const parent = btn.parentElement;
    parent.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
}

function addToCart(id, name, price) {
    const size = selectedSizes[id] || 'M';
    const itemKey = `${id}-${size}`;

    const item = cart.find(i => i.key === itemKey);
    if (item) {
        item.quantity++;
    } else {
        cart.push({ key: itemKey, id, name, price, size, quantity: 1 });
    }

    updateCartBadge();
    alert(`Added ${name} (Size: ${size}) to your bag!`);
}

function updateCartBadge() {
    const totalQty = cart.reduce((a, b) => a + b.quantity, 0);
    const badge = document.getElementById('cart-count');
    if (badge) badge.innerText = totalQty;
}

function renderCart() {
    const container = document.getElementById('cart-items');
    if (!container) return;

    let total = 0;

    if (cart.length === 0) {
        container.innerHTML = '<p class="empty-cart-msg">Your shopping bag is empty.</p>';
        document.getElementById('cart-total').innerText = '0.00';
        return;
    }

    container.innerHTML = cart.map((item, index) => {
        const itemTotal = item.price * item.quantity;
        total += itemTotal;
        return `
            <div class="cart-item">
                <div class="cart-item-details">
                    <h4>${item.name}</h4>
                    <span class="cart-item-meta">Size: <strong>${item.size}</strong> | Price: ₹${item.price}</span>
                    <div class="qty-controls">
                        <button onclick="changeQty(${index}, -1)">-</button>
                        <span>${item.quantity}</span>
                        <button onclick="changeQty(${index}, 1)">+</button>
                    </div>
                </div>
                <div class="cart-item-price">
                    ₹${itemTotal.toFixed(2)}
                    <button class="remove-btn" onclick="removeItem(${index})"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');

    document.getElementById('cart-total').innerText = total.toFixed(2);
}

function changeQty(index, delta) {
    cart[index].quantity += delta;
    if (cart[index].quantity <= 0) {
        cart.splice(index, 1);
    }
    updateCartBadge();
    renderCart();
}

function removeItem(index) {
    cart.splice(index, 1);
    updateCartBadge();
    renderCart();
}

// DIRECT PHONEPE / GPAY UPI QR PAYMENT
function checkoutWithRazorpay() {
    if (cart.length === 0) return alert('Your cart is empty!');

    const name = document.getElementById('cust-name').value.trim();
    const phone = document.getElementById('cust-phone').value.trim();
    const address = document.getElementById('cust-address').value.trim();
    const city = document.getElementById('cust-city').value.trim();
    const pincode = document.getElementById('cust-pincode').value.trim();

    if (!name || !phone || !address || !city || !pincode) {
        return alert('Please fill in all shipping details before proceeding.');
    }

    const totalAmount = cart.reduce((a, b) => a + (b.price * b.quantity), 0);
    const upiLink = `upi://pay?pa=${MY_PERSONAL_UPI_ID}&pn=BRAND%20CLOTHES&am=${totalAmount}&cu=INR`;
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(upiLink)}`;

    // Create Modal for UPI QR
    const modalHtml = `
        <div id="upi-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); display:flex; justify-content:center; align-items:center; z-index:99999;">
            <div style="background:#fff; color:#111; padding:25px; border-radius:12px; text-align:center; max-width:360px; width:90%; position:relative;">
                <span onclick="document.getElementById('upi-modal').remove()" style="position:absolute; top:10px; right:15px; font-size:24px; cursor:pointer; font-weight:bold;">&times;</span>
                <h3 style="margin-bottom:5px;">Scan & Pay via PhonePe / GPay</h3>
                <p style="font-size:13px; color:#555; margin-bottom:15px;">Total Payable Amount: <strong>₹${totalAmount.toFixed(2)}</strong></p>
                
                <img src="${qrCodeUrl}" alt="UPI QR Code" style="width:200px; height:200px; border:1px solid #ddd; padding:5px; border-radius:8px;">
                
                <p style="font-size:12px; color:#777; margin:12px 0;">UPI ID: <strong>${MY_PERSONAL_UPI_ID}</strong></p>
                <a href="${upiLink}" style="display:block; background:#111; color:#fff; padding:10px; border-radius:6px; text-decoration:none; font-weight:bold; margin-bottom:10px;">Pay via Installed UPI App</a>
                <button onclick="confirmUPIDone('${name}', '${phone}', '${address}', '${city}', '${pincode}', ${totalAmount})" style="width:100%; background:#28a745; color:#fff; border:none; padding:10px; border-radius:6px; font-weight:bold; cursor:pointer;">I Have Completed Payment</button>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);
}

async function confirmUPIDone(name, phone, address, city, pincode, amount) {
    const orderPayload = {
        paymentId: "UPI-" + Date.now(),
        customer: { name, phone, address, city, pincode },
        items: cart,
        amount: amount
    };

    try {
        await fetch('/api/save-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(orderPayload)
        });
    } catch(e){}

    alert("Thank you! Your order details have been saved. Payment will be verified shorty.");
    cart = [];
    updateCartBadge();
    document.getElementById('upi-modal').remove();
    document.getElementById('cart-modal').style.display = 'none';
}

function accessDevPortal(event) {
    if (event) event.preventDefault();
    const pass = prompt("Enter Admin Passcode:");
    
    if (pass === "admin123") {
        sessionStorage.setItem('admin_unlocked', 'true');
        window.location.href = "/admin";
    } else if (pass !== null && pass.trim() !== "") {
        alert("Incorrect Passcode!");
    }
}