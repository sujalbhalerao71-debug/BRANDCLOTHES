/**
 * BRAND CLOTHES - Modern Storefront Client Engine
 */

let allProducts = [];
let cart = [];
let currentCategory = 'all';
const selectedSizes = {};
let userWishlistIds = new Set();

// HTML sanitization helper
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Client User Session Identifier (Guest / Logged-in Customer)
function getStoreUserId() {
    let uid = localStorage.getItem('brand_clothes_uid');
    if (!uid) {
        uid = 'usr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
        localStorage.setItem('brand_clothes_uid', uid);
    }
    return uid;
}

// Fetch and synchronize live Wishlist items from backend
async function fetchWishlistState() {
    try {
        const uid = getStoreUserId();
        const res = await fetch('/api/wishlist', {
            headers: { 'x-user-id': uid }
        });
        if (!res.ok) return;
        const result = await res.json();
        if (result.success && Array.isArray(result.data?.products)) {
            userWishlistIds = new Set(result.data.products.map(p => (p._id || p.id).toString()));
            updateWishlistBadge(result.data.count ?? userWishlistIds.size);
            updateWishlistButtonsUI();
        }
    } catch (err) {
        console.warn('Could not fetch wishlist state:', err);
    }
}

function updateWishlistBadge(count) {
    const total = typeof count === 'number' ? count : userWishlistIds.size;
    const badge = document.getElementById('wishlist-count');
    if (badge) {
        badge.innerText = total;
    }
    const drawerBadge = document.getElementById('drawer-wishlist-count');
    if (drawerBadge) {
        drawerBadge.innerText = total;
    }
}

function updateWishlistButtonsUI() {
    document.querySelectorAll('.wishlist-heart-btn').forEach(btn => {
        const pId = btn.getAttribute('data-product-id');
        if (pId) {
            const isWish = userWishlistIds.has(pId.toString());
            btn.classList.toggle('active', isWish);
            btn.setAttribute('title', isWish ? 'Remove from Wishlist' : 'Add to Wishlist');
            btn.setAttribute('aria-label', isWish ? 'Remove from Wishlist' : 'Add to Wishlist');
            const icon = btn.querySelector('i');
            if (icon) {
                icon.className = isWish ? 'fa-solid fa-heart active filled' : 'fa-regular fa-heart';
            }
        }
    });
}

// Toggle product in Wishlist (Add / Remove) with isolated smooth transition without re-rendering or layout shifts
function toggleWishlist(productId, btnElement, event) {
    if (event) {
        event.stopPropagation();
        event.preventDefault();
    }
    if (!productId) return;

    const prodIdStr = productId.toString();
    const wasWishlisted = userWishlistIds.has(prodIdStr);
    const isNowWishlisted = !wasWishlisted;

    // Resolve specific clicked button without affecting any other elements
    const btn = btnElement || (event?.target ? event.target.closest('.wishlist-heart-btn') : null) || document.querySelector(`.wishlist-heart-btn[data-product-id="${prodIdStr}"]`);
    const icon = btn ? btn.querySelector('i') : null;

    // 1. ISOLATED UI CHANGE: Toggle ONLY this specific heart icon and update state
    if (isNowWishlisted) {
        userWishlistIds.add(prodIdStr);
        if (btn) {
            btn.classList.add('active');
            btn.setAttribute('title', 'Remove from Wishlist');
            btn.setAttribute('aria-label', 'Remove from Wishlist');
            if (icon) icon.className = 'fa-solid fa-heart active filled';
        }
    } else {
        userWishlistIds.delete(prodIdStr);
        if (btn) {
            btn.classList.remove('active');
            btn.setAttribute('title', 'Add to Wishlist');
            btn.setAttribute('aria-label', 'Add to Wishlist');
            if (icon) icon.className = 'fa-regular fa-heart';
        }
    }

    // 2. DYNAMIC COUNTER UPDATE: Increment or decrement the navbar badge counter immediately
    updateWishlistBadge(userWishlistIds.size);

    // 3. BACKGROUND BACKEND SYNC: Asynchronous non-blocking API call without reloading or altering layout
    const uid = getStoreUserId();
    fetch('/api/wishlist/toggle', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-user-id': uid
        },
        body: JSON.stringify({ productId: prodIdStr })
    })
    .then(res => res.json())
    .then(result => {
        if (result && result.success) {
            if (Array.isArray(result.data?.products)) {
                userWishlistIds = new Set(result.data.products.map(p => (p._id || p.id).toString()));
            }
            if (typeof result.data?.count === 'number') {
                updateWishlistBadge(result.data.count);
            }
        }
    })
    .catch(err => {
        console.error('Wishlist background sync error:', err);
        // Rollback state for ONLY this specific button if network failed
        if (wasWishlisted) {
            userWishlistIds.add(prodIdStr);
            if (btn) {
                btn.classList.add('active');
                btn.setAttribute('title', 'Remove from Wishlist');
                if (icon) icon.className = 'fa-solid fa-heart active filled';
            }
        } else {
            userWishlistIds.delete(prodIdStr);
            if (btn) {
                btn.classList.remove('active');
                btn.setAttribute('title', 'Add to Wishlist');
                if (icon) icon.className = 'fa-regular fa-heart';
            }
        }
        updateWishlistBadge(userWishlistIds.size);
    });
}

