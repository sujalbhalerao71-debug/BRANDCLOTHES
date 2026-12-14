/**
 * BRAND CLOTHES - Dedicated Wishlist Client Engine
 */

let wishlistItems = [];
let cart = [];
const selectedWishlistSizes = {};

// Client User Session Identifier (Shared with storefront)
function getStoreUserId() {
    let uid = localStorage.getItem('brand_clothes_uid');
    if (!uid) {
        uid = 'usr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
        localStorage.setItem('brand_clothes_uid', uid);
    }
    return uid;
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

// Cart Storage Helpers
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

function updateWishlistBadge(count) {
    const total = typeof count === 'number' ? count : wishlistItems.length;
    const navBadge = document.getElementById('wishlist-count');
    if (navBadge) navBadge.innerText = total;

    const headerLabel = document.getElementById('wishlist-header-count');
    if (headerLabel) {
        headerLabel.innerText = `${total} ${total === 1 ? 'item' : 'items'} saved`;
    }
}

// Load and render user's Wishlist
async function loadWishlist() {
    const container = document.getElementById('wishlist-items-container');
    const uid = getStoreUserId();

    if (container) {
        container.innerHTML = `
            <div class="wishlist-grid">
                ${Array(4).fill(0).map(() => `
                    <div class="skeleton-card">
                        <div class="skeleton-shimmer skeleton-img"></div>
                        <div class="skeleton-info">
                            <div class="skeleton-shimmer skeleton-line title"></div>
                            <div class="skeleton-shimmer skeleton-line medium"></div>
                            <div class="skeleton-shimmer skeleton-line btn"></div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    try {
        const res = await fetch('/api/wishlist', {
            headers: { 'x-user-id': uid }
        });

        if (!res.ok) throw new Error('Failed to load wishlist');
        const json = await res.json();

        if (json.success && Array.isArray(json.data?.products)) {
            wishlistItems = json.data.products;
            updateWishlistBadge(json.data.count ?? wishlistItems.length);
            renderWishlist();
        } else {
            wishlistItems = [];
            updateWishlistBadge(0);
            renderWishlist();
        }
    } catch (err) {
        console.error('Error fetching wishlist:', err);
        if (container) {
            container.innerHTML = `
                <div class="empty-wishlist-container">
                    <div class="empty-wishlist-icon" style="background:#fee2e2; color:#ef4444;">
                        <i class="fa-solid fa-triangle-exclamation"></i>
                    </div>
                    <h2>Unable to Load Wishlist</h2>
                    <p>There was a connection problem loading your saved items. Please try again.</p>
                    <button onclick="loadWishlist()" class="btn-primary" style="display:inline-flex; align-items:center; gap:8px;">
                        <i class="fa-solid fa-rotate-right"></i> Retry
                    </button>
                </div>
            `;
        }
    }
}

// Render Wishlist Cards or Friendly Empty State
function renderWishlist() {
    const container = document.getElementById('wishlist-items-container');
    if (!container) return;

    if (!wishlistItems || wishlistItems.length === 0) {
        container.innerHTML = `
            <div class="empty-wishlist-container">
                <div class="empty-wishlist-icon">
                    <i class="fa-solid fa-heart"></i>
                </div>
                <h2>Your wishlist is empty</h2>
                <p>Explore our latest streetwear collection and save your favorite styles for easy ordering.</p>
                <a href="/#shop" class="btn-primary" style="display:inline-flex; align-items:center; gap:8px; text-decoration:none;">
                    <i class="fa-solid fa-shirt"></i> Shop Collection
                </a>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="wishlist-grid">
            ${wishlistItems.map(p => {
                const productId = p._id || p.id;
                const safeName = (p.name || 'Luxury Apparel Item').replace(/"/g, '&quot;');
                const defaultSize = selectedWishlistSizes[productId] || 'M';
                const price = Number(p.price || 0).toFixed(2);

                return `
                    <div class="wishlist-card" id="wishlist-card-${productId}">
                        <div class="wishlist-card-media">
                            ${p.stockBadge ? `<span class="stock-badge">${p.stockBadge}</span>` : ''}
                            <span class="category-badge">${p.category || 'streetwear'}</span>
                            ${p.video 
                                ? `<video src="${p.video}" autoplay loop muted playsinline poster="${p.image || ''}"></video>` 
                                : `<img src="${p.image || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=600&q=80'}" alt="${safeName}" loading="lazy">`}
                        </div>
                        <div class="wishlist-card-body">
                            <h3>${p.name}</h3>
                            <div class="wishlist-card-price">₹${price}</div>

                            <div class="size-selector" style="margin-bottom: 16px;">
                                <label style="font-size:0.78rem; font-weight:600; color:var(--text-muted); display:block; margin-bottom:6px;">Select Size:</label>
                                <div class="size-options">
                                    ${['S', 'M', 'L', 'XL'].map(sz => `
                                        <button type="button" 
                                                class="size-btn ${sz === defaultSize ? 'active' : ''}" 
                                                onclick="selectWishlistSize('${productId}', '${sz}', this)">
                                            ${sz}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>

                            <div class="wishlist-card-actions">
                                <button type="button" class="btn-move-bag" onclick="moveToBag('${productId}')">
                                    <i class="fa-solid fa-bag-shopping"></i> Move to Bag
                                </button>
                                <button type="button" class="btn-remove-item" onclick="removeFromWishlist('${productId}')" title="Remove from Wishlist" aria-label="Remove">
                                    <i class="fa-regular fa-trash-can"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

// Select Size for a Wishlist Item
function selectWishlistSize(productId, size, btn) {
    selectedWishlistSizes[productId] = size;
    const card = document.getElementById(`wishlist-card-${productId}`);
    if (card) {
        card.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
        if (btn) btn.classList.add('active');
    }
}

// Move Item from Wishlist directly to Shopping Bag
async function moveToBag(productId) {
    const item = wishlistItems.find(p => (p._id === productId || p.id === productId));
    if (!item) return;

    const chosenSize = selectedWishlistSizes[productId] || 'M';
    const itemId = item._id || item.id;

    // Add to cart
    const existingIndex = cart.findIndex(c => (c.productId === itemId || c.id === itemId) && c.size === chosenSize);
    if (existingIndex > -1) {
        cart[existingIndex].quantity = (cart[existingIndex].quantity || 1) + 1;
    } else {
        cart.push({
            productId: itemId,
            id: itemId,
            name: item.name,
            price: Number(item.price),
            image: item.image || '',
            size: chosenSize,
            quantity: 1
        });
    }

    saveCartToStorage();

    // Remove from Wishlist
    await removeFromWishlist(productId, false);

    showToast(`"${item.name}" (Size: ${chosenSize}) moved to your shopping bag!`, 'success');
}

// Remove Item from Wishlist
async function removeFromWishlist(productId, showNotification = true) {
    if (!productId) return;
    const prodIdStr = productId.toString();

    // Visual card animation before removal
    const card = document.getElementById(`wishlist-card-${productId}`);
    if (card) {
        card.style.transition = 'opacity 0.25s, transform 0.25s';
        card.style.opacity = '0';
        card.style.transform = 'scale(0.9)';
    }

    setTimeout(async () => {
        // Optimistic local state update
        wishlistItems = wishlistItems.filter(p => (p._id?.toString() !== prodIdStr && p.id?.toString() !== prodIdStr));
        updateWishlistBadge(wishlistItems.length);
        renderWishlist();

        try {
            const uid = getStoreUserId();
            const res = await fetch(`/api/wishlist/${encodeURIComponent(prodIdStr)}`, {
                method: 'DELETE',
                headers: {
                    'x-user-id': uid
                }
            });

            const result = await res.json();
            if (res.ok && result.success) {
                if (showNotification) {
                    showToast('Item removed from your wishlist.', 'info');
                }
            }
        } catch (err) {
            console.error('Error removing item from wishlist:', err);
        }
    }, 200);
}

// Cart Drawer Rendering for Wishlist Page
function renderCart() {
    const container = document.getElementById('cart-items');
    const totalEl = document.getElementById('cart-total');
    if (!container) return;

    if (cart.length === 0) {
        container.innerHTML = '<p style="text-align:center; padding: 30px; color: var(--text-muted);">Your shopping bag is empty.</p>';
        if (totalEl) totalEl.innerText = '0.00';
        return;
    }

    let total = 0;
    container.innerHTML = cart.map((item, idx) => {
        const itemTotal = Number(item.price) * (item.quantity || 1);
        total += itemTotal;
        return `
            <div class="cart-item" style="display:flex; gap:12px; align-items:center; padding:12px 0; border-bottom:1px solid var(--border);">
                <img src="${item.image || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=120&q=80'}" alt="${item.name}" style="width:50px; height:50px; object-fit:cover; border-radius:6px;">
                <div style="flex:1;">
                    <h4 style="font-size:0.85rem; margin:0 0 4px; font-weight:600;">${item.name}</h4>
                    <p style="margin:0; font-size:0.75rem; color:var(--text-muted);">Size: ${item.size} • Qty: ${item.quantity || 1}</p>
                    <strong style="font-size:0.85rem;">₹${itemTotal.toFixed(2)}</strong>
                </div>
                <button type="button" onclick="removeCartItem(${idx})" style="background:none; border:none; color:#ef4444; cursor:pointer; font-size:0.9rem;">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        `;
    }).join('');

    if (totalEl) totalEl.innerText = total.toFixed(2);
}

function removeCartItem(idx) {
    if (idx >= 0 && idx < cart.length) {
        cart.splice(idx, 1);
        saveCartToStorage();
        renderCart();
    }
}

// Track Order Modal Controls
function openTrackModal(prefillId = '') {
    const modal = document.getElementById('track-order-modal');
    if (!modal) return;
    modal.style.display = 'flex';

    const input = document.getElementById('track-order-input') || document.getElementById('track-order-id-input');
    const resultDiv = document.getElementById('track-order-result');

    if (prefillId) {
        if (input) {
            input.value = prefillId;
            handleTrackOrder();
        }
    } else {
        if (resultDiv) {
            resultDiv.style.display = 'none';
            resultDiv.innerHTML = '';
        }
        if (input) {
            input.value = '';
            setTimeout(() => input.focus(), 60);
        }
    }
}

function closeTrackModal() {
    const modal = document.getElementById('track-order-modal');
    if (modal) modal.style.display = 'none';
}

async function handleTrackOrder() {
    const input = document.getElementById('track-order-input') || document.getElementById('track-order-id-input');
    const resultDiv = document.getElementById('track-order-result');
    if (!input || !resultDiv) return;

    const orderId = input.value.trim();
    if (!orderId) {
        showToast('Please enter an Order ID to track.', 'warning');
        return;
    }

    resultDiv.style.display = 'block';
    resultDiv.innerHTML = '<p style="text-align:center; padding:10px;"><i class="fa-solid fa-spinner fa-spin"></i> Looking up order status...</p>';

    try {
        const res = await fetch(`/api/orders/track/${encodeURIComponent(orderId)}`);
        const json = await res.json();

        if (res.ok && json.success && json.data) {
            const o = json.data;
            const isVerified = (o.paymentStatus === 'Completed' || o.status === 'Verified');

            resultDiv.innerHTML = `
                <div style="background:#f8fafc; border:1px solid var(--border); border-radius:8px; padding:16px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                        <strong style="font-size:0.95rem;">Order #${o.orderId}</strong>
                        <span style="background:${isVerified ? '#dcfce7' : '#fef3c7'}; color:${isVerified ? '#166534' : '#92400e'}; padding:4px 10px; border-radius:20px; font-size:0.75rem; font-weight:700;">
                            ${isVerified ? 'Verified • Paid' : (o.orderStatus || o.status || 'Pending')}
                        </span>
                    </div>
                    <p style="margin:4px 0; font-size:0.82rem;"><strong>Amount:</strong> ₹${Number(o.amount || 0).toFixed(2)}</p>
                    <p style="margin:4px 0; font-size:0.82rem;"><strong>Recipient:</strong> ${o.customer?.name || o.customerName || 'Customer'}</p>
                    <p style="margin:4px 0; font-size:0.82rem;"><strong>Destination:</strong> ${o.customer?.city || ''}, ${o.customer?.pincode || ''}</p>
                </div>
            `;
        } else {
            resultDiv.innerHTML = `<p style="color:#ef4444; font-size:0.85rem;"><i class="fa-solid fa-circle-exclamation"></i> ${json.message || 'Order not found.'}</p>`;
        }
    } catch (err) {
        resultDiv.innerHTML = '<p style="color:#ef4444; font-size:0.85rem;"><i class="fa-solid fa-triangle-exclamation"></i> Network error checking tracking status.</p>';
    }
}

// Page Initialization
document.addEventListener('DOMContentLoaded', () => {
    loadCartFromStorage();
    loadWishlist();

    // Cart Modal Controls
    const cartBtn = document.getElementById('cart-btn');
    const closeCart = document.getElementById('close-cart');
    const cartModal = document.getElementById('cart-modal');
    if (cartBtn && cartModal) cartBtn.addEventListener('click', () => { cartModal.style.display = 'flex'; renderCart(); });
    if (closeCart && cartModal) closeCart.addEventListener('click', () => { cartModal.style.display = 'none'; });

    // Track Order Controls
    const trackModal = document.getElementById('track-order-modal');
    const closeTrack = document.getElementById('close-track-order');
    if (closeTrack && trackModal) closeTrack.addEventListener('click', () => { trackModal.style.display = 'none'; });

    // Mobile Menu Toggle
    const mobileBtn = document.getElementById('mobile-toggle');
    const navMenu = document.getElementById('nav-menu');
    if (mobileBtn && navMenu) {
        mobileBtn.addEventListener('click', () => {
            navMenu.classList.toggle('active');
        });
    }

    // Close Modals on Backdrop Click
    window.addEventListener('click', (e) => {
        if (e.target === cartModal) cartModal.style.display = 'none';
        if (e.target === trackModal) trackModal.style.display = 'none';
    });
});

// Window Exports
window.showToast = showToast;
window.loadWishlist = loadWishlist;
window.renderWishlist = renderWishlist;
window.selectWishlistSize = selectWishlistSize;
window.moveToBag = moveToBag;
window.removeFromWishlist = removeFromWishlist;
window.removeCartItem = removeCartItem;
window.openTrackModal = openTrackModal;
window.closeTrackModal = closeTrackModal;
window.handleTrackOrder = handleTrackOrder;
