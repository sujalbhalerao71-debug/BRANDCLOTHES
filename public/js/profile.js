/**
 * BRAND CLOTHES - Modern User Profile & Account Management Client Engine
 */

let currentUser = null;
let userAddresses = [];
let userOrders = [];
let userToken = localStorage.getItem('brand_clothes_user_token') || '';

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

// Session Helpers
function getAuthHeaders() {
    const headers = {
        'Content-Type': 'application/json'
    };
    if (userToken) {
        headers['Authorization'] = `Bearer ${userToken}`;
    }
    const uid = localStorage.getItem('brand_clothes_uid');
    if (uid) {
        headers['x-user-id'] = uid;
    }
    return headers;
}

// Tab Switching Engine
function switchTab(tabId) {
    document.querySelectorAll('.profile-nav-menu .tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });

    document.querySelectorAll('.tab-pane').forEach(pane => {
        pane.classList.remove('active');
    });

    const targetPane = document.getElementById(`tab-${tabId}`);
    if (targetPane) {
        targetPane.classList.add('active');
    }

    if (tabId === 'wishlist') {
        loadWishlistPreview();
    }
}

// Initialize Profile Page
document.addEventListener('DOMContentLoaded', () => {
    // Check if user session exists or initialize
    if (!userToken) {
        // Check if user is logged in as admin or has a guest token
        openAuthModal();
    } else {
        loadUserProfile();
    }

    // Sync navbar badges
    syncNavbarCounts();
});

// Load Profile Data from Backend (GET /api/user/profile)
async function loadUserProfile(isManualRefresh = false) {
    try {
        const res = await fetch('/api/user/profile', {
            headers: getAuthHeaders()
        });

        if (res.status === 401) {
            userToken = '';
            localStorage.removeItem('brand_clothes_user_token');
            openAuthModal();
            return;
        }

        const json = await res.json();
        if (json.success && json.data) {
            currentUser = json.data.user || {};
            userAddresses = json.data.addresses || currentUser.addresses || [];
            userOrders = json.data.orders || [];

            renderProfileHeader();
            populatePersonalDetailsForm();
            renderOrders();
            renderAddresses();
            updatePillBadges();
            closeAuthModal();

            if (isManualRefresh) {
                showToast('Profile and orders synchronized.', 'success');
            }
        } else {
            throw new Error(json.message || 'Failed to load profile');
        }
    } catch (err) {
        console.error('Error loading user profile:', err);
        showToast('Unable to synchronize profile data.', 'error');
    }
}

// Render Profile Header Banner
function renderProfileHeader() {
    if (!currentUser) return;

    const name = currentUser.name || 'VIP Member';
    const email = currentUser.email || 'customer@brandclothes.com';
    const phone = currentUser.phone || 'Not provided';
    const membership = currentUser.membership || 'VIP Platinum';

    // Initials
    const initials = name
        .split(' ')
        .map(n => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || 'BC';

    const initialsEl = document.getElementById('avatar-initials');
    if (initialsEl) initialsEl.innerText = initials;

    const nameEl = document.getElementById('header-user-name');
    if (nameEl) nameEl.innerText = name;

    const emailEl = document.getElementById('header-user-email');
    if (emailEl) emailEl.innerText = email;

    const phoneEl = document.getElementById('header-user-phone');
    if (phoneEl) phoneEl.innerText = phone;

    const membershipEl = document.getElementById('header-membership');
    if (membershipEl) {
        membershipEl.innerHTML = `<i class="fa-solid fa-crown"></i> ${membership}`;
    }

    const tierEl = document.getElementById('display-tier');
    if (tierEl) tierEl.innerText = membership;

    // Stat counts
    const ordersCountEl = document.getElementById('stat-orders-count');
    if (ordersCountEl) ordersCountEl.innerText = userOrders.length;

    const addressesCountEl = document.getElementById('stat-addresses-count');
    if (addressesCountEl) addressesCountEl.innerText = userAddresses.length;
}

// Update Badge Pills in Sidebar
function updatePillBadges() {
    const ordersPill = document.getElementById('badge-orders-pill');
    if (ordersPill) ordersPill.innerText = userOrders.length;

    const addressesPill = document.getElementById('badge-addresses-pill');
    if (addressesPill) addressesPill.innerText = userAddresses.length;
}

// Synchronize navbar badges
async function syncNavbarCounts() {
    try {
        const uid = localStorage.getItem('brand_clothes_uid') || '';
        const res = await fetch('/api/wishlist', {
            headers: { 'x-user-id': uid }
        });
        if (res.ok) {
            const json = await res.json();
            const count = json.data?.count ?? 0;
            const wlBadge = document.getElementById('wishlist-count');
            if (wlBadge) wlBadge.innerText = count;
            const statWl = document.getElementById('stat-wishlist-count');
            if (statWl) statWl.innerText = count;
            const pillWl = document.getElementById('badge-wishlist-pill');
            if (pillWl) pillWl.innerText = count;
        }
    } catch {}

    try {
        const cartSaved = localStorage.getItem('brand_clothes_cart');
        if (cartSaved) {
            const cartItems = JSON.parse(cartSaved);
            const totalQty = cartItems.reduce((acc, i) => acc + (i.quantity || 1), 0);
            const cartBadge = document.getElementById('cart-count');
            if (cartBadge) cartBadge.innerText = totalQty;
        }
    } catch {}
}

// Populate Personal Details Form
function populatePersonalDetailsForm() {
    if (!currentUser) return;
    const nameInput = document.getElementById('input-full-name');
    if (nameInput) nameInput.value = currentUser.name || '';

    const phoneInput = document.getElementById('input-phone');
    if (phoneInput) phoneInput.value = currentUser.phone || '';

    const emailInput = document.getElementById('input-email');
    if (emailInput) emailInput.value = currentUser.email || '';
}

function resetPersonalDetailsForm() {
    populatePersonalDetailsForm();
    showToast('Form reset to saved profile data.', 'info');
}

// Handle Save Personal Details (PUT /api/user/profile)
async function handleSavePersonalDetails(event) {
    event.preventDefault();
    const btn = document.getElementById('btn-save-details');
    const originalText = btn.innerHTML;

    const name = document.getElementById('input-full-name').value.trim();
    const phone = document.getElementById('input-phone').value.trim();
    const email = document.getElementById('input-email').value.trim();

    if (!name || !email) {
        showToast('Full name and email address are required.', 'error');
        return;
    }

    try {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

        const res = await fetch('/api/user/profile', {
            method: 'PUT',
            headers: getAuthHeaders(),
            body: JSON.stringify({ name, phone, email })
        });

        const json = await res.json();
        if (res.ok && json.success) {
            currentUser = json.data.user;
            renderProfileHeader();
            populatePersonalDetailsForm();
            showToast('Personal details updated successfully!', 'success');
        } else {
            showToast(json.message || 'Failed to update profile.', 'error');
        }
    } catch (err) {
        console.error('Update profile error:', err);
        showToast('Connection error updating profile.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = originalText;
    }
}

// Render My Orders Tab
function renderOrders() {
    const container = document.getElementById('orders-list-container');
    if (!container) return;

    if (!userOrders || userOrders.length === 0) {
        container.innerHTML = `
            <div class="empty-state-card">
                <div class="empty-state-icon"><i class="fa-solid fa-box-open"></i></div>
                <h3>No Orders Found</h3>
                <p>You haven't placed any luxury apparel orders with this account yet.</p>
                <a href="/#shop" class="btn-primary" style="display:inline-flex; align-items:center; gap:8px;">
                    <i class="fa-solid fa-shirt"></i> Explore Collection
                </a>
            </div>
        `;
        return;
    }

    container.innerHTML = userOrders.map(order => {
        const orderId = order.orderId || order._id || order.id;
        const dateStr = order.createdAt 
            ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
            : 'Recent Order';
        const amount = Number(order.amount || 0).toFixed(2);
        
        // Payment Status Pill
        const payStatus = order.paymentStatus || 'Pending';
        let payBadgeClass = 'badge-pending';
        let payIcon = 'fa-clock';
        if (payStatus === 'Completed' || payStatus === 'Verified' || payStatus === 'Paid') {
            payBadgeClass = 'badge-completed';
            payIcon = 'fa-circle-check';
        } else if (payStatus === 'Failed') {
            payBadgeClass = 'badge-failed';
            payIcon = 'fa-circle-xmark';
        }

        // Delivery Status Pill
        const orderStatus = order.orderStatus || order.status || 'Processing';
        let statusBadgeClass = 'status-processing';
        let statusIcon = 'fa-gear fa-spin';
        if (orderStatus === 'Shipped') {
            statusBadgeClass = 'status-shipped';
            statusIcon = 'fa-truck-fast';
        } else if (orderStatus === 'Delivered') {
            statusBadgeClass = 'status-delivered';
            statusIcon = 'fa-house-circle-check';
        } else if (orderStatus === 'Cancelled') {
            statusBadgeClass = 'status-cancelled';
            statusIcon = 'fa-ban';
        }

        // Return Eligibility Check (7-Day Policy from Delivery)
        const isDelivered = orderStatus.toLowerCase() === 'delivered';
        let deliveryDate = null;
        if (order.deliveredAt) {
            deliveryDate = new Date(order.deliveredAt);
        } else if (Array.isArray(order.statusHistory)) {
            const del = order.statusHistory.slice().reverse().find(s => (s.status || '').toLowerCase() === 'delivered');
            if (del && del.updatedAt) deliveryDate = new Date(del.updatedAt);
        }
        if (!deliveryDate && order.createdAt) deliveryDate = new Date(order.createdAt);

        const daysSinceDelivered = deliveryDate ? ((Date.now() - deliveryDate.getTime()) / (1000 * 60 * 60 * 24)) : 999;
        const isWithin7Days = isDelivered && daysSinceDelivered <= 7;
        const existingReturn = order.returnRequest;
        const hasReturn = Boolean(existingReturn && existingReturn.status);

        let returnButtonHtml = '';
        if (hasReturn) {
            const retStatus = existingReturn.status || 'Requested';
            let retBadgeClass = 'badge-pending';
            if (retStatus === 'Approved' || retStatus === 'Item Received') retBadgeClass = 'badge-completed';
            else if (retStatus === 'Rejected' || retStatus === 'Return Cancelled') retBadgeClass = 'badge-failed';
            else if (retStatus === 'Refund Completed') retBadgeClass = 'badge-completed';

            returnButtonHtml = `
                <button type="button" class="btn-secondary btn-sm" onclick="openCustomerReturnDetails('${existingReturn.returnId || orderId}')" title="View Return Request Status & Timeline">
                    <i class="fa-solid fa-clock-rotate-left"></i> Return: <span class="order-pill ${retBadgeClass}" style="margin-left:4px; font-size:0.75rem; padding:2px 8px;">${escapeHtml(retStatus)}</span>
                </button>
            `;
        } else if (isWithin7Days) {
            returnButtonHtml = `
                <button type="button" class="btn-secondary btn-sm" onclick="openCustomerReturnModal('${orderId}')" style="border-color: #f59e0b; color: #b45309;" title="Request return within 7 calendar days of delivery">
                    <i class="fa-solid fa-rotate-left" style="color: #f59e0b;"></i> Request Return
                </button>
            `;
        }

        // Items Preview
        const items = Array.isArray(order.items) ? order.items : [];
        const itemsHtml = items.map(item => `
            <div class="order-item-preview">
                <div class="order-item-info">
                    <strong>${item.name || 'Apparel Item'}</strong>
                    <span>Size: <strong>${item.size || 'M'}</strong> | Qty: <strong>${item.quantity || 1}</strong> | ₹${Number(item.price || 0).toFixed(2)}</span>
                </div>
            </div>
        `).join('');

        return `
            <div class="order-card" id="card-${orderId}">
                <div class="order-card-header">
                    <div class="order-id-meta">
                        <span class="order-id-label">${orderId}</span>
                        <span class="order-date"><i class="fa-regular fa-calendar"></i> ${dateStr}</span>
                    </div>
                    <div class="order-badges">
                        <span class="order-pill ${payBadgeClass}">
                            <i class="fa-solid ${payIcon}"></i> ${payStatus === 'Completed' || payStatus === 'Verified' ? 'Payment Verified' : payStatus}
                        </span>
                        <span class="order-pill ${statusBadgeClass}">
                            <i class="fa-solid ${statusIcon}"></i> ${orderStatus}
                        </span>
                    </div>
                </div>

                <div class="order-items-container">
                    ${itemsHtml || '<p style="color:var(--text-muted); font-size:0.88rem;">Item details available in official receipt.</p>'}
                </div>

                <div class="order-card-footer">
                    <div class="order-total-block">
                        <span>Total Paid:</span>
                        <strong>₹${amount}</strong>
                    </div>
                    <div class="order-actions" style="display: flex; flex-wrap: wrap; gap: 8px;">
                        ${returnButtonHtml}
                        <button type="button" class="btn-secondary btn-sm" onclick="openTrackModal('${orderId}')">
                            <i class="fa-solid fa-truck-fast"></i> Track Order
                        </button>
                        <button type="button" class="btn-primary btn-sm" onclick="openInvoiceModal('${orderId}')">
                            <i class="fa-solid fa-file-invoice"></i> Download Invoice / Receipt
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// Render Saved Addresses Tab
function renderAddresses() {
    const container = document.getElementById('addresses-list-container');
    if (!container) return;

    if (!userAddresses || userAddresses.length === 0) {
        container.innerHTML = `
            <div class="empty-state-card" style="grid-column: 1 / -1;">
                <div class="empty-state-icon"><i class="fa-solid fa-location-dot"></i></div>
                <h3>No Addresses Saved</h3>
                <p>Add your home or office address for seamless one-click order fulfillment.</p>
                <button onclick="openAddressModal()" class="btn-primary" style="display:inline-flex; align-items:center; gap:8px;">
                    <i class="fa-solid fa-plus"></i> Add First Address
                </button>
            </div>
        `;
        return;
    }

    container.innerHTML = userAddresses.map(addr => {
        const addrId = addr.id || addr._id;
        const isDefault = Boolean(addr.isDefault);

        return `
            <div class="address-card ${isDefault ? 'is-default' : ''}" id="addr-card-${addrId}">
                ${isDefault ? '<span class="default-badge"><i class="fa-solid fa-star"></i> PRIMARY DEFAULT</span>' : ''}
                <div class="address-card-header">
                    <h4><i class="fa-regular fa-user"></i> ${addr.fullName}</h4>
                    <span class="addr-phone"><i class="fa-solid fa-phone"></i> ${addr.phone}</span>
                </div>
                <div class="address-card-body">
                    <p class="addr-street">${addr.street}</p>
                    <p class="addr-location">${addr.city}, ${addr.state} - <strong>${addr.pincode}</strong></p>
                </div>
                <div class="address-card-footer">
                    ${!isDefault ? `
                        <button type="button" class="btn-addr-action" onclick="setDefaultAddress('${addrId}')" title="Set as primary address">
                            <i class="fa-regular fa-star"></i> Set Default
                        </button>
                    ` : '<span class="default-tag"><i class="fa-solid fa-check"></i> Default</span>'}
                    <div class="addr-btn-group">
                        <button type="button" class="btn-addr-action" onclick="openAddressModal('${addrId}')" title="Edit address">
                            <i class="fa-regular fa-pen-to-square"></i> Edit
                        </button>
                        <button type="button" class="btn-addr-action btn-addr-delete" onclick="deleteAddress('${addrId}')" title="Delete address">
                            <i class="fa-regular fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// Address Modal Engine (Add / Edit)
function openAddressModal(addressId = null) {
    const modal = document.getElementById('address-modal');
    const title = document.getElementById('modal-address-title');
    const idInput = document.getElementById('modal-address-id');

    if (!modal) return;

    if (addressId) {
        const addr = userAddresses.find(a => (a.id === addressId || a._id === addressId));
        if (addr) {
            title.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Edit Shipping Address';
            idInput.value = addressId;
            document.getElementById('addr-fullname').value = addr.fullName || '';
            document.getElementById('addr-phone').value = addr.phone || '';
            document.getElementById('addr-street').value = addr.street || '';
            document.getElementById('addr-city').value = addr.city || '';
            document.getElementById('addr-state').value = addr.state || '';
            document.getElementById('addr-pincode').value = addr.pincode || '';
            document.getElementById('addr-is-default').checked = Boolean(addr.isDefault);
        }
    } else {
        title.innerHTML = '<i class="fa-solid fa-location-dot"></i> Add New Address';
        idInput.value = '';
        document.getElementById('address-form').reset();
        // Prefill user details if available
        if (currentUser) {
            document.getElementById('addr-fullname').value = currentUser.name || '';
            document.getElementById('addr-phone').value = currentUser.phone || '';
        }
    }

    modal.style.display = 'flex';
}

function closeAddressModal() {
    const modal = document.getElementById('address-modal');
    if (modal) modal.style.display = 'none';
}

// Save Address Handler (POST /api/user/address or PUT /api/user/address/:id)
async function handleSaveAddress(event) {
    event.preventDefault();
    const btn = document.getElementById('btn-save-address-submit');
    const originalText = btn.innerHTML;

    const addressId = document.getElementById('modal-address-id').value;
    const payload = {
        fullName: document.getElementById('addr-fullname').value.trim(),
        phone: document.getElementById('addr-phone').value.trim(),
        street: document.getElementById('addr-street').value.trim(),
        city: document.getElementById('addr-city').value.trim(),
        state: document.getElementById('addr-state').value.trim(),
        pincode: document.getElementById('addr-pincode').value.trim(),
        isDefault: document.getElementById('addr-is-default').checked
    };

    if (!payload.fullName || !payload.street || !payload.city || !payload.state || !payload.pincode || !payload.phone) {
        showToast('Please fill out all address fields.', 'error');
        return;
    }

    try {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

        const url = addressId ? `/api/user/address/${addressId}` : '/api/user/address';
        const method = addressId ? 'PUT' : 'POST';

        const res = await fetch(url, {
            method,
            headers: getAuthHeaders(),
            body: JSON.stringify(payload)
        });

        const json = await res.json();
        if (res.ok && json.success) {
            userAddresses = json.data.addresses;
            renderAddresses();
            renderProfileHeader();
            updatePillBadges();
            closeAddressModal();
            showToast(addressId ? 'Address updated successfully!' : 'Address added successfully!', 'success');
        } else {
            showToast(json.message || 'Failed to save address.', 'error');
        }
    } catch (err) {
        console.error('Save address error:', err);
        showToast('Connection error saving address.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = originalText;
    }
}

// Set Default Address Handler (PUT /api/user/address/:id/default)
async function setDefaultAddress(addressId) {
    if (!addressId) return;
    try {
        const res = await fetch(`/api/user/address/${addressId}/default`, {
            method: 'PUT',
            headers: getAuthHeaders()
        });
        const json = await res.json();
        if (res.ok && json.success) {
            userAddresses = json.data.addresses;
            renderAddresses();
            showToast('Default shipping address updated.', 'success');
        } else {
            showToast(json.message || 'Failed to update default address.', 'error');
        }
    } catch (err) {
        showToast('Connection error updating default address.', 'error');
    }
}

// Delete Address Handler (DELETE /api/user/address/:id)
async function deleteAddress(addressId) {
    if (!addressId) return;
    if (!confirm('Are you sure you want to remove this address from your address book?')) return;

    try {
        const res = await fetch(`/api/user/address/${addressId}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        });
        const json = await res.json();
        if (res.ok && json.success) {
            userAddresses = json.data.addresses;
            renderAddresses();
            renderProfileHeader();
            updatePillBadges();
            showToast('Address removed successfully.', 'info');
        } else {
            showToast(json.message || 'Failed to remove address.', 'error');
        }
    } catch (err) {
        showToast('Connection error removing address.', 'error');
    }
}

// Load Wishlist Preview Tab
async function loadWishlistPreview() {
    const container = document.getElementById('wishlist-preview-container');
    if (!container) return;

    try {
        container.innerHTML = `
            <div class="loading-placeholder">
                <i class="fa-solid fa-spinner fa-spin"></i>
                <p>Loading saved items...</p>
            </div>
        `;

        const uid = localStorage.getItem('brand_clothes_uid') || '';
        const res = await fetch('/api/wishlist', {
            headers: { 'x-user-id': uid }
        });

        if (!res.ok) throw new Error('Failed to load wishlist');
        const json = await res.json();
        const products = json.data?.products || [];

        if (products.length === 0) {
            container.innerHTML = `
                <div class="empty-state-card">
                    <div class="empty-state-icon"><i class="fa-solid fa-heart"></i></div>
                    <h3>Your Wishlist is Empty</h3>
                    <p>Save luxury oversized tees, heavy hoodies, and streetwear staples to your wishlist.</p>
                    <a href="/#shop" class="btn-primary" style="display:inline-flex; align-items:center; gap:8px;">
                        <i class="fa-solid fa-shirt"></i> Shop Collection
                    </a>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div class="wishlist-preview-grid">
                ${products.map(p => {
                    const pid = p._id || p.id;
                    const price = Number(p.price || 0).toFixed(2);
                    return `
                        <div class="wishlist-preview-card">
                            <div class="wishlist-preview-img">
                                <img src="${p.image || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=600&q=80'}" alt="${p.name}">
                            </div>
                            <div class="wishlist-preview-details">
                                <h4>${p.name}</h4>
                                <span class="wishlist-preview-price">₹${price}</span>
                                <div class="wishlist-preview-actions">
                                    <a href="/wishlist" class="btn-secondary btn-sm" style="text-decoration:none;">
                                        View Item
                                    </a>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    } catch (err) {
        container.innerHTML = `<p style="color:#ef4444; padding:20px;">Could not load wishlist preview. <a href="/wishlist">Go to Wishlist page</a></p>`;
    }
}

// Change Password Handler (PUT /api/user/change-password)
async function handleChangePassword(event) {
    event.preventDefault();
    const btn = document.getElementById('btn-change-password');
    const originalText = btn.innerHTML;

    const currentPassword = document.getElementById('input-current-password').value;
    const newPassword = document.getElementById('input-new-password').value;
    const confirmPassword = document.getElementById('input-confirm-password').value;

    if (newPassword.length < 6) {
        showToast('New password must be at least 6 characters long.', 'error');
        return;
    }
    if (newPassword !== confirmPassword) {
        showToast('New passwords do not match.', 'error');
        return;
    }

    try {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';

        const res = await fetch('/api/user/change-password', {
            method: 'PUT',
            headers: getAuthHeaders(),
            body: JSON.stringify({ currentPassword, newPassword })
        });

        const json = await res.json();
        if (res.ok && json.success) {
            document.getElementById('change-password-form').reset();
            showToast('Password updated successfully!', 'success');
        } else {
            showToast(json.message || 'Failed to update password.', 'error');
        }
    } catch (err) {
        showToast('Connection error updating password.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = originalText;
    }
}

// Tax Invoice Modal Engine
function openInvoiceModal(orderId) {
    const order = userOrders.find(o => (o.orderId === orderId || o._id === orderId || o.id === orderId));
    if (!order) {
        showToast('Order details not found.', 'error');
        return;
    }

    const container = document.getElementById('invoice-content-area');
    if (!container) return;

    const invoiceNum = 'INV-' + (order.orderId || order._id).replace(/[^0-9]/g, '').slice(-8);
    const dateStr = order.createdAt 
        ? new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
        : new Date().toLocaleDateString('en-IN');
    const customer = order.customer || {};
    const items = Array.isArray(order.items) ? order.items : [];
    const subtotal = Number(order.amount || 0);
    const gstRate = 0.12; // 12% apparel GST
    const basePrice = subtotal / (1 + gstRate);
    const gstAmount = subtotal - basePrice;
    const isPaid = order.paymentStatus === 'Completed' || order.paymentStatus === 'Verified';

    container.innerHTML = `
        <div class="printable-invoice">
            <!-- Brand Header Box -->
            <div class="invoice-brand-card">
                <div class="invoice-brand">
                    <h2>BRAND<span>CLOTHES</span></h2>
                    <p>Luxury Streetwear & High-GSM Couture</p>
                    <small>GSTIN: 27AABCB1234F1Z8 | CIN: U74999MH2026PTC10987</small>
                </div>
                <div class="invoice-meta-top">
                    <span class="invoice-badge-status ${isPaid ? 'paid' : 'pending'}">
                        ${isPaid ? 'TAX INVOICE • PAID' : 'ORDER RECEIPT • ' + (order.paymentStatus || 'PENDING')}
                    </span>
                    <p><strong>Invoice No:</strong> <span>${invoiceNum}</span></p>
                    <p><strong>Date:</strong> <span>${dateStr}</span></p>
                    <p><strong>Order ID:</strong> <span>${order.orderId || order._id}</span></p>
                </div>
            </div>

            <!-- Billed & Payment Details (2-Column Grid) -->
            <div class="invoice-parties">
                <div class="invoice-party-col invoice-party-left">
                    <span class="party-label">BILLED & SHIPPED TO:</span>
                    <h4 class="party-name">${customer.name || currentUser?.name || 'Customer'}</h4>
                    <p class="party-addr">${customer.address || 'Address on record'}</p>
                    <p class="party-addr">${customer.city || ''} ${customer.pincode ? '– ' + customer.pincode : ''}</p>
                    <p class="party-phone"><i class="fa-solid fa-phone"></i> ${customer.phone || currentUser?.phone || '--'}</p>
                </div>
                <div class="invoice-party-col invoice-party-right">
                    <span class="party-label">PAYMENT DETAILS:</span>
                    <p class="invoice-detail-row"><strong>Method:</strong> <span>${(order.paymentMethod || 'UPI').toUpperCase()}</span></p>
                    <p class="invoice-detail-row"><strong>Ref / Txn ID:</strong> <span class="txn-val">${order.paymentId || 'PAY-' + Date.now()}</span></p>
                    <p class="invoice-detail-row"><strong>Payment Status:</strong> <span class="status-val ${isPaid ? 'paid' : 'pending'}">${isPaid ? 'Verified • Payment Completed' : (order.paymentStatus || 'Pending')}</span></p>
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
                        ${items.length > 0 ? items.map(item => `
                            <tr>
                                <td class="item-desc-cell">
                                    <strong>${item.name}</strong>
                                    <div class="item-desc-sub">HSN: 61091000 | 100% Cotton</div>
                                </td>
                                <td class="td-center"><span class="fit-size-badge">${item.size || 'M'}</span></td>
                                <td class="td-center">${item.quantity || 1}</td>
                                <td class="td-money">₹${Number(item.price || 0).toFixed(2)}</td>
                                <td class="td-money">₹${(Number(item.price || 0) * (item.quantity || 1)).toFixed(2)}</td>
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

            <div class="invoice-footer">
                <p>Thank you for choosing <strong>BRAND CLOTHES</strong>. Crafted for durability and style.</p>
            </div>
        </div>
    `;

    document.getElementById('invoice-modal').style.display = 'flex';
}

function closeInvoiceModal() {
    const modal = document.getElementById('invoice-modal');
    if (modal) modal.style.display = 'none';
}

function printInvoice() {
    window.print();
}

// Order Tracking Modal Engine
function openTrackModal(orderId = '') {
    const modal = document.getElementById('track-order-modal');
    if (!modal) return;
    modal.style.display = 'flex';

    const input = document.getElementById('track-order-input');
    const container = document.getElementById('track-result-container');
    if (orderId) {
        if (input) {
            input.value = orderId;
            handleTrackOrderDirect();
        }
    } else {
        if (container) {
            container.style.display = 'none';
            container.innerHTML = '';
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

async function handleTrackOrderDirect() {
    const input = document.getElementById('track-order-input');
    const container = document.getElementById('track-result-container');
    if (!input || !container) return;

    const orderId = input.value.trim();
    if (!orderId) {
        showToast('Please enter an Order ID.', 'error');
        return;
    }

    container.style.display = 'block';
    container.innerHTML = `
        <div style="text-align:center; padding: 24px; color:var(--text-muted);">
            <i class="fa-solid fa-spinner fa-spin" style="font-size:1.8rem; margin-bottom:8px; color:var(--primary);"></i>
            <p>Fetching real-time tracking data...</p>
        </div>
    `;

    try {
        const res = await fetch(`/api/orders/track/${encodeURIComponent(orderId)}`);
        const json = await res.json();
        const ord = json.data || json.order;

        if (json.success && ord) {
            const status = ord.status || ord.orderStatus || 'Processing';
            const payStatus = ord.paymentStatus || 'Pending';

            const milestones = [
                { key: 'placed', label: 'Order Placed', done: true, icon: 'fa-clipboard-check' },
                { key: 'verified', label: 'Payment Confirmed', done: payStatus === 'Completed' || payStatus === 'Verified', icon: 'fa-circle-check' },
                { key: 'packed', label: 'Packed & Quality Inspected', done: ['Packed', 'Shipped', 'Delivered'].includes(status), icon: 'fa-box' },
                { key: 'shipped', label: 'Handed to Express Courier', done: ['Shipped', 'Delivered'].includes(status), icon: 'fa-truck-fast' },
                { key: 'delivered', label: 'Delivered to Doorstep', done: status === 'Delivered', icon: 'fa-house-circle-check' }
            ];

            container.innerHTML = `
                <div class="tracking-timeline-box">
                    <div class="tracking-summary">
                        <div>
                            <h4>Order ${ord.orderId}</h4>
                            <span style="font-size:0.85rem; color:var(--text-muted);">${ord.customer?.city || 'India'} | Total: ₹${Number(ord.amount || 0).toFixed(2)}</span>
                        </div>
                        <span class="order-pill status-shipped">${status}</span>
                    </div>

                    <div class="tracking-milestones">
                        ${milestones.map((m, idx) => `
                            <div class="milestone-item ${m.done ? 'completed' : ''}">
                                <div class="milestone-marker">
                                    <i class="fa-solid ${m.icon}"></i>
                                </div>
                                <div class="milestone-text">
                                    <strong>${m.label}</strong>
                                    <span>${m.done ? 'Completed Milestone' : 'Pending Milestone'}</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        } else {
            container.innerHTML = `
                <div style="text-align:center; padding:20px; color:#ef4444;">
                    <i class="fa-solid fa-triangle-exclamation" style="font-size:1.8rem; margin-bottom:8px;"></i>
                    <p>${json.message || 'No order found matching this tracking ID.'}</p>
                </div>
            `;
        }
    } catch (err) {
        container.innerHTML = `<p style="color:#ef4444; text-align:center; padding:15px;">Connection error loading shipment milestones.</p>`;
    }
}

// Authentication Modal Engine
function openAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.style.display = 'flex';
}

function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.style.display = 'none';
}

// Minimalist Phone & Full Name Authentication Handler (POST /api/auth/login)
async function handlePhoneAuthSubmit(event) {
    event.preventDefault();
    const btn = document.getElementById('btn-phone-auth-submit');
    const originalText = btn.innerHTML;
    const errorEl = document.getElementById('auth-validation-error');
    if (errorEl) {
        errorEl.style.display = 'none';
        errorEl.innerText = '';
    }

    const nameInput = document.getElementById('auth-full-name');
    const phoneInput = document.getElementById('auth-phone-number');

    const name = nameInput ? nameInput.value.trim() : '';
    const phone = phoneInput ? phoneInput.value.trim() : '';

    // Frontend Input Validation:
    // 1. Validate that the Full Name field is not empty.
    if (!name) {
        if (errorEl) {
            errorEl.innerText = 'Please enter your full name.';
            errorEl.style.display = 'block';
        }
        showToast('Please enter your full name.', 'error');
        if (nameInput) nameInput.focus();
        return;
    }

    // 2. Ensure the Phone Number field enforces a valid 10-digit format (regex ^[6-9]\d{9}$)
    const cleanDigits = phone.replace(/[^0-9]/g, '');
    const phoneRegex = /^[6-9]\d{9}$/;
    if (!phoneRegex.test(cleanDigits)) {
        if (errorEl) {
            errorEl.innerText = 'Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.';
            errorEl.style.display = 'block';
        }
        showToast('Please enter a valid 10-digit mobile number.', 'error');
        if (phoneInput) phoneInput.focus();
        return;
    }

    try {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Verifying...';

        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, phone: cleanDigits })
        });

        const json = await res.json();
        if (res.ok && json.success && json.data?.token) {
            userToken = json.data.token;
            localStorage.setItem('brand_clothes_user_token', userToken);
            currentUser = json.data.user;

            // Update session state & navbar without full page reload
            updateNavbarUserState(currentUser);
            closeAuthModal();
            showToast(json.message || 'Signed in successfully!', 'success');

            // Synchronize profile data immediately
            await loadUserProfile();
        } else {
            const msg = json.message || 'Unable to sign in. Please verify your details.';
            if (errorEl) {
                errorEl.innerText = msg;
                errorEl.style.display = 'block';
            }
            showToast(msg, 'error');
        }
    } catch (err) {
        console.error('Phone auth error:', err);
        const msg = 'Connection error. Please try again.';
        if (errorEl) {
            errorEl.innerText = msg;
            errorEl.style.display = 'block';
        }
        showToast(msg, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = originalText;
    }
}

// Interactive micro-interactions: close on backdrop click & ESC key
document.addEventListener('DOMContentLoaded', () => {
    const authModal = document.getElementById('auth-modal');
    if (authModal) {
        authModal.addEventListener('click', (e) => {
            if (e.target === authModal) {
                closeAuthModal();
            }
        });
    }
    const trackModal = document.getElementById('track-order-modal');
    if (trackModal) {
        trackModal.addEventListener('click', (e) => {
            if (e.target === trackModal) {
                closeTrackModal();
            }
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeAuthModal();
            closeTrackModal();
        }
    });
});

// Update navbar state dynamically without full page reload
function updateNavbarUserState(user) {
    if (!user) return;
    const navBtn = document.getElementById('profile-nav-btn');
    if (navBtn) {
        navBtn.classList.add('active');
        navBtn.title = `${user.name || 'My Account'} (Active Session)`;
        if (!navBtn.querySelector('.active-user-dot')) {
            const dot = document.createElement('span');
            dot.className = 'active-user-dot';
            navBtn.appendChild(dot);
        }
    }
}

// Sign Out Handler
async function handleLogout() {
    try {
        await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}

    userToken = '';
    currentUser = null;
    userAddresses = [];
    userOrders = [];
    localStorage.removeItem('brand_clothes_user_token');
    showToast('Signed out successfully.', 'info');
    setTimeout(() => {
        location.href = '/';
    }, 600);
}

// ============================================
// CUSTOMER RETURN & REFUND MANAGEMENT
// ============================================

let currentReturnOrder = null;

function openCustomerReturnModal(orderId) {
    const order = userOrders.find(o => (o.orderId === orderId || o.id === orderId));
    if (!order) {
        showToast('Order details not found.', 'error');
        return;
    }

    currentReturnOrder = order;

    const modal = document.getElementById('customer-return-modal');
    const orderIdInput = document.getElementById('return-modal-order-id');
    const orderDisplay = document.getElementById('return-modal-order-display');
    const phoneInput = document.getElementById('return-modal-phone');
    const itemsList = document.getElementById('return-modal-items-list');
    const alertBox = document.getElementById('return-modal-alert');
    const commentsInput = document.getElementById('return-modal-comments');
    const photoInput = document.getElementById('return-modal-photo');
    const reasonSelect = document.getElementById('return-modal-reason');

    if (!modal) return;

    if (alertBox) {
        alertBox.style.display = 'none';
        alertBox.innerHTML = '';
    }
    if (commentsInput) commentsInput.value = '';
    if (photoInput) photoInput.value = '';
    if (reasonSelect) reasonSelect.selectedIndex = 0;

    if (orderIdInput) orderIdInput.value = order.orderId;
    if (orderDisplay) orderDisplay.innerText = order.orderId;
    if (phoneInput) {
        const cleanPhone = (order.customer?.phone || currentUser?.phone || '').replace(/\D/g, '').slice(-10);
        phoneInput.value = cleanPhone;
    }

    // Render Items checkboxes with quantity selection for partial returns
    if (itemsList) {
        const items = Array.isArray(order.items) && order.items.length > 0 ? order.items : [];
        if (items.length === 0) {
            itemsList.innerHTML = `<p style="font-size:0.85rem; color:var(--text-muted);">Standard Order Item</p>`;
        } else {
            itemsList.innerHTML = items.map((item, idx) => {
                const maxQty = item.quantity || 1;
                const price = Number(item.price || 0).toFixed(2);
                return `
                    <div class="return-item-row" style="display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; background: #fff; border: 1px solid var(--border); border-radius: var(--radius-sm); gap: 10px;">
                        <label style="display: flex; align-items: center; gap: 8px; font-size: 0.88rem; cursor: pointer; flex: 1; margin: 0;">
                            <input type="checkbox" class="return-item-check" data-index="${idx}" checked onchange="updateReturnModalRefundEstimate()">
                            <div>
                                <strong style="display:block;">${escapeHtml(item.name || 'Apparel Item')}</strong>
                                <span style="font-size: 0.78rem; color: var(--text-muted);">Size: ${escapeHtml(item.size || 'M')} | ₹${price} each</span>
                            </div>
                        </label>
                        <div style="display: flex; align-items: center; gap: 6px;">
                            <span style="font-size: 0.78rem; color: var(--text-muted);">Qty:</span>
                            <select class="return-item-qty" data-index="${idx}" onchange="updateReturnModalRefundEstimate()" style="padding: 4px 6px; border: 1px solid var(--border); border-radius: 4px; font-size: 0.85rem;">
                                ${Array.from({ length: maxQty }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}
                            </select>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    updateReturnModalRefundEstimate();
    modal.style.display = 'flex';
}

function updateReturnModalRefundEstimate() {
    if (!currentReturnOrder) return;
    const items = currentReturnOrder.items || [];
    let estimatedTotal = 0;

    const checkboxes = document.querySelectorAll('.return-item-check');
    checkboxes.forEach(cb => {
        if (cb.checked) {
            const idx = parseInt(cb.dataset.index, 10);
            const item = items[idx];
            if (item) {
                const qtySelect = document.querySelector(`.return-item-qty[data-index="${idx}"]`);
                const qty = qtySelect ? parseInt(qtySelect.value, 10) : (item.quantity || 1);
                estimatedTotal += Number(item.price || 0) * qty;
            }
        }
    });

    const amtEl = document.getElementById('return-modal-refund-amt');
    if (amtEl) {
        amtEl.innerText = `₹${estimatedTotal.toFixed(2)}`;
    }
}

function closeCustomerReturnModal() {
    const modal = document.getElementById('customer-return-modal');
    if (modal) modal.style.display = 'none';
    currentReturnOrder = null;
}

async function handleCustomerReturnSubmit(event) {
    event.preventDefault();

    if (!currentReturnOrder) return;

    const orderId = document.getElementById('return-modal-order-id')?.value;
    const phone = document.getElementById('return-modal-phone')?.value.trim();
    const reason = document.getElementById('return-modal-reason')?.value;
    const comments = document.getElementById('return-modal-comments')?.value.trim();
    const photoInput = document.getElementById('return-modal-photo');
    const alertBox = document.getElementById('return-modal-alert');
    const submitBtn = document.getElementById('btn-submit-customer-return');

    if (!orderId || !phone || !reason) {
        showToast('Please complete all required fields.', 'warning');
        return;
    }

    // Gather selected items
    const selectedItems = [];
    const checkboxes = document.querySelectorAll('.return-item-check');
    const orderItems = currentReturnOrder.items || [];

    checkboxes.forEach(cb => {
        if (cb.checked) {
            const idx = parseInt(cb.dataset.index, 10);
            const item = orderItems[idx];
            if (item) {
                const qtySelect = document.querySelector(`.return-item-qty[data-index="${idx}"]`);
                const qty = qtySelect ? parseInt(qtySelect.value, 10) : (item.quantity || 1);
                selectedItems.push({
                    productId: item.productId || item.id,
                    name: item.name,
                    size: item.size || 'M',
                    quantity: qty,
                    price: item.price
                });
            }
        }
    });

    if (checkboxes.length > 0 && selectedItems.length === 0) {
        if (alertBox) {
            alertBox.style.display = 'block';
            alertBox.className = 'return-alert return-alert-error';
            alertBox.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i> Please select at least one item to return.';
        }
        return;
    }

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';
    }

    try {
        const formData = new FormData();
        formData.append('orderId', orderId);
        formData.append('phone', phone);
        formData.append('reason', reason);
        formData.append('comments', comments || '');
        formData.append('items', JSON.stringify(selectedItems));

        if (photoInput && photoInput.files && photoInput.files[0]) {
            formData.append('proofPhoto', photoInput.files[0]);
        }

        const headers = {};
        if (userToken) headers['Authorization'] = `Bearer ${userToken}`;

        const res = await fetch('/api/returns', {
            method: 'POST',
            headers,
            body: formData
        });

        const result = await res.json();

        if (res.ok && result.success) {
            closeCustomerReturnModal();
            showToast('Return request submitted successfully! An automated WhatsApp update has been sent.', 'success');
            // Refresh orders
            loadUserProfile(false);
        } else {
            const msg = result.message || 'Unable to submit return request.';
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.className = 'return-alert return-alert-error';
                alertBox.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${escapeHtml(msg)}`;
            }
            showToast(msg, 'error');
        }
    } catch (err) {
        console.error('Error submitting return request:', err);
        showToast('Network error while submitting return request. Please try again.', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Return Request';
        }
    }
}

async function openCustomerReturnDetails(returnIdOrOrderId) {
    const modal = document.getElementById('customer-return-details-modal');
    const content = document.getElementById('customer-return-details-content');
    if (!modal || !content) return;

    modal.style.display = 'flex';
    content.innerHTML = `<p style="text-align: center; color: var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> Loading return details...</p>`;

    try {
        const headers = userToken ? { 'Authorization': `Bearer ${userToken}` } : {};
        const res = await fetch(`/api/returns/${returnIdOrOrderId}`, { headers });
        const result = await res.json();

        if (res.ok && result.success && result.data) {
            const ret = result.data;
            const items = ret.items || [];
            const history = ret.statusHistory || [];

            let badgeColor = '#f59e0b';
            if (ret.status === 'Approved' || ret.status === 'Item Received') badgeColor = '#3b82f6';
            else if (ret.status === 'Refund Completed') badgeColor = '#10b981';
            else if (ret.status === 'Rejected') badgeColor = '#ef4444';

            content.innerHTML = `
                <div style="background: #f8fafc; border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; margin-bottom: 16px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="font-family: monospace; font-size: 0.95rem; font-weight: 700;">${escapeHtml(ret.returnId)}</span>
                        <span style="background: ${badgeColor}; color: #fff; font-size: 0.76rem; font-weight: 700; padding: 3px 10px; border-radius: 999px;">
                            ${escapeHtml(ret.status)}
                        </span>
                    </div>
                    <div style="font-size: 0.85rem; color: var(--text-muted);">
                        Order ID: <strong>#${escapeHtml(ret.orderId)}</strong> &nbsp;|&nbsp; Requested: ${new Date(ret.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </div>
                </div>

                <div style="margin-bottom: 16px;">
                    <h5 style="font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted); margin-bottom: 6px;">Return Reason</h5>
                    <p style="font-size: 0.92rem; font-weight: 600; margin: 0 0 4px 0;">${escapeHtml(ret.returnReason)}</p>
                    ${ret.customerComments ? `<p style="font-size: 0.85rem; color: var(--text-muted); margin: 0;">"${escapeHtml(ret.customerComments)}"</p>` : ''}
                </div>

                <div style="margin-bottom: 16px;">
                    <h5 style="font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted); margin-bottom: 8px;">Returned Items</h5>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${items.map(it => `
                            <div style="display: flex; justify-content: space-between; font-size: 0.88rem; padding: 8px 10px; background: #fff; border: 1px solid var(--border); border-radius: 4px;">
                                <span>${escapeHtml(it.name)} <strong>(Qty: ${it.quantity}, Size: ${it.size || 'M'})</strong></span>
                                <strong>₹${Number(it.price * it.quantity).toFixed(2)}</strong>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- Refund Status Block -->
                <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: var(--radius-sm); padding: 12px; margin-bottom: 16px;">
                    <div style="display: flex; justify-content: space-between;">
                        <span style="font-size: 0.85rem; color: #166534; font-weight: 600;">Refund Status:</span>
                        <strong style="color: #166534;">${escapeHtml(ret.refund?.status || 'Pending Verification')}</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-top: 4px;">
                        <span style="font-size: 0.85rem; color: #166534;">Refund Amount:</span>
                        <strong style="font-size: 1.05rem; color: #166534;">₹${Number(ret.refund?.amount || 0).toFixed(2)}</strong>
                    </div>
                    ${ret.refund?.providerRefundId ? `<div style="font-size: 0.78rem; color: #15803d; margin-top: 4px; font-family: monospace;">Ref: ${escapeHtml(ret.refund.providerRefundId)}</div>` : ''}
                </div>

                ${ret.rejectionDetails?.reason ? `
                    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: var(--radius-sm); padding: 12px; margin-bottom: 16px; color: #991b1b; font-size: 0.86rem;">
                        <strong>Rejection Reason:</strong> ${escapeHtml(ret.rejectionDetails.reason)}
                    </div>
                ` : ''}

                <!-- Status Activity Log -->
                <div>
                    <h5 style="font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted); margin-bottom: 8px;">Activity Timeline</h5>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${history.map(h => `
                            <div style="font-size: 0.82rem; border-left: 2px solid var(--accent); padding-left: 10px;">
                                <strong style="display: block;">${escapeHtml(h.status)}</strong>
                                <span style="color: var(--text-muted); font-size: 0.76rem;">${new Date(h.updatedAt).toLocaleString('en-IN')}</span>
                                ${h.note ? `<div style="color: var(--text-muted); font-size: 0.8rem; margin-top: 2px;">${escapeHtml(h.note)}</div>` : ''}
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        } else {
            content.innerHTML = `<p style="text-align: center; color: var(--text-muted);">Return request information not found.</p>`;
        }
    } catch (e) {
        content.innerHTML = `<p style="text-align: center; color: #ef4444;">Failed to load return details. Please try again.</p>`;
    }
}

function closeCustomerReturnDetailsModal() {
    const modal = document.getElementById('customer-return-details-modal');
    if (modal) modal.style.display = 'none';
}

// Window Exports
window.openTrackModal = openTrackModal;
window.closeTrackModal = closeTrackModal;
window.handleTrackOrderDirect = handleTrackOrderDirect;
window.openCustomerReturnModal = openCustomerReturnModal;
window.closeCustomerReturnModal = closeCustomerReturnModal;
window.updateReturnModalRefundEstimate = updateReturnModalRefundEstimate;
window.handleCustomerReturnSubmit = handleCustomerReturnSubmit;
window.openCustomerReturnDetails = openCustomerReturnDetails;
window.closeCustomerReturnDetailsModal = closeCustomerReturnDetailsModal;