// Toast Notification Engine
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let icon = 'fa-circle-info';
    if (type === 'success') icon = 'fa-circle-check';
    if (type === 'error') icon = 'fa-triangle-exclamation';
    if (type === 'warning') icon = 'fa-bell';

    toast.innerHTML = `<i class="fa-solid ${icon}"></i><span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 350);
    }, 4000);
}

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    // Load persisted cart and wishlist from storage & backend
    loadCartFromStorage();
    fetchWishlistState();
    fetchProducts();

    // Search bar inputs (Main page & sticky navbar quick search)
    const searchInput = document.getElementById('search-input');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            renderProducts(e.target.value);
            const navSearch = document.getElementById('nav-quick-search');
            if (navSearch && navSearch.value !== e.target.value) navSearch.value = e.target.value;
        });
    }

    const navQuickSearch = document.getElementById('nav-quick-search');
    if (navQuickSearch) {
        navQuickSearch.addEventListener('input', (e) => {
            renderProducts(e.target.value);
            if (searchInput && searchInput.value !== e.target.value) searchInput.value = e.target.value;
        });
        navQuickSearch.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const shop = document.getElementById('shop');
                if (shop) shop.scrollIntoView({ behavior: 'smooth' });
            }
        });
    }

    const drawerSearch = document.getElementById('drawer-search-input');
    if (drawerSearch) {
        drawerSearch.addEventListener('input', (e) => {
            renderProducts(e.target.value);
            if (searchInput) searchInput.value = e.target.value;
        });
    }

    // Escape key listener to dismiss modals & mobile drawer
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeMobileDrawer();
            closeTrackModal();
            closeAuthModal();
            closeSizeGuide();
            closeCustomerInvoiceModal();
            const upiModal = document.getElementById('upi-payment-modal');
            if (upiModal) upiModal.style.display = 'none';
        }
    });

    // Check active user authentication state to reflect in navbar
    const storedUserToken = localStorage.getItem('user_token') || localStorage.getItem('brand_clothes_user_token');
    if (storedUserToken) {
        const profileBtn = document.getElementById('profile-nav-btn');
        if (profileBtn && !profileBtn.querySelector('.active-user-dot')) {
            const dot = document.createElement('span');
            dot.className = 'active-user-dot';
            profileBtn.appendChild(dot);
        }
        const drawerAuthBtn = document.getElementById('drawer-auth-btn');
        if (drawerAuthBtn) {
            drawerAuthBtn.innerHTML = '<i class="fa-solid fa-circle-check" style="color:#10b981;"></i> My VIP Account';
            drawerAuthBtn.onclick = () => { closeMobileDrawer(); window.location.href = '/profile'; };
        }
    }

    // Category filter buttons
    const catContainer = document.getElementById('category-filters');
    if (catContainer) {
        catContainer.addEventListener('click', (e) => {
            if (e.target.classList.contains('filter-btn')) {
                document.querySelectorAll('#category-filters .filter-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                currentCategory = e.target.getAttribute('data-cat');
                renderProducts(searchInput ? searchInput.value : '');
            }
        });
    }

    // Shopping Bag Modal Controls
    const cartBtn = document.getElementById('cart-btn');
    const closeCart = document.getElementById('close-cart');
    const cartModal = document.getElementById('cart-modal');

    if (cartBtn) cartBtn.addEventListener('click', () => { cartModal.style.display = 'flex'; renderCart(); });
    if (closeCart) closeCart.addEventListener('click', () => { cartModal.style.display = 'none'; });

    // Size Guide Controls
    const sizeGuideModal = document.getElementById('size-guide-modal');
    const closeSizeGuide = document.getElementById('close-size-guide');
    if (closeSizeGuide) closeSizeGuide.addEventListener('click', () => { sizeGuideModal.style.display = 'none'; });

    // Track Order Controls
    const trackOrderModal = document.getElementById('track-order-modal');
    const closeTrackOrder = document.getElementById('close-track-order');
    if (closeTrackOrder) closeTrackOrder.addEventListener('click', () => { trackOrderModal.style.display = 'none'; });

    // UPI Payment Modal Controls
    const upiPaymentModal = document.getElementById('upi-payment-modal');
    const closeUpiModal = document.getElementById('close-upi-modal');
    if (closeUpiModal) closeUpiModal.addEventListener('click', () => { 
        closeUpiPaymentModal();
    });

    // Close Modals on Backdrop Click
    window.addEventListener('click', (e) => {
        if (e.target === cartModal) cartModal.style.display = 'none';
        if (e.target === sizeGuideModal) sizeGuideModal.style.display = 'none';
        if (e.target === trackOrderModal) trackOrderModal.style.display = 'none';
        if (e.target === upiPaymentModal) {
            closeUpiPaymentModal();
        }
    });

    initUtrInputListener();

    const productList = document.getElementById('product-list');
    if (productList) {
        productList.addEventListener('click', (e) => {
            const sizeBtn = e.target.closest('.size-btn');
            if (sizeBtn) {
                const pid = sizeBtn.getAttribute('data-product-id');
                const sz = sizeBtn.getAttribute('data-size');
                if (pid && sz) {
                    selectSize(pid, sz, sizeBtn);
                }
                return;
            }

            const cartBtn = e.target.closest('.btn-cart');
            if (cartBtn) {
                const pid = cartBtn.getAttribute('data-product-id');
                if (pid) {
                    addToCart(pid);
                }
                return;
            }
        });
    }

    // Dynamic Sticky Navbar Scroll Elevation
    window.addEventListener('scroll', () => {
        const navbar = document.querySelector('.navbar');
        if (navbar) {
            if (window.scrollY > 15) {
                navbar.classList.add('navbar-scrolled');
            } else {
                navbar.classList.remove('navbar-scrolled');
            }
        }
    }, { passive: true });
});

// Cart Persistence Engine
function loadCartFromStorage() {
    try {
        const saved = localStorage.getItem('brand_clothes_cart');
        if (saved) {
            cart = JSON.parse(saved);
        }
    } catch (e) {
        cart = [];
    }
    updateCartBadge();
}

function saveCartToStorage() {
    try {
        localStorage.setItem('brand_clothes_cart', JSON.stringify(cart));
    } catch (e) {}
    updateCartBadge();
}

function updateCartBadge() {
    const totalQty = cart.reduce((acc, item) => acc + (item.quantity || 1), 0);
    const badge = document.getElementById('cart-count');
    if (badge) badge.innerText = totalQty;
}

// Shimmer Skeleton Loader for Products
function renderProductSkeletons(targetContainer) {
    const container = targetContainer || document.getElementById('product-list');
    if (!container) return;
    container.innerHTML = Array(6).fill(0).map(() => `
        <div class="skeleton-card">
            <div class="skeleton-shimmer skeleton-img"></div>
            <div class="skeleton-info">
                <div class="skeleton-shimmer skeleton-line short"></div>
                <div class="skeleton-shimmer skeleton-line title"></div>
                <div class="skeleton-shimmer skeleton-line medium"></div>
                <div class="skeleton-shimmer skeleton-line btn"></div>
            </div>
        </div>
    `).join('');
}

// Fetch Catalog Products
async function fetchProducts() {
    try {
        renderProductSkeletons();
        const res = await fetch('/api/products');
        if (!res.ok) throw new Error('Failed to load catalog');
        allProducts = await res.json();
        renderProducts();
    } catch (err) {
        console.error('Error fetching products:', err);
        showToast('Unable to connect to product inventory.', 'error');
    }
}

// Render Products Grid
function renderProducts(searchQuery = '') {
    const container = document.getElementById('product-list');
    if (!container) return;

    let filtered = allProducts;

    if (currentCategory !== 'all') {
        filtered = filtered.filter(p => p.category && p.category.toLowerCase() === currentCategory.toLowerCase());
    }

    if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        filtered = filtered.filter(p => 
            (p.name && p.name.toLowerCase().includes(q)) || 
            (p.category && p.category.toLowerCase().includes(q)) ||
            (p.description && p.description.toLowerCase().includes(q))
        );
    }

    if (filtered.length === 0) {
        container.innerHTML = `
            <div style="grid-column: 1 / -1; text-align:center; padding: 40px; background:#fff; border-radius:12px; border:1px solid var(--border);">
                <i class="fa-solid fa-shirt" style="font-size:3rem; color:#cbd5e1; margin-bottom:12px;"></i>
                <h3 style="margin-bottom:6px;">No items match your criteria</h3>
                <p style="color:var(--text-muted);">Try searching for another keyword or selecting a different category.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = filtered.map(p => {
        const productId = p._id || p.id;
        const safeName = (p.name || 'Apparel Item').replace(/"/g, '&quot;');
        const defaultSize = selectedSizes[productId] || 'M';
        const isWishlisted = userWishlistIds.has(productId.toString());
        const isFew = (defaultSize === 'XL' || defaultSize === 'XXL');
        const stockStatusText = isFew ? 'Few Left' : 'In Stock';
        const stockStatusClass = isFew ? 'few-left' : 'in-stock';

        return `
            <div class="product-card">
                <div class="product-media">
                    ${p.stockBadge ? `<span class="stock-badge">${p.stockBadge}</span>` : ''}
                    <span class="category-badge">${p.category || 'streetwear'}</span>
                    <button type="button" 
                            class="wishlist-heart-btn ${isWishlisted ? 'active' : ''}" 
                            data-product-id="${productId}" 
                            onclick="toggleWishlist('${productId}', this, event)"
                            title="${isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}"
                            aria-label="Wishlist">
                        <i class="${isWishlisted ? 'fa-solid fa-heart active filled' : 'fa-regular fa-heart'}"></i>
                    </button>
                    ${p.video 
                        ? `<video src="${p.video}" autoplay loop muted playsinline poster="${p.image || ''}"></video>` 
                        : `<img src="${p.image || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=600&q=80'}" alt="${safeName}" loading="lazy">`}
                </div>
                <div class="product-info">
                    <h3>${p.name}</h3>
                    <div class="price-row">
                        <span class="price">₹${Number(p.price).toFixed(2)}</span>
                        <a href="javascript:void(0)" class="size-chart-link" onclick="openSizeGuide()">Size Chart</a>
                    </div>
                    
                    <div class="size-selector">
                        <div class="size-selector-header">
                            <span>Select Fit Size:</span>
                            <span class="stock-status-tag ${stockStatusClass}" id="stock-tag-${productId}">${stockStatusText}</span>
                        </div>
                        <div class="size-options">
                            ${['S', 'M', 'L', 'XL', 'XXL'].map(sz => `
                                <button type="button" 
                                        class="size-btn ${sz === defaultSize ? 'active' : ''}" 
                                        data-product-id="${productId}"
                                        data-size="${sz}"
                                        onclick="selectSize('${productId}', '${sz}', this)">
                                    ${sz}
                                </button>
                            `).join('')}
                        </div>
                    </div>

                    <button type="button" class="btn-cart" data-product-id="${productId}">
                        <i class="fa-solid fa-bag-shopping"></i> Add To Bag
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function selectSize(productId, size, btn) {
    selectedSizes[productId] = size;
    if (btn) {
        const parent = btn.parentElement;
        if (parent) {
            parent.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
        }
        btn.classList.add('active');

        const stockTag = document.getElementById(`stock-tag-${productId}`);
        if (stockTag) {
            const isFew = (size === 'XL' || size === 'XXL');
            stockTag.className = `stock-status-tag ${isFew ? 'few-left' : 'in-stock'}`;
            stockTag.innerText = isFew ? 'Few Left' : 'In Stock';
        }
    }
}

let isAddingToCart = false;

function addToCart(productId) {
    if (isAddingToCart) return;
    isAddingToCart = true;
    setTimeout(() => { isAddingToCart = false; }, 350);

    const product = allProducts.find(p => (p._id === productId || p.id === productId));
    if (!product) return;

    const size = selectedSizes[productId] || 'M';
    const itemKey = `${productId}-${size}`;

    const existingIndex = cart.findIndex(i => i.key === itemKey);
    if (existingIndex > -1) {
        cart[existingIndex].quantity += 1;
    } else {
        cart.push({
            key: itemKey,
            id: productId,
            name: product.name,
            price: Number(product.price),
            size: size,
            quantity: 1,
            image: product.image || ''
        });
    }

    saveCartToStorage();
    showToast(`Added ${product.name} (${size}) to your bag!`, 'success');
}

// Payment Method Selection State (AG Elements Standard: razorpay vs cod)
let selectedCheckoutPaymentMethod = 'razorpay';

function updateCheckoutButtonLabel(totalAmount) {
    const payBtn = document.getElementById('btn-pay-now');
    if (!payBtn) return;
    const amount = typeof totalAmount === 'number' 
        ? totalAmount 
        : (cart.reduce((sum, i) => sum + (Number(i.price) * Number(i.quantity)), 0));
    
    if (selectedCheckoutPaymentMethod === 'cod') {
        payBtn.innerHTML = '<i class="fa-solid fa-truck-fast"></i> Place Order (Cash on Delivery)';
    } else {
        payBtn.innerHTML = `<i class="fa-solid fa-lock"></i> Proceed to Pay ₹${amount.toFixed(2)} Online`;
    }
}

function selectCheckoutMethod(method) {
    selectedCheckoutPaymentMethod = method === 'cod' ? 'cod' : 'razorpay';
    const cardRzp = document.getElementById('method-card-razorpay');
    const cardCod = document.getElementById('method-card-cod');
    const radioRzp = document.getElementById('pay-mode-razorpay');
    const radioCod = document.getElementById('pay-mode-cod');

    if (selectedCheckoutPaymentMethod === 'cod') {
        if (cardCod) cardCod.classList.add('active');
        if (cardRzp) cardRzp.classList.remove('active');
        if (radioCod) radioCod.checked = true;
        if (radioRzp) radioRzp.checked = false;
    } else {
        if (cardRzp) cardRzp.classList.add('active');
        if (cardCod) cardCod.classList.remove('active');
        if (radioRzp) radioRzp.checked = true;
        if (radioCod) radioCod.checked = false;
    }

    updateCheckoutButtonLabel();
}

function renderCart() {
    const container = document.getElementById('cart-items');
    if (!container) return;

    if (cart.length === 0) {
        container.innerHTML = `
            <div style="text-align:center; padding: 40px 10px; color:var(--text-muted);">
                <i class="fa-solid fa-bag-shopping" style="font-size:2.5rem; margin-bottom:12px; color:#cbd5e1;"></i>
                <p>Your shopping bag is currently empty.</p>
            </div>
        `;
        const totalEl = document.getElementById('cart-total');
        if (totalEl) totalEl.innerText = '0.00';
        updateCheckoutButtonLabel(0);
        return;
    }

    let total = 0;
    container.innerHTML = cart.map((item, index) => {
        const itemTotal = Number(item.price) * Number(item.quantity);
        total += itemTotal;

        const prodRef = allProducts.find(p => (p._id === item.id || p.id === item.id));
        const imgUrl = item.image || prodRef?.image || '';
        const imgTag = imgUrl
            ? `<img src="${imgUrl}" alt="${item.name}" class="cart-item-thumb">`
            : `<div class="cart-item-thumb-placeholder"><i class="fa-solid fa-shirt"></i></div>`;

        return `
            <div class="cart-item">
                ${imgTag}
                <div class="cart-item-details">
                    <h4 title="${item.name}">${item.name}</h4>
                    <span class="cart-item-meta">Size: <strong>${item.size}</strong> • ₹${Number(item.price).toFixed(2)}</span>
                    <div class="qty-controls">
                        <button type="button" onclick="changeQty(${index}, -1)" title="Decrease">-</button>
                        <span>${item.quantity}</span>
                        <button type="button" onclick="changeQty(${index}, 1)" title="Increase">+</button>
                    </div>
                </div>
                <div class="cart-item-price">
                    <span class="cart-item-price-val">₹${itemTotal.toFixed(2)}</span>
                    <button type="button" class="remove-btn" onclick="removeItem(${index})" title="Remove item">
                        <i class="fa-regular fa-trash-can"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    const totalEl = document.getElementById('cart-total');
    if (totalEl) totalEl.innerText = total.toFixed(2);
    updateCheckoutButtonLabel(total);
}

function changeQty(index, delta) {
    if (!cart[index]) return;
    cart[index].quantity += delta;
    if (cart[index].quantity <= 0) {
        cart.splice(index, 1);
    }
    saveCartToStorage();
    renderCart();
}

function removeItem(index) {
    if (!cart[index]) return;
    const removedName = cart[index].name;
    cart.splice(index, 1);
    saveCartToStorage();
    renderCart();
    showToast(`Removed ${removedName} from bag`, 'info');
}

// Modals Trigger Handlers
function openSizeGuide() {
    const modal = document.getElementById('size-guide-modal');
    if (modal) modal.style.display = 'flex';
}

function openTrackModal(prefillId = '') {
    const modal = document.getElementById('track-order-modal');
    if (modal) {
        modal.style.display = 'flex';
        const input = document.getElementById('track-order-input');
        const resultContainer = document.getElementById('tracking-result');
        if (prefillId) {
            if (input) {
                input.value = prefillId;
                handleTrackOrder();
            }
        } else {
            if (resultContainer) {
                resultContainer.style.display = 'none';
                resultContainer.innerHTML = '';
            }
            if (input) {
                input.value = '';
                setTimeout(() => input.focus(), 60);
            }
        }
    }
}

function closeTrackModal() {
    const modal = document.getElementById('track-order-modal');
    if (modal) modal.style.display = 'none';
}

// ================= Seamless 7-Day Returns Engine =================
function openReturnsModal(prefillOrderId = '') {
    const modal = document.getElementById('returns-modal');
    if (!modal) return;

    modal.style.display = 'flex';

    // Reset views
    const policyView = document.getElementById('returns-policy-view');
    const formView = document.getElementById('returns-form-view');
    const successView = document.getElementById('returns-success-view');
    const feedback = document.getElementById('return-feedback-alert');
    const form = document.getElementById('return-request-form');

    if (feedback) {
        feedback.style.display = 'none';
        feedback.innerHTML = '';
        feedback.className = 'return-alert';
    }

    if (form) form.reset();

    if (prefillOrderId) {
        if (policyView) policyView.style.display = 'none';
        if (formView) formView.style.display = 'block';
        if (successView) successView.style.display = 'none';
        const orderInput = document.getElementById('return-order-id');
        if (orderInput) {
            orderInput.value = prefillOrderId;
        }
        const phoneInput = document.getElementById('return-phone');
        if (phoneInput) setTimeout(() => phoneInput.focus(), 60);
    } else {
        if (policyView) policyView.style.display = 'block';
        if (formView) formView.style.display = 'none';
        if (successView) successView.style.display = 'none';
        const closeBtn = document.getElementById('close-returns-modal');
        if (closeBtn) setTimeout(() => closeBtn.focus(), 60);
    }
}

function closeReturnsModal() {
    const modal = document.getElementById('returns-modal');
    if (modal) modal.style.display = 'none';
}

function showReturnForm() {
    const policyView = document.getElementById('returns-policy-view');
    const formView = document.getElementById('returns-form-view');
    const successView = document.getElementById('returns-success-view');
    const feedback = document.getElementById('return-feedback-alert');

    if (feedback) feedback.style.display = 'none';
    if (policyView) policyView.style.display = 'none';
    if (formView) formView.style.display = 'block';
    if (successView) successView.style.display = 'none';

    const orderInput = document.getElementById('return-order-id');
    if (orderInput && !orderInput.value) {
        setTimeout(() => orderInput.focus(), 60);
    }
}

function hideReturnForm() {
    const policyView = document.getElementById('returns-policy-view');
    const formView = document.getElementById('returns-form-view');
    const successView = document.getElementById('returns-success-view');

    if (policyView) policyView.style.display = 'block';
    if (formView) formView.style.display = 'none';
    if (successView) successView.style.display = 'none';
}

async function handleReturnRequestSubmit() {
    const orderInput = document.getElementById('return-order-id');
    const phoneInput = document.getElementById('return-phone');
    const reasonInput = document.getElementById('return-reason');
    const commentsInput = document.getElementById('return-comments');
    const feedback = document.getElementById('return-feedback-alert');
    const submitBtn = document.getElementById('btn-submit-return-final');

    const orderId = orderInput?.value.trim() || '';
    const phone = phoneInput?.value.trim() || '';
    const reason = reasonInput?.value || '';
    const comments = commentsInput?.value.trim() || '';

    if (!orderId || !phone || !reason) {
        showToast('Please provide Order ID, phone number, and return reason.', 'warning');
        return;
    }

    if (feedback) {
        feedback.style.display = 'none';
        feedback.innerHTML = '';
    }

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Submitting Request...';
    }

    try {
        const res = await fetch('/api/orders/return-request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId, phone, reason, comments })
        });
        const result = await res.json();

        if (res.ok && result.success) {
            // Show Success View
            const formView = document.getElementById('returns-form-view');
            const successView = document.getElementById('returns-success-view');
            const retIdEl = document.getElementById('return-success-ret-id');
            const ordIdEl = document.getElementById('return-success-ord-id');
            const descEl = document.getElementById('return-success-desc');

            if (formView) formView.style.display = 'none';
            if (successView) successView.style.display = 'block';

            if (retIdEl) retIdEl.innerText = result.data?.returnId || 'RET-' + Date.now();
            if (ordIdEl) ordIdEl.innerText = result.data?.orderId || orderId;
            if (descEl) descEl.innerText = result.message || 'Your return request has been submitted and is currently pending developer approval.';
            const statusEl = document.getElementById('return-success-status');
            if (statusEl) {
                statusEl.innerText = result.data?.status || 'PENDING (Under Review)';
                statusEl.className = 'status-pill status-pending';
                statusEl.style.background = '#fef3c7';
                statusEl.style.color = '#d97706';
                statusEl.style.border = '1px solid #f59e0b';
            }

            showToast('Return request submitted successfully! Awaiting developer approval.', 'success');
        } else {
            const errMessage = result.message || 'Unable to submit return request. Please verify details.';
            if (feedback) {
                feedback.className = 'return-alert return-alert-error';
                feedback.style.display = 'flex';
                feedback.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i><span>${escapeHtml(errMessage)}</span>`;
            }
            showToast(errMessage, 'error');
        }
    } catch (err) {
        console.error('Failed to submit return request:', err);
        const netErr = err.message || 'Error submitting your return request. Please verify details and try again.';
        if (feedback) {
            feedback.className = 'return-alert return-alert-error';
            feedback.style.display = 'flex';
            feedback.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i><span>${escapeHtml(netErr)}</span>`;
        }
        showToast(netErr, 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Return Request';
        }
    }
}

// Order Tracking Engine
async function handleTrackOrder() {
    const input = document.getElementById('track-order-input');
    const resultContainer = document.getElementById('tracking-result');
    if (!input || !resultContainer) return;

    const orderId = input.value.trim();
    if (!orderId) {
        showToast('Please enter your Order ID (e.g. ORD-1789...)', 'warning');
        return;
    }

    resultContainer.style.display = 'block';
    resultContainer.innerHTML = `
        <div style="padding: 16px 0; display: flex; flex-direction: column; gap: 12px;">
            <div class="skeleton-shimmer skeleton-line title" style="width: 55%;"></div>
            <div class="skeleton-shimmer skeleton-line medium" style="width: 38%;"></div>
            <div class="skeleton-shimmer skeleton-line btn" style="height: 60px; margin: 8px 0; border-radius: 8px;"></div>
            <div class="skeleton-shimmer skeleton-line" style="width: 80%;"></div>
        </div>
    `;

    try {
        const res = await fetch(`/api/orders/track/${encodeURIComponent(orderId)}`);
        const json = await res.json();

        if (!res.ok || !json.success) {
            resultContainer.innerHTML = `
                <div style="padding:15px; background:#fee2e2; color:#b91c1c; border-radius:6px; font-size:0.9rem;">
                    <i class="fa-solid fa-circle-exclamation"></i> ${json.message || 'Order ID not found in database.'}
                </div>
            `;
            return;
        }

        const o = json.data;
        currentTrackedOrder = o;
        const currentStatus = (o.orderStatus || 'Pending').toLowerCase();

        // Steps progression
        const steps = ['Pending', 'Packed', 'Shipped', 'Delivered'];
        const currentIdx = steps.findIndex(s => s.toLowerCase() === currentStatus);

        const itemsHtml = (o.items && o.items.length > 0) ? `
            <div style="margin-top:12px; border-top:1px solid var(--border); padding-top:10px;">
                <span style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Ordered Items:</span>
                <div style="margin-top:6px; display:flex; flex-direction:column; gap:6px;">
                    ${o.items.map(i => `
                        <div style="display:flex; justify-content:space-between; font-size:0.84rem; background:#fff; padding:6px 10px; border-radius:4px; border:1px solid #e2e8f0;">
                            <span>${i.name} <strong>(Size: ${i.size || 'M'})</strong> &times; ${i.quantity || 1}</span>
                            <strong>₹${(Number(i.price || 0) * Number(i.quantity || 1))}</strong>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : '';

        resultContainer.innerHTML = `
            <div style="border-top: 1px solid var(--border); padding-top: 16px; margin-top: 10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                    <div>
                        <strong style="font-size:1.05rem;">${o.orderId}</strong>
                        <p style="font-size:0.8rem; color:var(--text-muted);">Placed: ${new Date(o.createdAt).toLocaleDateString()}</p>
                    </div>
                    <span class="status-pill status-${currentStatus}">${o.orderStatus}</span>
                </div>

                <!-- Timeline -->
                <div class="timeline">
                    ${steps.map((step, idx) => {
                        let stateClass = '';
                        if (idx < currentIdx) stateClass = 'completed';
                        else if (idx === currentIdx) stateClass = 'active';

                        let icon = 'fa-clock';
                        if (step === 'Packed') icon = 'fa-box';
                        if (step === 'Shipped') icon = 'fa-truck-fast';
                        if (step === 'Delivered') icon = 'fa-house-circle-check';

                        return `
                            <div class="timeline-step ${stateClass}">
                                <div class="step-icon"><i class="fa-solid ${icon}"></i></div>
                                <span class="step-label">${step}</span>
                            </div>
                        `;
                    }).join('')}
                </div>

                <div style="background:#f8fafc; padding:14px; border-radius:8px; border:1px solid var(--border); font-size:0.88rem; margin-top:16px;">
                    <p><strong>Customer:</strong> ${o.customerName || o.customer?.name || 'Valued Customer'}</p>
                    <p><strong>Total Amount:</strong> ₹${o.amount}</p>
                    <p style="display: flex; align-items: center; gap: 8px; margin-top: 6px;">
                        <strong>Payment Status:</strong> 
                        ${(['completed', 'verified', 'paid'].includes((o.paymentStatus || '').toLowerCase()) || (o.status || '').toLowerCase() === 'verified') ? `
                            <span class="status-pill status-delivered" style="font-size: 0.78rem; font-weight: 700; padding: 2px 10px;">
                                <i class="fa-solid fa-circle-check"></i> Verified • Payment Completed
                            </span>
                        ` : (o.paymentStatus || '').toLowerCase() === 'failed' ? `
                            <span class="status-pill status-cancelled" style="font-size: 0.78rem; font-weight: 700; padding: 2px 10px;">
                                <i class="fa-solid fa-circle-xmark"></i> Unpaid / Failed
                            </span>
                        ` : `
                            <span class="status-pill status-pending" style="font-size: 0.78rem; font-weight: 700; padding: 2px 10px;">
                                <i class="fa-solid fa-clock"></i> Pending
                            </span>
                        `}
                    </p>
                    ${itemsHtml}
                </div>

                <!-- 1-Click Invoice / Receipt Download -->
                <button type="button" onclick="openCustomerInvoiceModal()" class="btn-primary" style="margin-top: 14px; width: 100%; justify-content: center; padding: 11px; font-size: 0.9rem; gap: 8px; box-shadow: var(--shadow-sm);">
                    <i class="fa-solid fa-file-invoice"></i> Download / Print Tax Invoice
                </button>
            </div>
        `;
    } catch (err) {
        resultContainer.innerHTML = `<p style="color:#ef4444; padding:10px;">Network error. Please try again.</p>`;
    }
}

// Secure AG Elements-Standard Checkout Engine (Razorpay Online + Cash on Delivery)
async function initiateCheckout() {
    if (cart.length === 0) {
        showToast('Your shopping bag is empty!', 'warning');
        return;
    }

    const name = document.getElementById('cust-name')?.value.trim();
    const phone = document.getElementById('cust-phone')?.value.trim();
    const address = document.getElementById('cust-address')?.value.trim();
    const city = document.getElementById('cust-city')?.value.trim();
    const pincode = document.getElementById('cust-pincode')?.value.trim();

    if (!name || !phone || !address || !city || !pincode) {
        showToast('Please fill all delivery details before checkout.', 'warning');
        return;
    }

    if (!/^\d{10}$/.test(phone.replace(/\D/g, ''))) {
        showToast('Please enter a valid 10-digit phone number.', 'warning');
        return;
    }

    const isCod = selectedCheckoutPaymentMethod === 'cod';

    if (!isCod) {
        try {
            const cfgRes = await fetch('/api/payment/config');
            const cfg = await cfgRes.json();
            if (!cfg.data?.isRazorpayConfigured) {
                showToast('Online Gateway Setup: Please enter your RAZORPAY_KEY_ID in .env. Switched to Cash on Delivery (COD) so you can place your order now!', 'warning');
                selectCheckoutMethod('cod');
                const payBtn = document.getElementById('btn-pay-now');
                if (payBtn) {
                    payBtn.disabled = false;
                    updateCheckoutButtonLabel();
                }
                return;
            }
        } catch (e) {}
    }

    const payBtn = document.getElementById('btn-pay-now');
    if (payBtn) {
        payBtn.disabled = true;
        payBtn.innerHTML = isCod 
            ? '<i class="fa-solid fa-spinner fa-spin"></i> Placing Order...' 
            : '<i class="fa-solid fa-spinner fa-spin"></i> Connecting to Secure Gateway...';
    }

    try {
        const orderPayload = {
            customer: { name, phone, address, city, pincode },
            items: cart,
            paymentMethod: isCod ? 'cod' : 'razorpay'
        };

        const orderResponse = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(orderPayload)
        });

        const orderData = await orderResponse.json();

        if (!orderResponse.ok || !orderData.success) {
            throw new Error(orderData.message || 'Failed to initialize order.');
        }

        const placedOrderId = orderData.orderId;
        const totalAmount = Number(orderData.amount);

        pendingCheckoutData = {
            orderId: placedOrderId,
            customer: orderPayload.customer,
            amount: totalAmount,
            paymentMethod: isCod ? 'Cash on Delivery (COD)' : 'Razorpay (Online Payment)'
        };

        // 1. CASH ON DELIVERY: Instant confirmation, no gateway popup needed
        if (isCod) {
            cart = [];
            saveCartToStorage();
            if (typeof renderCart === 'function') renderCart();

            const cartModal = document.getElementById('cart-modal');
            if (cartModal) cartModal.style.display = 'none';

            showPaymentCompletedInModal(placedOrderId, totalAmount, orderData.order?.paymentId || `COD-${Date.now()}`, true);
            showToast(`Order #${placedOrderId} placed successfully! Pay ₹${totalAmount.toFixed(2)} on delivery.`, 'success');
            return;
        }

        // 2. ONLINE PAYMENT: Open the luxury UPI QR & Gateway Modal
        const cartModal = document.getElementById('cart-modal');
        if (cartModal) cartModal.style.display = 'none';

        // Open UPI QR Payment Modal with Dynamic QR & Gateway
        await openUpiPaymentModal(placedOrderId, totalAmount, orderPayload.customer);

    } catch (err) {
        console.error('Checkout error:', err);
        showToast(err.message || 'Payment processing error.', 'error');
    } finally {
        if (payBtn) {
            payBtn.disabled = false;
            updateCheckoutButtonLabel();
        }
    }
}

// Global checkout and automated verification state holder
let pendingCheckoutData = null;
let paymentPollingInterval = null;
let paymentEventSource = null;
let isOrderPaymentVerified = false;
let utrDebounceTimer = null;
const completedOrdersNotified = new Set();

// Real-Time Payment Complete Visual Notification (Matches "Add to Bag" transition & toast micro-animation)
function showPaymentSuccessNotification(orderId) {
    if (!orderId) return;
    const cleanId = String(orderId).trim();
    if (completedOrdersNotified.has(cleanId)) return;
    completedOrdersNotified.add(cleanId);

    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast toast-payment-success';
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'assertive');
    toast.id = `toast-payment-${cleanId}`;

    toast.innerHTML = `
        <div class="payment-success-icon-wrap" aria-hidden="true">
            <i class="fa-solid fa-circle-check"></i>
        </div>
        <div class="payment-success-content">
            <h4 class="payment-success-title">Payment Completed Successfully!</h4>
            <p class="payment-success-sub">Your order #${cleanId} is confirmed. Invoice sent to your phone.</p>
            <span class="payment-success-badge"><i class="fa-solid fa-bolt"></i> Instant Confirmation</span>
        </div>
    `;

    container.appendChild(toast);

    // Auto-dismiss after 6.5s with smooth fade-out matching existing toasts
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(50px)';
        toast.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
        setTimeout(() => toast.remove(), 400);
    }, 6500);
}

// Open UPI QR Payment Modal with Dynamic QR & Razorpay Gateway Option
async function openUpiPaymentModal(orderId, amount, customer) {
    const cartModal = document.getElementById('cart-modal');
    if (cartModal) cartModal.style.display = 'none';

    const upiModal = document.getElementById('upi-payment-modal');
    if (!upiModal) return;

    const viewActive = document.getElementById('upi-view-active');
    const viewSuccess = document.getElementById('upi-view-success');
    if (viewActive) viewActive.style.display = 'block';
    if (viewSuccess) viewSuccess.style.display = 'none';

    const amountEl = document.getElementById('upi-modal-amount');
    if (amountEl) {
        amountEl.innerText = `₹${Number(amount || 0).toFixed(2)}`;
    }

    // Reset status indicator and lock confirmation button until verified
    disableConfirmPaymentButton('Awaiting payment completion...');
    const reminderBox = document.getElementById('unpaid-payment-reminder');
    if (reminderBox) reminderBox.style.display = 'none';

    const utrInput = document.getElementById('upi-utr-input');
    if (utrInput) {
        utrInput.value = '';
        utrInput.style.borderColor = '#cbd5e1';
    }

    // Show the modal
    upiModal.style.display = 'flex';

    // Fetch and render dynamic QR code for this specific order
    try {
        const qrRes = await fetch('/api/payment/generate-qr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                orderId: orderId,
                amount: amount,
                customer: customer,
                phone: customer?.phone || ''
            })
        });
        const qrJson = await qrRes.json();
        if (qrJson.success && qrJson.data) {
            const qrImg = document.getElementById('upi-qr-image');
            if (qrImg && qrJson.data.qrCodeUrl) qrImg.src = qrJson.data.qrCodeUrl;

            const intentLink = document.getElementById('upi-intent-link');
            if (intentLink && qrJson.data.upiLink) intentLink.href = qrJson.data.upiLink;

            const upiIdDisplay = document.getElementById('upi-id-display');
            if (upiIdDisplay && qrJson.data.upiId) upiIdDisplay.innerText = qrJson.data.upiId;
        }
    } catch (qrErr) {
        console.warn('QR code generation error:', qrErr);
    }

    // Start live background listeners for automated payment confirmation
    startPaymentStatusPolling(orderId);
    startPaymentSseListener(orderId);
}

// Show In-Modal Celebration Screen upon Payment / COD Verification
function showPaymentCompletedInModal(orderId, amount, paymentId, isCod = false) {
    const viewActive = document.getElementById('upi-view-active');
    const viewSuccess = document.getElementById('upi-view-success');
    if (!viewSuccess) return;

    const upiModal = document.getElementById('upi-payment-modal');
    if (upiModal) upiModal.style.display = 'flex';

    if (viewActive) viewActive.style.display = 'none';
    viewSuccess.style.display = 'block';

    const amountEl = document.getElementById('upi-success-amount');
    if (amountEl) {
        const num = Number(amount || pendingCheckoutData?.amount || 0);
        amountEl.innerText = `₹${num.toFixed(2)}`;
    }

    const orderIdEl = document.getElementById('upi-success-order-id');
    if (orderIdEl) orderIdEl.innerText = orderId || pendingCheckoutData?.orderId || '';

    const txnIdEl = document.getElementById('upi-success-txn-id');
    if (txnIdEl) txnIdEl.innerText = paymentId || pendingCheckoutData?.paymentId || (isCod ? `COD-${Date.now()}` : `PAY-${Date.now()}`);

    const badgePill = viewSuccess.querySelector('.success-badge-pill');
    const titleEl = viewSuccess.querySelector('.success-modal-title');
    const subtitleEl = viewSuccess.querySelector('.success-modal-subtitle');
    const statusRow = viewSuccess.querySelector('.status-pill-paid') || viewSuccess.querySelector('.status-pill-cod');
    const sumLabel = viewSuccess.querySelector('.sum-label');
    const dispatchTitle = viewSuccess.querySelector('.dispatch-alert-text strong');
    const dispatchP = viewSuccess.querySelector('.dispatch-alert-text p');

    if (isCod) {
        if (badgePill) {
            badgePill.style.background = '#fef3c7';
            badgePill.style.color = '#92400e';
            badgePill.style.borderColor = '#fde68a';
            badgePill.innerHTML = '<i class="fa-solid fa-truck-fast"></i> ORDER CONFIRMED • CASH ON DELIVERY';
        }
        if (titleEl) titleEl.innerText = 'Order Placed Successfully!';
        if (subtitleEl) subtitleEl.innerText = 'Your order has been confirmed. Please pay cash upon arrival of your delivery.';
        if (sumLabel) sumLabel.innerText = 'Amount to Pay on Delivery:';
        if (statusRow) {
            statusRow.className = 'status-pill-cod';
            statusRow.style.background = '#fef3c7';
            statusRow.style.color = '#92400e';
            statusRow.style.padding = '4px 10px';
            statusRow.style.borderRadius = '100px';
            statusRow.style.fontSize = '0.78rem';
            statusRow.style.fontWeight = '700';
            statusRow.innerHTML = '<i class="fa-solid fa-clock"></i> Pending (Cash to be collected upon delivery)';
        }
        if (dispatchTitle) dispatchTitle.innerText = 'Order Confirmation Dispatched';
        if (dispatchP) dispatchP.innerText = 'An official Order Confirmation & Receipt PDF has been dispatched to your phone via WhatsApp / SMS.';
    } else {
        if (badgePill) {
            badgePill.style.background = '';
            badgePill.style.color = '';
            badgePill.style.borderColor = '';
            badgePill.innerHTML = '<i class="fa-solid fa-circle-check"></i> PAYMENT CONFIRMED &amp; VERIFIED';
        }
        if (titleEl) titleEl.innerText = 'Payment Completed Successfully!';
        if (subtitleEl) subtitleEl.innerText = 'Your payment was verified via gateway and your order is in production.';
        if (sumLabel) sumLabel.innerText = 'Amount Paid:';
        if (statusRow) {
            statusRow.className = 'status-pill-paid';
            statusRow.style.background = '';
            statusRow.style.color = '';
            statusRow.style.padding = '';
            statusRow.style.borderRadius = '';
            statusRow.style.fontSize = '';
            statusRow.style.fontWeight = '';
            statusRow.innerHTML = '<i class="fa-solid fa-circle-check"></i> Completed • Verified Online';
        }
        if (dispatchTitle) dispatchTitle.innerText = 'Official Tax Invoice Dispatched';
        if (dispatchP) dispatchP.innerText = 'A certified 1-page Tax Invoice PDF has been sent to your registered phone number via WhatsApp / SMS.';
    }
}

// Close UPI Modal and Reset Sub-views
function closeUpiPaymentModal() {
    const upiModal = document.getElementById('upi-payment-modal');
    if (upiModal) upiModal.style.display = 'none';
    stopPaymentStatusPolling();
    stopPaymentSseListener();

    const viewActive = document.getElementById('upi-view-active');
    const viewSuccess = document.getElementById('upi-view-success');
    if (viewActive) viewActive.style.display = 'block';
    if (viewSuccess) viewSuccess.style.display = 'none';
}

// Close UPI Modal and Seamlessly Open Track Shipment
function closeUpiModalAndTrack() {
    const orderId = currentTrackedOrder?.orderId || pendingCheckoutData?.orderId;
    closeUpiPaymentModal();
    if (orderId) {
        setTimeout(() => {
            if (typeof openTrackModal === 'function') openTrackModal(orderId);
        }, 150);
    }
}

// Start Server-Sent Events (SSE) stream for real-time payment completion
function startPaymentSseListener(orderId) {
    stopPaymentSseListener();
    if (!orderId || typeof EventSource === 'undefined') return;

    try {
        paymentEventSource = new EventSource(`/api/payment/events/${encodeURIComponent(orderId)}`);

        paymentEventSource.onmessage = (e) => {
            try {
                const data = JSON.parse(e.data);
                if (data.type === 'payment_completed' && (data.verified || data.paymentStatus === 'Completed')) {
                    stopPaymentSseListener();
                    stopPaymentStatusPolling();
                    enableConfirmPaymentButton();
                    const utrInput = document.getElementById('upi-utr-input');
                    if (utrInput && data.paymentId) {
                        const clean = data.paymentId.replace(/^UTR-/, '');
                        if (/^\d{12}$/.test(clean)) utrInput.value = clean;
                    }
                    if (pendingCheckoutData) {
                        pendingCheckoutData.paymentStatus = 'Completed';
                        pendingCheckoutData.status = 'Verified';
                        if (data.paymentId) pendingCheckoutData.paymentId = data.paymentId;
                    }
                    showPaymentCompletedInModal(orderId, pendingCheckoutData?.amount, data.paymentId || pendingCheckoutData?.paymentId);
                    showPaymentSuccessNotification(orderId);
                }
            } catch (err) {
                // Ignore keepalive or parse errors
            }
        };

        paymentEventSource.onerror = () => {
            // Failover cleanly to polling
            stopPaymentSseListener();
        };
    } catch (err) {
        // Fallback to polling
    }
}

// Stop Server-Sent Events (SSE) stream
function stopPaymentSseListener() {
    if (paymentEventSource) {
        paymentEventSource.close();
        paymentEventSource = null;
    }
}

// Stop automated payment status polling
function stopPaymentStatusPolling() {
    if (paymentPollingInterval) {
        clearInterval(paymentPollingInterval);
        paymentPollingInterval = null;
    }
}

// Update live payment status indicator displayed directly above the confirm button
function updatePaymentStatusIndicator(type, message) {
    const indicator = document.getElementById('payment-status-indicator');
    if (!indicator) return;

    if (type === 'checking') {
        indicator.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin" style="color: #0284c7;"></i> <span style="color: #0284c7; font-weight: 500;">${message || 'Checking payment status...'}</span>`;
    } else if (type === 'verifying-utr') {
        indicator.innerHTML = `<i class="fa-solid fa-spinner fa-spin" style="color: #d97706;"></i> <span style="color: #d97706; font-weight: 500;">${message || 'Verifying payment with bank...'}</span>`;
    } else if (type === 'verified') {
        indicator.innerHTML = `<i class="fa-solid fa-circle-check" style="color: #16a34a;"></i> <strong style="color: #16a34a;">${message || 'Payment Confirmed & Verified!'}</strong>`;
    } else if (type === 'invalid') {
        indicator.innerHTML = `<i class="fa-solid fa-circle-exclamation" style="color: #dc2626;"></i> <span style="color: #dc2626; font-weight: 500;">${message || 'Invalid UTR format'}</span>`;
    } else {
        indicator.innerHTML = `<i class="fa-solid fa-shield-halved" style="color: var(--text-muted);"></i> <span style="color: var(--text-muted);">${message || 'Awaiting payment completion...'}</span>`;
    }
}

// Enable the Payment Confirmation Button upon verified payment (Task 1)
function enableConfirmPaymentButton() {
    isOrderPaymentVerified = true;
    const confirmBtn = document.getElementById('btn-confirm-upi');
    if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.style.cursor = 'pointer';
        confirmBtn.style.opacity = '1';
        confirmBtn.style.background = '';
        confirmBtn.style.pointerEvents = 'auto';
        confirmBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Payment Confirmed &amp; Verified';
    }
    const reminderBox = document.getElementById('unpaid-payment-reminder');
    if (reminderBox) reminderBox.style.display = 'none';
    updatePaymentStatusIndicator('verified', 'Payment Confirmed & Verified!');
}

// Set status of the Payment Confirmation Button (Disabled & Locked until payment verified)
function disableConfirmPaymentButton(message = 'Awaiting payment completion...') {
    isOrderPaymentVerified = false;
    const confirmBtn = document.getElementById('btn-confirm-upi');
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.style.cursor = 'not-allowed';
        confirmBtn.style.opacity = '0.6';
        confirmBtn.style.pointerEvents = 'none';
        confirmBtn.innerHTML = '<i class="fa-solid fa-lock"></i> Complete Payment to Place Order';
    }
    updatePaymentStatusIndicator('idle', message);
}

// Display Unpaid Order Notification & Payment Reminder (Task 3)
function showUnpaidPaymentPrompt(orderId, message = 'Your payment was not completed. Please complete payment to place your order.') {
    const reminderBox = document.getElementById('unpaid-payment-reminder');
    const reminderText = document.getElementById('unpaid-reminder-text');
    if (reminderBox) {
        if (reminderText) reminderText.innerText = message;
        reminderBox.style.display = 'block';
    }
    updatePaymentStatusIndicator('invalid', message);
    showToast(message, 'warning');
}

// Reset and retry payment check (Task 5)
function retryPayment() {
    const reminderBox = document.getElementById('unpaid-payment-reminder');
    if (reminderBox) reminderBox.style.display = 'none';

    updatePaymentStatusIndicator('checking', 'Checking live payment status...');

    if (pendingCheckoutData?.orderId) {
        startPaymentStatusPolling(pendingCheckoutData.orderId);
        startPaymentSseListener(pendingCheckoutData.orderId);
    }
    showToast('Checking payment status. You can also pay online via Razorpay.', 'info');
}

// Direct Gateway Payment Action Handler
function payViaGateway() {
    if (!pendingCheckoutData || !pendingCheckoutData.orderId) {
        showToast('No active order found. Please reopen your shopping bag.', 'error');
        return;
    }
    openRazorpayCheckout(
        pendingCheckoutData.orderId,
        pendingCheckoutData.amount,
        pendingCheckoutData.customer
    );
}

// Secure Razorpay Gateway Checkout Engine (AG Elements Standard)
async function openRazorpayCheckout(orderId, amount, customer) {
    try {
        const configRes = await fetch('/api/payment/config');
        const configJson = await configRes.json();
        const isConfigured = Boolean(configJson.data?.isRazorpayConfigured);

        if (!isConfigured) {
            showToast('Razorpay keys not configured in .env. Switching to Cash on Delivery (COD) so you can place your order!', 'warning');
            selectCheckoutMethod('cod');
            const cartModal = document.getElementById('cart-modal');
            if (cartModal) cartModal.style.display = 'flex';
            return false;
        }

        const res = await fetch('/api/payment/create-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                amount: amount,
                orderId: orderId,
                customer: customer
            })
        });

        const data = await res.json();
        if (!res.ok || !data.success || !data.order) {
            throw new Error(data.message || 'Failed to initialize payment gateway');
        }

        if (typeof Razorpay === 'undefined') {
            showToast('Razorpay Checkout SDK not loaded. Please check your internet connection.', 'error');
            return false;
        }

        const handleVerificationSuccess = async (response) => {
            try {
                const verifyRes = await fetch('/api/payment/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature || '',
                        orderId: orderId
                    })
                });

                const verifyData = await verifyRes.json();
                if (verifyRes.ok && verifyData.success) {
                    isOrderPaymentVerified = true;
                    enableConfirmPaymentButton();
                    cart = [];
                    saveCartToStorage();
                    if (typeof renderCart === 'function') renderCart();
                    showPaymentCompletedInModal(orderId, amount, response.razorpay_payment_id, false);
                    showPaymentSuccessNotification(orderId);
                    showToast('Payment verified successfully!', 'success');
                    return true;
                } else {
                    isOrderPaymentVerified = false;
                    disableConfirmPaymentButton();
                    showUnpaidPaymentPrompt(orderId, verifyData.message || 'Your payment was not completed. Please complete payment to place your order.');
                    return false;
                }
            } catch (err) {
                console.error('Razorpay verification error:', err);
                isOrderPaymentVerified = false;
                disableConfirmPaymentButton();
                showUnpaidPaymentPrompt(orderId, 'Your payment was not completed. Please complete payment to place your order.');
                return false;
            }
        };

        const handleDismissOrFailure = () => {
            isOrderPaymentVerified = false;
            disableConfirmPaymentButton();
            showUnpaidPaymentPrompt(orderId, 'Your payment was not completed. Please complete payment to place your order.');
        };

        const options = {
            key: data.key,
            amount: data.order.amount,
            currency: data.order.currency || 'INR',
            name: 'BRAND CLOTHES',
            description: `Order #${orderId}`,
            order_id: data.order.id,
            prefill: {
                name: customer?.name || '',
                contact: customer?.phone ? String(customer.phone).replace(/\D/g, '') : '',
                email: customer?.email || (customer?.phone ? `${String(customer.phone).replace(/\D/g, '')}@brandclothes.store` : 'support@brandclothes.store')
            },
            notes: {
                orderId: String(orderId)
            },
            config: {
                display: {
                    blocks: {
                        upi: {
                            name: "Pay via UPI / QR Code",
                            instruments: [
                                {
                                    method: "upi",
                                    flows: ["qr", "intent"]
                                }
                            ]
                        },
                        other: {
                            name: "Cards, Netbanking & Wallets",
                            instruments: [
                                { method: "card" },
                                { method: "netbanking" },
                                { method: "wallet" }
                            ]
                        }
                    },
                    sequence: ["block.upi", "block.other"],
                    preferences: {
                        show_default_blocks: true
                    }
                }
            },
            theme: {
                color: '#0f172a'
            },
            handler: handleVerificationSuccess,
            modal: {
                ondismiss: handleDismissOrFailure,
                backdropclose: false
            }
        };

        const rzp = new Razorpay(options);
        rzp.on('payment.failed', function (response) {
            console.warn('Payment failed:', response.error);
            handleDismissOrFailure();
        });
        rzp.open();
        return true;
    } catch (err) {
        console.error('Razorpay error:', err);
        showUnpaidPaymentPrompt(orderId, 'Your payment was not completed. Please complete the payment to place your order.');
        return false;
    }
}

// Start automated status polling for payment confirmation (every 3 seconds)
function startPaymentStatusPolling(orderId) {
    stopPaymentStatusPolling();
    if (!orderId) return;

    updatePaymentStatusIndicator('checking', 'Checking payment status...');

    paymentPollingInterval = setInterval(async () => {
        try {
            const res = await fetch(`/api/payment/status/${encodeURIComponent(orderId)}`);
            if (!res.ok) return;
            const json = await res.json();
            if (json.success && (json.data?.verified || ['completed', 'verified'].includes((json.data?.paymentStatus || '').toLowerCase()))) {
                stopPaymentStatusPolling();
                stopPaymentSseListener();
                enableConfirmPaymentButton();
                const utrInput = document.getElementById('upi-utr-input');
                if (utrInput && json.data?.paymentId) {
                    const clean = json.data.paymentId.replace(/^UTR-/, '');
                    if (/^\d{12}$/.test(clean)) utrInput.value = clean;
                }
                if (pendingCheckoutData) {
                    pendingCheckoutData.paymentStatus = 'Completed';
                    pendingCheckoutData.status = 'Verified';
                    if (json.data?.paymentId) pendingCheckoutData.paymentId = json.data.paymentId;
                }
                showPaymentCompletedInModal(orderId, pendingCheckoutData?.amount, json.data?.paymentId || pendingCheckoutData?.paymentId);
                showPaymentSuccessNotification(orderId);
            }
        } catch (e) {
            // Silently ignore polling network errors
        }
    }, 3000);
}

// Manual UTR Verification Button Handler
async function handleManualUtrVerification() {
    const utrInput = document.getElementById('upi-utr-input');
    const rawVal = (utrInput?.value || '').trim();
    const digitsOnly = rawVal.replace(/\D/g, '');

    if (digitsOnly.length < 12) {
        showToast('Please enter the full 12-digit UTR from your PhonePe/GPay receipt.', 'warning');
        updatePaymentStatusIndicator('invalid', `Enter 12 digits (${digitsOnly.length}/12 entered)`);
        if (utrInput) {
            utrInput.focus();
            utrInput.style.borderColor = '#ef4444';
            setTimeout(() => { if (utrInput) utrInput.style.borderColor = ''; }, 2000);
        }
        return false;
    }

    const cleanUtr = digitsOnly.slice(-12);
    if (utrInput) utrInput.value = cleanUtr;

    const currentOrderId = pendingCheckoutData?.orderId;
    if (!currentOrderId) {
        showToast('No active order found. Please reopen your cart.', 'error');
        return false;
    }

    const verifyBtn = document.getElementById('btn-verify-utr');
    if (verifyBtn) {
        verifyBtn.disabled = true;
        verifyBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    }

    updatePaymentStatusIndicator('verifying-utr', 'Verifying 12-digit UTR with bank...');

    try {
        const res = await fetch('/api/payment/verify-utr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: currentOrderId, utr: cleanUtr })
        });
        const result = await res.json();

        if (res.ok && result.success && result.data?.verified) {
            stopPaymentStatusPolling();
            stopPaymentSseListener();
            enableConfirmPaymentButton();
            if (pendingCheckoutData) {
                pendingCheckoutData.paymentStatus = 'Completed';
                pendingCheckoutData.status = 'Verified';
                if (result.data.paymentId) pendingCheckoutData.paymentId = result.data.paymentId;
            }
            showPaymentCompletedInModal(currentOrderId, pendingCheckoutData?.amount, result.data.paymentId || `PAY-${cleanUtr}`);
            showPaymentSuccessNotification(currentOrderId);
            showToast('UTR successfully verified! Payment confirmed.', 'success');
            return true;
        } else {
            disableConfirmPaymentButton(result.message || 'Invalid or unregistered UTR number.');
            updatePaymentStatusIndicator('invalid', result.message || 'Invalid UTR. Please recheck.');
            showToast(result.message || 'UTR verification failed.', 'error');
            return false;
        }
    } catch (err) {
        updatePaymentStatusIndicator('invalid', 'Network error verifying UTR.');
        showToast('Network error verifying UTR. Please check your connection.', 'error');
        return false;
    } finally {
        if (verifyBtn) {
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Verify';
        }
    }
}

// Initialize 12-digit UTR input listener for automated verification against the backend API
function initUtrInputListener() {
    const utrInput = document.getElementById('upi-utr-input');
    if (!utrInput) return;

    // Prevent duplicate event listener registration
    if (utrInput.dataset.listenerAttached === 'true') return;
    utrInput.dataset.listenerAttached = 'true';

    utrInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleManualUtrVerification();
        }
    });

    utrInput.addEventListener('input', (e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 12);

        if (utrDebounceTimer) clearTimeout(utrDebounceTimer);

        if (digits.length === 12) {
            updatePaymentStatusIndicator('verifying-utr', 'Verifying 12-digit UTR with bank...');
            utrDebounceTimer = setTimeout(() => {
                handleManualUtrVerification();
            }, 350);
        } else if (digits.length > 0) {
            if (!isOrderPaymentVerified) {
                updatePaymentStatusIndicator('checking', `Enter 12 digits (${digits.length}/12 entered)`);
            }
        } else {
            if (!isOrderPaymentVerified) {
                updatePaymentStatusIndicator('checking', 'Awaiting payment completion...');
            }
        }
    });
}

// Copy Personal UPI ID Helper
function copyUpiId() {
    const upiText = document.getElementById('upi-id-display')?.innerText || 'sujalbhalerao71@okhdfcbank';
    const copyBtnText = document.querySelector('#btn-copy-upi-id span');
    
    function setCopySuccess() {
        if (copyBtnText) copyBtnText.innerText = 'Copied!';
        setTimeout(() => {
            if (copyBtnText) copyBtnText.innerText = 'Copy';
        }, 2000);
        showToast('UPI ID copied to clipboard!', 'success');
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(upiText).then(() => {
            setCopySuccess();
        }).catch(() => {
            showToast(`UPI ID: ${upiText}`, 'info');
        });
    } else {
        showToast(`UPI ID: ${upiText}`, 'info');
    }
}

// Confirm Payment & Check Live Status (Automated Verification Without Customer UTR)
async function confirmUpiPayment() {
    if (!pendingCheckoutData || !pendingCheckoutData.orderId) {
        showToast('No active checkout found. Please reopen your cart.', 'error');
        return;
    }

    const orderId = pendingCheckoutData.orderId;
    const confirmBtn = document.getElementById('btn-confirm-upi');
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Checking Payment Status...';
    }

    // If user entered a 12-digit UTR in the box, verify it immediately
    const utrInput = document.getElementById('upi-utr-input');
    const enteredDigits = (utrInput?.value || '').replace(/\D/g, '');
    if (!isOrderPaymentVerified && enteredDigits.length === 12) {
        const verified = await handleManualUtrVerification();
        if (verified) return;
    }

    updatePaymentStatusIndicator('checking', 'Checking live payment status with bank...');

    try {
        const res = await fetch(`/api/payment/status/${encodeURIComponent(orderId)}`);
        const result = await res.json();

        const isVerifiedOnServer = result.success && (
            result.data?.verified ||
            ['completed', 'verified', 'paid'].includes((result.data?.paymentStatus || '').toLowerCase()) ||
            ['verified'].includes((result.data?.status || '').toLowerCase())
        );

        if (isVerifiedOnServer) {
            isOrderPaymentVerified = true;
            cart = [];
            saveCartToStorage();
            if (typeof renderCart === 'function') renderCart();

            stopPaymentStatusPolling();
            stopPaymentSseListener();

            const pId = result.data?.paymentId || pendingCheckoutData.paymentId || `PAY-${Date.now()}`;
            if (pendingCheckoutData) {
                pendingCheckoutData.paymentStatus = 'Completed';
                pendingCheckoutData.status = 'Verified';
                pendingCheckoutData.paymentId = pId;
            }

            // Show in-modal celebratory success screen
            showPaymentCompletedInModal(orderId, pendingCheckoutData.amount, pId);

            // Trigger real-time floating payment success toast notification
            showPaymentSuccessNotification(orderId);

            showToast(`Payment Confirmed for Order #${orderId}!`, 'success');
            return;
        }
    } catch (err) {
        console.warn('Payment status verification error:', err);
    } finally {
        if (!isOrderPaymentVerified) {
            disableConfirmPaymentButton();
        }
    }

    // Unpaid Order Notification & Payment Reminder (Strict validation)
    showUnpaidPaymentPrompt(orderId, 'Your payment was not completed. Please complete payment to place your order.');
}

// ================= CUSTOMER INVOICE & RECEIPT ENGINE (STRICT 1-PAGE PDF) =================
let currentTrackedOrder = null;

// Open Customer Invoice Modal with Live Status Sync
async function openCustomerInvoiceModal(orderData) {
    let order = orderData || currentTrackedOrder;

    const modal = document.getElementById('customer-invoice-modal');
    if (modal) modal.style.display = 'flex';

    const printableArea = document.getElementById('customer-invoice-printable');
    if (printableArea && !order) {
        printableArea.innerHTML = '<p style="text-align:center; padding:30px; color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> Loading invoice details...</p>';
    }

    const orderIdToLookup = order?.orderId || order?.id || pendingCheckoutData?.orderId;
    if (orderIdToLookup) {
        try {
            const res = await fetch(`/api/orders/track/${encodeURIComponent(orderIdToLookup)}`);
            const json = await res.json();
            if (res.ok && json.success && json.data) {
                order = json.data;
                currentTrackedOrder = order;
            }
        } catch (e) {}
    }

    if (!order && pendingCheckoutData) {
        order = {
            orderId: pendingCheckoutData.orderId,
            customer: pendingCheckoutData.customer,
            amount: pendingCheckoutData.amount,
            items: (cart && cart.length > 0) ? cart : [],
            paymentMethod: 'UPI',
            paymentStatus: pendingCheckoutData.paymentStatus || 'Completed',
            status: pendingCheckoutData.status || 'Verified',
            paymentId: pendingCheckoutData.paymentId || '',
            createdAt: new Date().toISOString()
        };
    }

    if (!order) {
        if (modal) modal.style.display = 'none';
        showToast('Order details not found. Please track your order first.', 'warning');
        return;
    }

    if (!printableArea) return;

    const c = order.customer || {};
    const dateStr = order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-IN', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    }) : new Date().toLocaleDateString('en-IN');

    const isVerified = ['completed', 'verified', 'paid'].includes((order.paymentStatus || '').toLowerCase()) || (order.status || '').toLowerCase() === 'verified';
    const items = order.items && order.items.length > 0 ? order.items : [];

    const invoiceNum = 'INV-' + (order.orderId || order.id || order._id || '').replace(/[^0-9]/g, '').slice(-8);
    const subtotal = Number(order.amount || 0);
    const gstRate = 0.12;
    const basePrice = subtotal / (1 + gstRate);
    const gstAmount = subtotal - basePrice;

    printableArea.innerHTML = `
        <div class="printable-invoice">
            <!-- Brand Header Box -->
            <div class="invoice-brand-card">
                <div class="invoice-brand">
                    <h2>BRAND<span>CLOTHES</span></h2>
                    <p>Luxury Streetwear & High-GSM Couture</p>
                    <small>GSTIN: 27AABCB1234F1Z8 | CIN: U74999MH2026PTC10987</small>
                </div>
                <div class="invoice-meta-top">
                    <span class="invoice-badge-status ${isVerified ? 'paid' : 'pending'}">
                        ${isVerified ? 'TAX INVOICE • PAID' : 'ORDER RECEIPT • ' + (order.paymentStatus || 'PENDING')}
                    </span>
                    <p><strong>Invoice No:</strong> <span>${invoiceNum}</span></p>
                    <p><strong>Date:</strong> <span>${dateStr}</span></p>
                    <p><strong>Order ID:</strong> <span>${order.orderId || order.id}</span></p>
                </div>
            </div>

            <!-- Billed & Payment Details (2-Column Grid) -->
            <div class="invoice-parties">
                <div class="invoice-party-col invoice-party-left">
                    <span class="party-label">BILLED & SHIPPED TO:</span>
                    <h4 class="party-name">${c.name || order.customerName || 'Valued Customer'}</h4>
                    <p class="party-addr">${c.address || 'Address on file'}</p>
                    <p class="party-addr">${c.city ? `${c.city}, ` : ''}${c.pincode ? '– ' + c.pincode : ''}</p>
                    <p class="party-phone"><i class="fa-solid fa-phone"></i> ${c.phone || 'Phone on file'}</p>
                </div>
                <div class="invoice-party-col invoice-party-right">
                    <span class="party-label">PAYMENT DETAILS:</span>
                    <p class="invoice-detail-row"><strong>Method:</strong> <span>${(order.paymentMethod || 'UPI').toUpperCase()}</span></p>
                    <p class="invoice-detail-row"><strong>Ref / Txn ID:</strong> <span class="txn-val">${order.paymentId || 'PAY-' + Date.now()}</span></p>
                    <p class="invoice-detail-row"><strong>Payment Status:</strong> <span class="status-val ${isVerified ? 'paid' : 'pending'}">${isVerified ? 'Verified • Payment Completed' : (order.paymentStatus || 'Pending')}</span></p>
                    <p class="invoice-detail-row"><strong>Fulfillment State:</strong> <span>${order.orderStatus || 'Pending'}</span></p>
                </div>
            </div>

            <!-- Item Description Table (Bordered, Sticky Header, Right-aligned Rates/Amounts) -->
            <div class="invoice-table-container">
                <table class="invoice-table">
                    <thead>
                        <tr>
                            <th>ITEM DESCRIPTION</th>
                            <th class="th-center">FIT/SIZE</th>
                            <th class="th-center">QTY</th>
                            <th class="th-money">RATE</th>
                            <th class="th-money">AMOUNT</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.length > 0 ? items.map(i => `
                            <tr>
                                <td class="item-desc-cell">
                                    <strong>${i.name}</strong>
                                    <div class="item-desc-sub">HSN: 61091000 | 100% Cotton</div>
                                </td>
                                <td class="td-center"><span class="fit-size-badge">${i.size || 'M'}</span></td>
                                <td class="td-center">${i.quantity || 1}</td>
                                <td class="td-money">₹${Number(i.price || 0).toFixed(2)}</td>
                                <td class="td-money">₹${(Number(i.price || 0) * (i.quantity || 1)).toFixed(2)}</td>
                            </tr>
                        `).join('') : `
                            <tr>
                                <td class="item-desc-cell">
                                    <strong>Streetwear Apparel Collection Order</strong>
                                    <div class="item-desc-sub">HSN: 61091000 | 100% Cotton</div>
                                </td>
                                <td class="td-center"><span class="fit-size-badge">M</span></td>
                                <td class="td-center">1</td>
                                <td class="td-money">₹${subtotal.toFixed(2)}</td>
                                <td class="td-money">₹${subtotal.toFixed(2)}</td>
                            </tr>
                        `}
                    </tbody>
                </table>
            </div>

            <!-- Totals & Notes -->
            <div class="invoice-totals-row">
                <div class="invoice-notes">
                    <strong>Terms & Conditions:</strong>
                    <p>• 7-day hassle-free replacement for sizing exchanges.</p>
                    <p>• This is a computer generated certified e-tax invoice.</p>
                </div>
                <div class="invoice-totals-table">
                    <div class="tot-row"><span>Taxable Value:</span> <span>₹${basePrice.toFixed(2)}</span></div>
                    <div class="tot-row"><span>Integrated GST (12%):</span> <span>₹${gstAmount.toFixed(2)}</span></div>
                    <div class="tot-row"><span>Shipping Charges:</span> <span style="color:#10b981; font-weight:700;">FREE (Promotional)</span></div>
                    <div class="tot-row grand-total"><span>Grand Total:</span> <span>₹${subtotal.toFixed(2)}</span></div>
                </div>
            </div>

            <!-- Compact Invoice Footer -->
            <div class="invoice-footer">
                <p>This is an authorized, computer-generated single-page retail tax invoice. No physical signature required.</p>
                <p>Thank you for shopping with <strong>BRAND CLOTHES</strong>! Crafted for durability and style.</p>
            </div>
        </div>
    `;

    if (modal) modal.style.display = 'flex';
}

function closeCustomerInvoiceModal() {
    const modal = document.getElementById('customer-invoice-modal');
    if (modal) modal.style.display = 'none';
}

// Dedicated Isolated 1-Page PDF Print Engine
function printCustomerInvoice() {
    const printableArea = document.getElementById('customer-invoice-printable');
    if (!printableArea) {
        window.print();
        return;
    }

    // Remove any previous print iframe to avoid stale memory
    const oldFrame = document.getElementById('invoice-print-frame');
    if (oldFrame) oldFrame.remove();

    // Create an isolated hidden iframe
    const iframe = document.createElement('iframe');
    iframe.id = 'invoice-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    const orderTitle = currentTrackedOrder ? currentTrackedOrder.orderId : 'BRAND_CLOTHES';

    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Tax_Invoice_${orderTitle}</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 6mm 10mm;
        }
        * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
        }
        html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            color: #0f172a !important;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            font-size: 12px;
            line-height: 1.35;
            width: 100% !important;
            height: auto !important;
        }
        .single-page-invoice-sheet {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 auto !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-after: avoid !important;
            break-after: avoid !important;
        }
        table {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
        }
        tr, td, th {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
        }
    </style>
</head>
<body>
    <div class="single-page-invoice-sheet">
        ${printableArea.innerHTML}
    </div>
</body>
</html>`);
    doc.close();

    // Trigger printing once content is ready
    setTimeout(() => {
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } catch (err) {
            // Fallback to standard window.print if iframe print is restricted
            window.print();
        }
    }, 250);
}

// Copy Invoice Details to Clipboard
function copyInvoiceDetails() {
    const order = currentTrackedOrder || pendingCheckoutData;
    if (!order) {
        showToast('No active invoice data to copy.', 'warning');
        return;
    }

    const c = order.customer || {};
    const invoiceNum = 'INV-' + (order.orderId || order.id || order._id || '').replace(/[^0-9]/g, '').slice(-8);
    const dateStr = order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN');
    const items = (order.items && order.items.length > 0) ? order.items : (cart || []);
    
    const itemsText = items.map((i, idx) => 
        `  ${idx + 1}. ${i.name} (Size: ${i.size || 'M'}, Qty: ${i.quantity || 1}) - ₹${Number(i.price || 0) * Number(i.quantity || 1)}`
    ).join('\n');

    const formattedText = 
`========================================
BRAND CLOTHES - TAX INVOICE & RECEIPT
========================================
Invoice No:    ${invoiceNum}
Order ID:      ${order.orderId || order.id}
Date:          ${dateStr}
Payment State: ${order.paymentStatus || 'Completed'}
Fulfillment:   ${order.orderStatus || 'Pending'}

CUSTOMER DETAILS:
Name:    ${c.name || order.customerName || 'Valued Customer'}
Phone:   ${c.phone || 'N/A'}
Address: ${c.address || ''}, ${c.city || ''} - ${c.pincode || ''}

ITEMS ORDERED:
${itemsText}

TOTAL AMOUNT: ₹${order.amount || 0}
========================================
Thank you for shopping with BRAND CLOTHES!
Support: +91 9272433714
Website: https://brandclothes.com
========================================`;

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(formattedText).then(() => {
            showToast('Tax Invoice details copied to clipboard!', 'success');
        }).catch(() => {
            fallbackCopy(formattedText);
        });
    } else {
        fallbackCopy(formattedText);
    }
}

function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand('copy');
        showToast('Tax Invoice details copied to clipboard!', 'success');
    } catch (e) {
        showToast('Could not copy automatically. Please copy manually.', 'warning');
    }
    document.body.removeChild(ta);
}

// Mobile Navigation Drawer Controls
function openMobileDrawer() {
    const drawer = document.getElementById('mobile-drawer');
    const overlay = document.getElementById('mobile-drawer-overlay');
    if (drawer) drawer.classList.add('active');
    if (overlay) overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeMobileDrawer() {
    const drawer = document.getElementById('mobile-drawer');
    const overlay = document.getElementById('mobile-drawer-overlay');
    if (drawer) drawer.classList.remove('active');
    if (overlay) overlay.classList.remove('active');
    document.body.style.overflow = '';
}

// Storefront Fast Customer Phone/Name Sign-In
function openAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) {
        modal.style.display = 'flex';
        const errEl = document.getElementById('auth-validation-error');
        if (errEl) errEl.style.display = 'none';
        const nameInput = document.getElementById('auth-full-name');
        if (nameInput) setTimeout(() => nameInput.focus(), 60);
    }
}

function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.style.display = 'none';
}

async function handlePhoneAuthSubmit(e) {
    if (e) e.preventDefault();
    const nameInput = document.getElementById('auth-full-name');
    const phoneInput = document.getElementById('auth-phone-number');
    const errEl = document.getElementById('auth-validation-error');
    const submitBtn = document.getElementById('btn-phone-auth-submit');

    const name = nameInput ? nameInput.value.trim() : '';
    const rawPhone = phoneInput ? phoneInput.value.replace(/\D/g, '') : '';
    const cleanPhone = rawPhone.slice(-10);

    if (!name) {
        if (errEl) {
            errEl.style.display = 'block';
            errEl.innerText = 'Please enter your full name.';
        }
        showToast('Please enter your full name.', 'warning');
        return;
    }

    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
        if (errEl) {
            errEl.style.display = 'block';
            errEl.innerText = 'Please enter a valid 10-digit Indian mobile number.';
        }
        showToast('Please enter a valid 10-digit Indian mobile number.', 'warning');
        return;
    }

    if (errEl) errEl.style.display = 'none';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending Code...';
    }

    try {
        const res = await fetch('/api/auth/otp/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: cleanPhone })
        });
        const result = await res.json();

        if (res.ok && result.success) {
            window._authPendingPhone = cleanPhone;
            window._authPendingName = name;

            showToast(result.message || `Verification code sent to +91 ${cleanPhone}`, 'info');

            // Switch to Step 2: OTP Verification Form
            const phoneForm = document.getElementById('phone-auth-form');
            const otpForm = document.getElementById('otp-verify-form');
            const targetPhoneEl = document.getElementById('auth-otp-target-phone');
            const devHintEl = document.getElementById('auth-dev-otp-hint');
            const devDisplayEl = document.getElementById('dev-otp-display');
            const otpInput = document.getElementById('auth-otp-code');
            const subtext = document.getElementById('auth-subtext');

            if (targetPhoneEl) targetPhoneEl.innerText = cleanPhone;
            if (subtext) subtext.innerText = 'Verify your phone number with the 6-digit code';

            if (result.data?.devOtp && devHintEl && devDisplayEl) {
                devDisplayEl.innerText = result.data.devOtp;
                devHintEl.style.display = 'flex';
                if (otpInput) otpInput.value = result.data.devOtp;
            } else if (devHintEl) {
                devHintEl.style.display = 'none';
            }

            if (phoneForm) phoneForm.style.display = 'none';
            if (otpForm) otpForm.style.display = 'flex';
            if (otpInput) {
                otpInput.focus();
                if (!otpInput.value) otpInput.select();
            }

            startOtpCountdown();
        } else {
            const msg = result.message || 'Unable to send verification code. Please try again.';
            if (errEl) {
                errEl.style.display = 'block';
                errEl.innerText = msg;
            }
            showToast(msg, 'error');
        }
    } catch (err) {
        console.error('OTP Send error:', err);
        showToast('Network error while requesting verification code.', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-shield-halved"></i> Get Verification Code';
        }
    }
}

// Resend Countdown Timer
let otpTimerInterval = null;
function startOtpCountdown() {
    if (otpTimerInterval) clearInterval(otpTimerInterval);
    let secondsLeft = 30;
    const timerEl = document.getElementById('otp-timer');
    const resendBtn = document.getElementById('btn-resend-otp');

    if (resendBtn) resendBtn.disabled = true;
    if (timerEl) timerEl.innerText = secondsLeft;

    otpTimerInterval = setInterval(() => {
        secondsLeft--;
        if (timerEl) timerEl.innerText = secondsLeft;
        if (secondsLeft <= 0) {
            clearInterval(otpTimerInterval);
            if (resendBtn) {
                resendBtn.disabled = false;
                resendBtn.innerText = 'Resend Code';
            }
        }
    }, 1000);
}

// Resend OTP
async function resendOtp() {
    const phone = window._authPendingPhone;
    if (!phone) {
        backToPhoneStep();
        return;
    }

    const resendBtn = document.getElementById('btn-resend-otp');
    if (resendBtn) {
        resendBtn.disabled = true;
        resendBtn.innerText = 'Sending...';
    }

    try {
        const res = await fetch('/api/auth/otp/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone })
        });
        const result = await res.json();
        if (res.ok && result.success) {
            showToast('New verification code sent successfully!', 'success');
            const devHintEl = document.getElementById('auth-dev-otp-hint');
            const devDisplayEl = document.getElementById('dev-otp-display');
            const otpInput = document.getElementById('auth-otp-code');
            if (result.data?.devOtp && devHintEl && devDisplayEl) {
                devDisplayEl.innerText = result.data.devOtp;
                devHintEl.style.display = 'flex';
                if (otpInput) otpInput.value = result.data.devOtp;
            }
            startOtpCountdown();
        } else {
            showToast(result.message || 'Failed to resend code.', 'warning');
            if (resendBtn) resendBtn.disabled = false;
        }
    } catch (err) {
        showToast('Network error while resending verification code.', 'error');
        if (resendBtn) resendBtn.disabled = false;
    }
}

// Back to Step 1 (Phone Input)
function backToPhoneStep() {
    if (otpTimerInterval) clearInterval(otpTimerInterval);
    const phoneForm = document.getElementById('phone-auth-form');
    const otpForm = document.getElementById('otp-verify-form');
    const subtext = document.getElementById('auth-subtext');
    const errEl = document.getElementById('otp-validation-error');

    if (errEl) errEl.style.display = 'none';
    if (subtext) subtext.innerText = 'Enter your details to sign in or create an account';
    if (otpForm) otpForm.style.display = 'none';
    if (phoneForm) phoneForm.style.display = 'flex';
}

// Step 2: Handle OTP Verification & Authentication
async function handleVerifyOtp(event) {
    if (event && event.preventDefault) event.preventDefault();

    const otpInput = document.getElementById('auth-otp-code');
    const errEl = document.getElementById('otp-validation-error');
    const submitBtn = document.getElementById('btn-otp-verify-submit');

    const otp = otpInput ? otpInput.value.trim() : '';
    const phone = window._authPendingPhone;
    const name = window._authPendingName || 'VIP Customer';

    if (!otp || !/^\d{6}$/.test(otp)) {
        if (errEl) {
            errEl.style.display = 'block';
            errEl.innerText = 'Please enter a valid 6-digit verification code.';
        }
        showToast('Please enter a valid 6-digit verification code.', 'warning');
        return;
    }

    if (errEl) errEl.style.display = 'none';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Verifying...';
    }

    try {
        const res = await fetch('/api/auth/otp/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone, otp, name })
        });
        const result = await res.json();

        if (res.ok && result.success) {
            const token = result.data?.token;
            const user = result.data?.user;
            if (token) {
                localStorage.setItem('user_token', token);
                localStorage.setItem('brand_clothes_user_token', token);
            }
            if (user) {
                localStorage.setItem('user_profile', JSON.stringify(user));
                localStorage.setItem('brand_clothes_user', JSON.stringify(user));
            }

            showToast(result.message || `Welcome, ${name}! Signed in successfully.`, 'success');
            closeAuthModal();

            // Highlight user status in navbar
            const profileBtn = document.getElementById('profile-nav-btn');
            if (profileBtn && !profileBtn.querySelector('.active-user-dot')) {
                const dot = document.createElement('span');
                dot.className = 'active-user-dot';
                profileBtn.appendChild(dot);
            }
        } else {
            const msg = result.message || 'Invalid or expired verification code.';
            if (errEl) {
                errEl.style.display = 'block';
                errEl.innerText = msg;
            }
            showToast(msg, 'error');
        }
    } catch (err) {
        console.error('Verification error:', err);
        showToast('Network error during verification. Please check connection.', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Verify &amp; Sign In';
        }
    }
}

// Backward-compatible alias
function handlePhoneAuthSubmit(event) {
    return handleSendOtp(event);
}

// Developer Console Hotkey Shortcut: Ctrl + Shift + A or Ctrl + Shift + D
window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a' || e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        window.location.href = '/admin';
    }
});

// Global Window Bindings for bulletproof event handling
window.showToast = showToast;
window.selectSize = selectSize;
window.addToCart = addToCart;
window.changeQty = changeQty;
window.removeItem = removeItem;
window.openSizeGuide = openSizeGuide;
window.openTrackModal = openTrackModal;
window.closeTrackModal = closeTrackModal;
window.handleTrackOrder = handleTrackOrder;
window.initiateCheckout = initiateCheckout;
window.copyUpiId = copyUpiId;
window.confirmUpiPayment = confirmUpiPayment;
window.renderCart = renderCart;
window.openCustomerInvoiceModal = openCustomerInvoiceModal;
window.closeCustomerInvoiceModal = closeCustomerInvoiceModal;
window.printCustomerInvoice = printCustomerInvoice;
window.copyInvoiceDetails = copyInvoiceDetails;
window.openMobileDrawer = openMobileDrawer;
window.closeMobileDrawer = closeMobileDrawer;
window.openAuthModal = openAuthModal;
window.closeAuthModal = closeAuthModal;
window.handlePhoneAuthSubmit = handlePhoneAuthSubmit;
window.handleSendOtp = handleSendOtp;
window.handleVerifyOtp = handleVerifyOtp;
window.resendOtp = resendOtp;
window.backToPhoneStep = backToPhoneStep;
window.renderProductSkeletons = renderProductSkeletons;
window.stopPaymentStatusPolling = stopPaymentStatusPolling;
window.startPaymentStatusPolling = startPaymentStatusPolling;
window.enableConfirmPaymentButton = enableConfirmPaymentButton;
window.disableConfirmPaymentButton = disableConfirmPaymentButton;
window.initUtrInputListener = initUtrInputListener;
window.handleManualUtrVerification = handleManualUtrVerification;
window.getStoreUserId = getStoreUserId;
window.fetchWishlistState = fetchWishlistState;
window.toggleWishlist = toggleWishlist;
window.updateWishlistBadge = updateWishlistBadge;
window.showPaymentSuccessNotification = showPaymentSuccessNotification;
window.startPaymentSseListener = startPaymentSseListener;
window.stopPaymentSseListener = stopPaymentSseListener;
window.showPaymentCompletedInModal = showPaymentCompletedInModal;
window.closeUpiPaymentModal = closeUpiPaymentModal;
window.closeUpiModalAndTrack = closeUpiModalAndTrack;
window.retryPayment = retryPayment;
window.showUnpaidPaymentPrompt = showUnpaidPaymentPrompt;
window.openRazorpayCheckout = openRazorpayCheckout;
window.payViaGateway = payViaGateway;
window.selectCheckoutMethod = selectCheckoutMethod;
window.updateCheckoutButtonLabel = updateCheckoutButtonLabel;
window.openReturnsModal = openReturnsModal;
window.closeReturnsModal = closeReturnsModal;
window.showReturnForm = showReturnForm;
window.hideReturnForm = hideReturnForm;
window.handleReturnRequestSubmit = handleReturnRequestSubmit;

// Returns Modal Listeners & Accessibility
document.addEventListener('DOMContentLoaded', () => {
    // Backdrop click listener
    const returnsModal = document.getElementById('returns-modal');
    if (returnsModal) {
        returnsModal.addEventListener('click', (e) => {
            if (e.target === returnsModal) {
                closeReturnsModal();
            }
        });
    }

    // Keyboard support on highlight item
    const highlightReturns = document.getElementById('highlight-returns');
    if (highlightReturns) {
        highlightReturns.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openReturnsModal();
            }
        });
    }

    // Direct hash check (e.g. /#returns)
    if (window.location.hash === '#returns') {
        openReturnsModal();
    }
});

// Global Escape Key Listener for Returns Modal
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const returnsModal = document.getElementById('returns-modal');
        if (returnsModal && returnsModal.style.display !== 'none') {
            closeReturnsModal();
        }
    }
});