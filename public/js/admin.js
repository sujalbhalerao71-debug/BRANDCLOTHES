/**
 * BRAND CLOTHES - Enterprise Management Console Engine
 */

let allAdminProducts = [];
let allOrders = [];
let currentAdminToken = localStorage.getItem('admin_token') || '';
let currentOrderFilter = 'all';
let currentOrderSearch = '';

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

    toast.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 350);
    }, 4000);
}

// Robust XSS Sanitization & HTML Output Encoding (Phase 1 Security)
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Authenticated Fetch Wrapper
async function authFetch(url, options = {}) {
    const headers = options.headers || {};
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    headers['Pragma'] = 'no-cache';
    if (currentAdminToken) {
        headers['Authorization'] = `Bearer ${currentAdminToken}`;
    }
    options.headers = headers;

    const res = await fetch(url, options);
    if (res.status === 401) {
        logoutAdmin();
        throw new Error('Authentication expired. Please log in again.');
    }
    return res;
}

// Initial Boot
document.addEventListener('DOMContentLoaded', () => {
    checkAdminSession();

    // Login Form Submit Listener
    const loginForm = document.getElementById('admin-login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', handleAdminLogin);
    }

    // Product Form Submit Listener
    const productForm = document.getElementById('product-form');
    if (productForm) {
        productForm.addEventListener('submit', handleProductFormSubmit);
    }
});

// Check Session with Backend
async function checkAdminSession() {
    if (!currentAdminToken) {
        showLoginScreen();
        return;
    }

    try {
        const res = await authFetch('/api/auth/me');
        if (res.ok) {
            showDashboardScreen();
        } else {
            showLoginScreen();
        }
    } catch (e) {
        showLoginScreen();
    }
}

function showLoginScreen() {
    document.getElementById('admin-login-card').style.display = 'block';
    document.getElementById('admin-dashboard').style.display = 'none';
    document.getElementById('admin-logout-btn').style.display = 'none';
}

function showDashboardScreen() {
    document.getElementById('admin-login-card').style.display = 'none';
    document.getElementById('admin-dashboard').style.display = 'block';
    document.getElementById('admin-logout-btn').style.display = 'inline-flex';

    loadAdminProducts();
    fetchOrders();
    fetchReturns();
    loadSettingsInfo();
}

// Handle Secure Login
async function handleAdminLogin(event) {
    if (event && event.preventDefault) event.preventDefault();
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const submitBtn = document.getElementById('login-btn');

    if (!username || !password) {
        showToast('Please enter both username and password.', 'warning');
        return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Authenticating...';

    try {
        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        const json = await res.json();

        if (res.ok && json.success && json.data.token) {
            currentAdminToken = json.data.token;
            localStorage.setItem('admin_token', currentAdminToken);
            showToast('Authenticated successfully. Welcome back!', 'success');
            showDashboardScreen();
        } else {
            showToast(json.message || 'Invalid username or password.', 'error');
        }
    } catch (err) {
        showToast('Network error during login.', 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-lock"></i> Access Management Console';
    }
}

// Logout
async function logoutAdmin() {
    try {
        await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {}

    currentAdminToken = '';
    localStorage.removeItem('admin_token');
    showToast('Logged out of admin session.', 'info');
    showLoginScreen();
}

// Sidebar Tab Switcher
function switchAdminTab(tabName) {
    const tabs = ['dashboard', 'orders', 'returns', 'products', 'customers', 'settings'];
    tabs.forEach(t => {
        const tabElem = document.getElementById(`tab-${t}`);
        const navBtn = document.getElementById(`nav-btn-${t}`);
        if (tabElem) tabElem.style.display = (t === tabName) ? 'block' : 'none';
        if (navBtn) {
            if (t === tabName) navBtn.classList.add('active');
            else navBtn.classList.remove('active');
        }
    });

    if (tabName === 'returns') fetchReturns();
    if (tabName === 'customers') renderCustomerDirectory();
    if (tabName === 'settings') loadSettingsInfo();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Compute & Update Enterprise Metrics
function updateStats() {
    let revenue = 0;
    let pendingFulfillment = 0;
    let packedCount = 0;
    let shippedCount = 0;
    let deliveredCount = 0;
    let verifiedPayCount = 0;
    let pendingPayCount = 0;

    allOrders.forEach(o => {
        const amt = Number(o.amount || 0);
        const fStatus = (o.orderStatus || o.status || 'Pending').toLowerCase();
        const pStatus = (o.paymentStatus || '').toLowerCase();
        const isPaid = ['completed', 'paid'].includes(pStatus);

        if (isPaid) {
            revenue += amt;
            verifiedPayCount++;
        } else {
            pendingPayCount++;
        }

        if (fStatus === 'pending') pendingFulfillment++;
        else if (fStatus === 'packed') packedCount++;
        else if (fStatus === 'shipped') shippedCount++;
        else if (fStatus === 'delivered') deliveredCount++;
    });

    const revElem = document.getElementById('stat-revenue');
    if (revElem) revElem.innerText = `₹${revenue.toLocaleString('en-IN')}`;

    const ordersElem = document.getElementById('stat-orders');
    if (ordersElem) ordersElem.innerText = allOrders.length;

    const pendElem = document.getElementById('stat-pending');
    if (pendElem) pendElem.innerText = pendingPayCount;

    const prodElem = document.getElementById('stat-products');
    if (prodElem) prodElem.innerText = allAdminProducts.length;

    // Badge counts in sidebar
    const ordersTabCount = document.getElementById('orders-tab-count');
    if (ordersTabCount) ordersTabCount.innerText = allOrders.length;

    const productsTabCount = document.getElementById('products-tab-count');
    if (productsTabCount) productsTabCount.innerText = allAdminProducts.length;

    // Pipeline metrics
    const pipePend = document.getElementById('pipeline-pending');
    if (pipePend) pipePend.innerText = pendingFulfillment;

    const pipePack = document.getElementById('pipeline-packed');
    if (pipePack) pipePack.innerText = packedCount;

    const pipeShip = document.getElementById('pipeline-shipped');
    if (pipeShip) pipeShip.innerText = shippedCount;

    const pipeDel = document.getElementById('pipeline-delivered');
    if (pipeDel) pipeDel.innerText = deliveredCount;

    const statVer = document.getElementById('stat-verified-count');
    if (statVer) statVer.innerText = verifiedPayCount;

    const statPendPay = document.getElementById('stat-pending-pay-count');
    if (statPendPay) statPendPay.innerText = pendingPayCount;

    // Unique customer count
    const uniquePhones = new Set(allOrders.map(o => o.customer?.phone).filter(Boolean));
    const custTabCount = document.getElementById('customers-tab-count');
    if (custTabCount) custTabCount.innerText = uniquePhones.size;
}

// ================= ORDERS MANAGEMENT =================
async function fetchOrders() {
    const container = document.getElementById('orders-list-container');
    if (container) {
        container.innerHTML = '<p style="color:var(--text-muted); padding:20px 0;"><i class="fa-solid fa-spinner fa-spin"></i> Refreshing order history...</p>';
    }

    try {
        const res = await authFetch('/api/orders?_t=' + Date.now());
        allOrders = await res.json();
        applyOrderFilters();
        updateStats();
    } catch (err) {
        console.error('Error fetching orders:', err);
        if (container) {
            container.innerHTML = '<p style="color:#ef4444; padding:20px 0;">Failed to load orders. Check your credentials.</p>';
        }
    }
}

// Background silent refresh (zero UI flicker)
async function quietFetchOrders() {
    try {
        const res = await authFetch('/api/orders?_t=' + Date.now());
        if (res.ok) {
            const freshOrders = await res.json();
            if (JSON.stringify(freshOrders) !== JSON.stringify(allOrders)) {
                allOrders = freshOrders;
                applyOrderFilters();
                updateStats();
            }
        }
    } catch (e) {}
}

// Live auto-refresh every 5 seconds
setInterval(() => {
    const dash = document.getElementById('admin-dashboard');
    if (dash && dash.style.display !== 'none') {
        quietFetchOrders();
    }
}, 5000);

// Order Filter Pills
function setOrderFilter(filterType, elem) {
    currentOrderFilter = filterType;
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
    if (elem) elem.classList.add('active');
    applyOrderFilters();
}

// Live Search Input Handler
function filterOrdersLive() {
    currentOrderSearch = (document.getElementById('order-search-input')?.value || '').trim().toLowerCase();
    applyOrderFilters();
}

// Filter and Render Orders
function applyOrderFilters() {
    let filtered = [...allOrders];

    // Status Filter
    if (currentOrderFilter === 'pending-pay') {
        filtered = filtered.filter(o => {
            const st = (o.paymentStatus || '').toLowerCase();
            return !['completed', 'paid'].includes(st);
        });
    } else if (currentOrderFilter === 'verified-pay') {
        filtered = filtered.filter(o => {
            const st = (o.paymentStatus || '').toLowerCase();
            return ['completed', 'paid'].includes(st);
        });
    } else if (currentOrderFilter !== 'all') {
        filtered = filtered.filter(o => (o.orderStatus || o.status || 'Pending') === currentOrderFilter);
    }

    // Search Query Filter
    if (currentOrderSearch) {
        filtered = filtered.filter(o => {
            const orderId = (o.orderId || o.id || '').toLowerCase();
            const custName = (o.customer?.name || '').toLowerCase();
            const custPhone = (o.customer?.phone || '').toLowerCase();
            const custCity = (o.customer?.city || '').toLowerCase();
            const payId = (o.paymentId || '').toLowerCase();
            return orderId.includes(currentOrderSearch) ||
                   custName.includes(currentOrderSearch) ||
                   custPhone.includes(currentOrderSearch) ||
                   custCity.includes(currentOrderSearch) ||
                   payId.includes(currentOrderSearch);
        });
    }

    renderOrders(filtered);
}

function renderOrders(orders) {
    const container = document.getElementById('orders-list-container');
    if (!container) return;

    if (!orders || orders.length === 0) {
        container.innerHTML = `
            <div style="text-align:center; padding: 40px 20px; color:var(--text-muted);">
                <i class="fa-solid fa-box-open" style="font-size: 2.8rem; margin-bottom: 12px; color:#cbd5e1;"></i>
                <h4 style="font-size:1.1rem; color:var(--primary); margin-bottom:4px;">No Matching Orders</h4>
                <p style="font-size:0.85rem;">Try clearing your search query or selecting a different filter.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = orders.map(o => {
        const orderId = o.orderId || o.id || o.paymentId;
        const currentStatus = o.orderStatus || o.status || 'Pending';
        const pStatus = (o.paymentStatus || '').toLowerCase();
        const isPaid = ['completed', 'paid'].includes(pStatus);
        const isFailed = pStatus === 'failed';
        const dateStr = o.createdAt ? new Date(o.createdAt).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short'
        }) : 'N/A';
        const itemsList = (o.items || []).map(i => `${escapeHtml(i.name)} (Size: ${escapeHtml(i.size)}, Qty: ${escapeHtml(i.quantity)})`).join(', ');
        const rawPhone = (o.customer?.phone || '').replace(/\D/g, '');
        const cleanAddress = `${escapeHtml(o.customer?.address || '')}, ${escapeHtml(o.customer?.city || '')} - ${escapeHtml(o.customer?.pincode || '')}`;
        const escapedOrderId = escapeHtml(orderId);
        const escapedCustName = escapeHtml(o.customer?.name || 'N/A');
        const escapedCustPhone = escapeHtml(o.customer?.phone || 'N/A');
        const escapedAmount = escapeHtml(o.amount);
        const escapedPaymentId = escapeHtml(o.paymentId || '');
        const reconciliationBadge = o.reconciliationStatus ? `<span class="status-pill" style="background:#fef3c7; color:#92400e; font-size:0.72rem; padding:2px 8px; margin-left:6px;"><i class="fa-solid fa-scale-balanced"></i> ${escapeHtml(o.reconciliationStatus)}</span>` : '';

        const methodStr = (o.paymentMethod || '').toLowerCase();
        const isCodMethod = methodStr.includes('cod') || methodStr.includes('cash on delivery');
        const paymentMethodBadge = isCodMethod ? `
            <span class="status-pill" style="background:#fef3c7; color:#92400e; font-size:0.75rem; font-weight:700; padding:3px 8px; border:1px solid #fde68a;">
                <i class="fa-solid fa-hand-holding-dollar"></i> Cash on Delivery (COD)
            </span>
        ` : `
            <span class="status-pill" style="background:#ede9fe; color:#5b21b6; font-size:0.75rem; font-weight:700; padding:3px 8px; border:1px solid #ddd6fe;">
                <i class="fa-solid fa-credit-card"></i> Razorpay Online (UPI/Cards)
            </span>
        `;

        return `
            <div style="border: 1px solid var(--border); padding: 18px; margin-bottom: 14px; border-radius: var(--radius-md); background: #fff; box-shadow: var(--shadow-sm); transition: var(--transition);">
                <!-- Card Header -->
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
                    <div>
                        <strong style="font-size: 1.05rem; color:var(--primary);">${escapedOrderId}</strong>
                        <span style="font-size: 0.8rem; color:var(--text-muted); margin-left: 10px;"><i class="fa-regular fa-clock"></i> ${escapeHtml(dateStr)}</span>
                        ${reconciliationBadge}
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <label style="font-size: 0.85rem; font-weight: 700;">Fulfillment Status:</label>
                        <select onchange="updateOrderStatus('${escapedOrderId}', this.value)" style="padding: 6px 12px; border-radius: 4px; border: 1px solid var(--border); font-weight: 700; font-size: 0.85rem; outline:none; background:#f8fafc; cursor:pointer;">
                            ${['Pending', 'Packed', 'Shipped', 'Delivered', 'Cancelled'].map(st => `
                                <option value="${st}" ${currentStatus === st ? 'selected' : ''}>${st}</option>
                            `).join('')}
                        </select>
                    </div>
                </div>

                <!-- Card Details Grid -->
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; font-size: 0.88rem; background: #f8fafc; padding: 14px; border-radius: 8px; border: 1px solid #edf2f7;">
                    <div>
                        <p style="margin-bottom:4px;"><strong>Customer:</strong> ${escapedCustName}</p>
                        <p style="margin-bottom:4px;"><strong>Phone:</strong> <a href="tel:${escapeHtml(rawPhone)}" style="color:var(--accent); font-weight:600;">${escapedCustPhone}</a></p>
                    </div>
                    <div>
                        <p style="margin-bottom:4px;"><strong>Address:</strong> ${cleanAddress}</p>
                    </div>
                    <div>
                        <p style="margin-bottom:4px; display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
                            <strong>Order Total:</strong> <span style="font-size:1.1rem; font-weight:800; color:#15803d;">₹${escapedAmount}</span>
                            ${paymentMethodBadge}
                        </p>
                        <div style="display: flex; align-items: center; gap: 8px; margin-top: 5px; flex-wrap: wrap;">
                            <strong>Payment:</strong>
                            ${isPaid ? `
                                <span class="status-pill status-delivered" style="font-size: 0.78rem; font-weight: 700; padding: 3px 10px;">
                                    <i class="fa-solid fa-circle-check"></i> Verified • Payment Completed
                                </span>
                            ` : isFailed ? `
                                <span class="status-pill status-cancelled" style="font-size: 0.78rem; font-weight: 700; padding: 3px 10px;">
                                    <i class="fa-solid fa-circle-xmark"></i> Unpaid / Failed
                                </span>
                            ` : isCodMethod ? `
                                <span class="status-pill" style="background:#fef3c7; color:#92400e; font-size: 0.78rem; font-weight: 700; padding: 3px 10px; border: 1px solid #fde68a;">
                                    <i class="fa-solid fa-clock"></i> Pending (COD - Unpaid)
                                </span>
                            ` : `
                                <span class="status-pill status-pending" style="font-size: 0.78rem; font-weight: 700; padding: 3px 10px;">
                                    <i class="fa-solid fa-clock"></i> Pending Payment
                                </span>
                            `}
                            <select onchange="updatePaymentStatus('${escapedOrderId}', this.value)" style="padding: 3px 8px; border-radius: 4px; border: 1px solid var(--border); font-size: 0.78rem; font-weight: 600; outline:none; background:#fff; cursor:pointer;" title="Change Payment Status">
                                <option value="Pending" ${(!isPaid && !isFailed) ? 'selected' : ''}>Pending</option>
                                <option value="Completed" ${isPaid ? 'selected' : ''}>Verified • Payment Completed</option>
                                <option value="Failed" ${isFailed ? 'selected' : ''}>Failed</option>
                            </select>
                        </div>
                        ${escapedPaymentId ? `<p style="font-size: 0.75rem; color: var(--text-muted); margin-top: 5px;"><i class="fa-solid fa-receipt"></i> Ref / Gateway ID: ${escapedPaymentId} ${o.paymentDetails?.method ? `(${escapeHtml(o.paymentDetails.method.toUpperCase())})` : ''}</p>` : ''}
                    </div>
                </div>

                ${itemsList ? `<p style="margin-top: 12px; font-size: 0.85rem; color: var(--text-dark);"><strong>Items:</strong> ${itemsList}</p>` : ''}

                ${o.returnRequest ? `
                    <div style="margin-top: 12px; padding: 10px 14px; background: #fff1f2; border: 1px solid #fecdd3; border-radius: 6px; font-size: 0.84rem;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; flex-wrap: wrap; gap: 6px;">
                            <strong style="color: #be123c; display: flex; align-items: center; gap: 6px;">
                                <i class="fa-solid fa-rotate-left"></i> 7-Day Return Request: ${escapeHtml(o.returnRequest.returnId || 'RET')}
                            </strong>
                            <span class="status-pill" style="background: #ffe4e6; color: #9f1239; font-weight: 700; font-size: 0.72rem; padding: 2px 8px;">
                                ${escapeHtml(o.returnRequest.status || 'Requested')}
                            </span>
                        </div>
                        <p style="margin: 0; color: #4c0519;"><strong>Reason:</strong> ${escapeHtml(o.returnRequest.reason)} ${o.returnRequest.comments ? `— <em>"${escapeHtml(o.returnRequest.comments)}"</em>` : ''}</p>
                        <p style="margin: 4px 0 0 0; font-size: 0.76rem; color: #9f1239;">Requested on: ${new Date(o.returnRequest.requestedAt).toLocaleString('en-IN')} | Phone: ${escapeHtml(o.returnRequest.customerPhone || 'N/A')}</p>
                    </div>
                ` : ''}

                <!-- Action Toolbar on Each Card -->
                <div style="display: flex; gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid #f1f5f9; flex-wrap: wrap;">
                    <button type="button" onclick="openOrderWhatsApp('${escapedOrderId}')" class="order-btn-icon order-btn-wa">
                        <i class="fa-brands fa-whatsapp" style="font-size:1rem;"></i> WhatsApp Customer
                    </button>
                    <button type="button" onclick="copyCustomerAddress('${escapedOrderId}')" class="order-btn-icon">
                        <i class="fa-regular fa-copy"></i> Copy Address
                    </button>
                    <button type="button" onclick="openInvoiceModal('${escapedOrderId}')" class="order-btn-icon">
                        <i class="fa-solid fa-print"></i> Packing Slip / Invoice
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// Update Order Fulfillment Status
async function updateOrderStatus(orderId, newStatus) {
    try {
        const res = await authFetch('/api/orders/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId, status: newStatus })
        });

        if (res.ok) {
            showToast(`Order #${orderId} fulfillment updated to ${newStatus}`, 'success');
            const target = allOrders.find(o => (o.orderId === orderId || o.id === orderId));
            if (target) {
                target.orderStatus = newStatus;
                target.status = newStatus;
            }
            updateStats();
        } else {
            const err = await res.json();
            showToast(err.message || 'Failed to update order status.', 'error');
        }
    } catch (err) {
        showToast('Error updating status.', 'error');
    }
}

// Update Payment Status
async function updatePaymentStatus(orderId, newPaymentStatus) {
    try {
        const res = await authFetch('/api/orders/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId, paymentStatus: newPaymentStatus })
        });

        if (res.ok) {
            showToast(`Order #${orderId} payment marked as ${newPaymentStatus}!`, 'success');
            const target = allOrders.find(o => (o.orderId === orderId || o.id === orderId));
            if (target) {
                target.paymentStatus = newPaymentStatus;
                if (['Completed', 'Verified'].includes(newPaymentStatus)) {
                    target.status = 'Verified';
                }
            }
            applyOrderFilters();
            updateStats();
        } else {
            const err = await res.json();
            showToast(err.message || 'Failed to update payment status.', 'error');
        }
    } catch (err) {
        showToast('Error updating payment status.', 'error');
    }
}

// Safe Order-based WhatsApp Trigger (prevents attribute XSS)
function openOrderWhatsApp(orderId) {
    const order = allOrders.find(o => (o.orderId === orderId || o.id === orderId));
    if (!order || !order.customer) {
        showToast('Customer contact information unavailable.', 'warning');
        return;
    }
    const name = order.customer.name || 'Customer';
    const phone = order.customer.phone || '';
    const status = order.orderStatus || order.status || 'Pending';
    openCustomerWhatsApp(name, phone, orderId, status);
}

// 1-Click WhatsApp Dispatch Helper
function openCustomerWhatsApp(name, phone, orderId, status) {
    if (!phone) {
        showToast('Customer phone number not available.', 'warning');
        return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    const intlPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const trackingUrl = `${window.location.origin}/#track`;
    const message = encodeURIComponent(
        `Hello ${name}! 👋 Greetings from BRAND CLOTHES.\n\nYour order #${orderId} is currently [${status}].\n\nYou can track live order status anytime here:\n${trackingUrl}\n\nThank you for choosing BRAND CLOTHES!`
    );
    window.open(`https://wa.me/${intlPhone}?text=${message}`, '_blank');
}

// 1-Click Copy Shipping Address formatted for Delhivery / Shiprocket / BlueDart
function copyCustomerAddress(orderId) {
    const order = allOrders.find(o => (o.orderId === orderId || o.id === orderId));
    if (!order || !order.customer) {
        showToast('Address details unavailable.', 'error');
        return;
    }
    const c = order.customer;
    const formatted = `${c.name || 'Customer'}\n${c.address || ''}\n${c.city || ''}, ${c.pincode || ''}\nPhone: ${c.phone || ''}`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(formatted).then(() => {
            showToast('Shipping address copied to clipboard!', 'success');
        });
    } else {
        showToast(`Address:\n${formatted}`, 'info');
    }
}

// 1-Click Export Orders to CSV
function exportOrdersToCSV() {
    if (!allOrders || allOrders.length === 0) {
        showToast('No orders available to export.', 'warning');
        return;
    }

    const headers = ['Order ID', 'Date', 'Customer Name', 'Phone', 'Address', 'City', 'Pincode', 'Items', 'Amount (INR)', 'Payment Method', 'Fulfillment Status', 'Payment Status', 'Payment / Ref ID'];
    const rows = allOrders.map(o => {
        const itemsSummary = (o.items || []).map(i => `${i.name} (Size:${i.size} Qty:${i.quantity})`).join(' | ');
        return [
            o.orderId || o.id,
            o.createdAt ? new Date(o.createdAt).toISOString() : '',
            `"${(o.customer?.name || '').replace(/"/g, '""')}"`,
            `"${(o.customer?.phone || '').replace(/"/g, '""')}"`,
            `"${(o.customer?.address || '').replace(/"/g, '""')}"`,
            `"${(o.customer?.city || '').replace(/"/g, '""')}"`,
            `"${(o.customer?.pincode || '').replace(/"/g, '""')}"`,
            `"${itemsSummary.replace(/"/g, '""')}"`,
            o.amount || 0,
            `"${(o.paymentMethod || 'Razorpay (Online Payment)').replace(/"/g, '""')}"`,
            o.orderStatus || o.status || 'Pending',
            o.paymentStatus || 'Pending',
            `"${(o.paymentId || '').replace(/"/g, '""')}"`
        ];
    });

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `brand_clothes_orders_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Orders exported to CSV successfully!', 'success');
}

// Packing Slip / Invoice Modal (Sanitized against Stored XSS)
function openInvoiceModal(orderId) {
    const order = allOrders.find(o => (o.orderId === orderId || o.id === orderId));
    if (!order) return;

    const area = document.getElementById('print-invoice-area');
    if (!area) return;

    const c = order.customer || {};
    const dateStr = order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-IN', {
        year: 'numeric', month: 'long', day: 'numeric'
    }) : 'N/A';

    area.innerHTML = `
        <div style="font-family: inherit; color:#0f172a; border:1px dashed #cbd5e1; padding:20px; border-radius:8px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #0f1115; padding-bottom:12px; margin-bottom:16px;">
                <div>
                    <h2 style="margin:0; font-size:1.5rem; letter-spacing:1px;">BRAND CLOTHES</h2>
                    <p style="margin:2px 0 0 0; font-size:0.75rem; color:#64748b;">Enterprise Streetwear Fashion</p>
                </div>
                <div style="text-align:right;">
                    <h3 style="margin:0; font-size:1rem; color:#e63946;">PACKING SLIP</h3>
                    <p style="margin:2px 0 0 0; font-size:0.8rem; font-weight:700;">#${escapeHtml(order.orderId || order.id)}</p>
                    <p style="margin:2px 0 0 0; font-size:0.75rem; color:#64748b;">Date: ${escapeHtml(dateStr)}</p>
                </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; font-size:0.85rem; margin-bottom:16px;">
                <div style="background:#f8fafc; padding:12px; border-radius:6px;">
                    <strong style="text-transform:uppercase; font-size:0.75rem; color:#64748b;">Ship To:</strong>
                    <p style="margin:4px 0 0 0; font-weight:700;">${escapeHtml(c.name || 'Customer')}</p>
                    <p style="margin:2px 0 0 0;">${escapeHtml(c.address || '')}</p>
                    <p style="margin:2px 0 0 0;">${escapeHtml(c.city || '')} - ${escapeHtml(c.pincode || '')}</p>
                    <p style="margin:4px 0 0 0; font-weight:600;">Phone: ${escapeHtml(c.phone || '')}</p>
                </div>
                <div style="background:#f8fafc; padding:12px; border-radius:6px;">
                    <strong style="text-transform:uppercase; font-size:0.75rem; color:#64748b;">Payment Details:</strong>
                    <p style="margin:4px 0 0 0;">Status: <strong>${['completed', 'paid'].includes((order.paymentStatus || '').toLowerCase()) ? 'Verified • Payment Completed' : ((order.paymentMethod || '').toLowerCase().includes('cod') ? 'Pending (Cash to be Collected)' : escapeHtml(order.paymentStatus || 'Pending Payment'))}</strong></p>
                    <p style="margin:2px 0 0 0;">Method: ${escapeHtml((order.paymentMethod || 'UPI').toUpperCase())}</p>
                    <p style="margin:2px 0 0 0; font-size:0.75rem;">Txn/Ref: ${escapeHtml(order.paymentId || 'N/A')}</p>
                </div>
            </div>

            <table style="width:100%; border-collapse:collapse; font-size:0.85rem; margin-bottom:16px;">
                <thead>
                    <tr style="background:#f1f5f9; border-bottom:1px solid #e2e8f0; text-align:left;">
                        <th style="padding:8px;">Item Description</th>
                        <th style="padding:8px; text-align:center;">Size</th>
                        <th style="padding:8px; text-align:center;">Qty</th>
                        <th style="padding:8px; text-align:right;">Amount</th>
                    </tr>
                </thead>
                <tbody>
                    ${(order.items || []).map(i => `
                        <tr style="border-bottom:1px solid #f1f5f9;">
                            <td style="padding:8px;">${escapeHtml(i.name)}</td>
                            <td style="padding:8px; text-align:center;">${escapeHtml(i.size)}</td>
                            <td style="padding:8px; text-align:center;">${escapeHtml(i.quantity)}</td>
                            <td style="padding:8px; text-align:right;">₹${escapeHtml(Number(i.price || 0) * Number(i.quantity || 1))}</td>
                        </tr>
                    `).join('')}
                </tbody>
                <tfoot>
                    <tr>
                        <td colspan="3" style="padding:10px 8px; text-align:right; font-weight:800;">Grand Total:</td>
                        <td style="padding:10px 8px; text-align:right; font-weight:800; font-size:1.1rem; color:#15803d;">₹${escapeHtml(order.amount)}</td>
                    </tr>
                </tfoot>
            </table>

            <p style="font-size:0.75rem; color:#64748b; text-align:center; margin-top:20px;">
                Thank you for shopping with BRAND CLOTHES! For customer support, WhatsApp us at +91 9272433714.
            </p>
        </div>
    `;

    const modal = document.getElementById('order-invoice-modal');
    if (modal) modal.style.display = 'flex';
}

function closeInvoiceModal() {
    const modal = document.getElementById('order-invoice-modal');
    if (modal) modal.style.display = 'none';
}

// 1-Page PDF Print Engine for Admin
function printAdminInvoice() {
    const printableArea = document.getElementById('print-invoice-area');
    if (!printableArea) {
        window.print();
        return;
    }

    const oldFrame = document.getElementById('admin-invoice-print-frame');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'admin-invoice-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Packing_Slip_BRAND_CLOTHES</title>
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
        }
        .single-page-sheet {
            width: 100% !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
        }
    </style>
</head>
<body>
    <div class="single-page-sheet">
        ${printableArea.innerHTML}
    </div>
</body>
</html>`);
    doc.close();

    setTimeout(() => {
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } catch (err) {
            window.print();
        }
    }, 250);
}

// ================= CUSTOMERS DIRECTORY =================
function renderCustomerDirectory() {
    const tbody = document.getElementById('customers-table-body');
    if (!tbody) return;

    if (!allOrders || allOrders.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:30px; color:var(--text-muted);">No customer records found.</td></tr>';
        return;
    }

    // Aggregate by phone number
    const map = new Map();
    allOrders.forEach(o => {
        const phone = o.customer?.phone;
        if (!phone) return;
        if (!map.has(phone)) {
            map.set(phone, {
                name: o.customer.name || 'Customer',
                phone: phone,
                city: o.customer.city || '',
                pincode: o.customer.pincode || '',
                ordersCount: 0,
                totalSpend: 0,
                lastOrderDate: o.createdAt
            });
        }
        const c = map.get(phone);
        c.ordersCount++;
        c.totalSpend += Number(o.amount || 0);
        if (new Date(o.createdAt) > new Date(c.lastOrderDate)) {
            c.lastOrderDate = o.createdAt;
        }
    });

    const customers = Array.from(map.values()).sort((a, b) => b.totalSpend - a.totalSpend);

    tbody.innerHTML = customers.map(c => {
        const cleanPhone = c.phone.replace(/\D/g, '');
        const intlPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
        const lastDate = c.lastOrderDate ? new Date(c.lastOrderDate).toLocaleDateString() : 'N/A';

        return `
            <tr>
                <td><strong>${escapeHtml(c.name)}</strong></td>
                <td><a href="tel:${escapeHtml(cleanPhone)}" style="color:var(--accent); font-weight:600;">${escapeHtml(c.phone)}</a></td>
                <td>${escapeHtml(c.city || 'N/A')} ${c.pincode ? `(${escapeHtml(c.pincode)})` : ''}</td>
                <td><span style="background:#e0f2fe; color:#0369a1; padding:3px 10px; border-radius:12px; font-weight:700; font-size:0.75rem;">${escapeHtml(c.ordersCount)} Orders</span></td>
                <td><strong style="color:#15803d; font-size:0.95rem;">₹${escapeHtml(c.totalSpend.toLocaleString('en-IN'))}</strong></td>
                <td>
                    <a href="https://wa.me/${escapeHtml(intlPhone)}?text=${encodeURIComponent(`Hello ${c.name}! Thank you for being a valued BRAND CLOTHES customer.`)}" target="_blank" class="order-btn-icon order-btn-wa" style="font-size:0.75rem; padding:4px 10px;">
                        <i class="fa-brands fa-whatsapp"></i> Chat
                    </a>
                </td>
            </tr>
        `;
    }).join('');
}

// ================= INVENTORY MANAGEMENT =================
async function loadAdminProducts() {
    const container = document.getElementById('admin-product-list');
    if (container) {
        container.innerHTML = '<p style="color:var(--text-muted); padding:15px 0;"><i class="fa-solid fa-spinner fa-spin"></i> Refreshing inventory...</p>';
    }

    try {
        const res = await fetch('/api/products');
        allAdminProducts = await res.json();
        renderAdminProducts(allAdminProducts);
        updateStats();
    } catch (err) {
        console.error('Error loading products:', err);
    }
}

function renderAdminProducts(products) {
    const container = document.getElementById('admin-product-list');
    if (!container) return;

    if (!products || products.length === 0) {
        container.innerHTML = '<p style="color:var(--text-muted); padding:20px 0;">No products in inventory yet.</p>';
        return;
    }

    container.innerHTML = products.map(p => {
        const pid = escapeHtml(p._id || p.id);
        const img = p.image || 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=150&q=80';
        const escapedName = escapeHtml(p.name);
        const escapedCategory = escapeHtml(p.category);
        const escapedBadge = p.stockBadge ? escapeHtml(p.stockBadge) : '';

        return `
            <div class="admin-product-row" style="display: flex; align-items: center; justify-content: space-between; border: 1px solid var(--border); padding: 12px 16px; margin-bottom: 10px; border-radius: var(--radius-sm); background: #fff; gap: 14px; flex-wrap: wrap;">
                <div style="display: flex; align-items: center; gap: 14px; flex: 1; min-width: 200px;">
                    <img src="${escapeHtml(img)}" alt="${escapedName}" style="width: 56px; height: 56px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border);">
                    <div>
                        <h4 style="margin: 0; font-size: 0.95rem; font-weight: 700;">${escapedName}</h4>
                        <p style="margin: 2px 0 0 0; font-size: 0.85rem; color: var(--text-muted);">
                            <strong>₹${escapeHtml(p.price)}</strong> | Category: <span style="text-transform:capitalize;">${escapedCategory}</span>
                            ${escapedBadge ? ` | <span class="status-pill status-pending" style="font-size:0.72rem; padding:2px 8px;">${escapedBadge}</span>` : ''}
                        </p>
                    </div>
                </div>
                <div style="display: flex; gap: 8px;">
                    <button type="button" onclick="editProduct('${pid}')" class="btn-secondary" style="padding: 7px 14px; font-size: 0.82rem;">
                        <i class="fa-solid fa-pen"></i> Edit
                    </button>
                    <button type="button" onclick="deleteProduct('${pid}')" class="btn-primary" style="padding: 7px 14px; font-size: 0.82rem; background:#ef4444;">
                        <i class="fa-solid fa-trash"></i> Delete
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// Media Upload Instant Preview Helper
function previewUploadMedia(input, type) {
    if (input.files && input.files[0]) {
        const file = input.files[0];
        const reader = new FileReader();
        reader.onload = (e) => {
            if (type === 'img') {
                const box = document.getElementById('image-preview-box');
                const elem = document.getElementById('image-preview-elem');
                if (box && elem) {
                    elem.src = e.target.result;
                    box.style.display = 'block';
                }
            } else if (type === 'video') {
                const box = document.getElementById('video-preview-box');
                const elem = document.getElementById('video-preview-elem');
                if (box && elem) {
                    elem.src = e.target.result;
                    box.style.display = 'block';
                }
            }
        };
        reader.readAsDataURL(file);
    }
}

async function handleProductFormSubmit(e) {
    e.preventDefault();
    const productForm = document.getElementById('product-form');
    const formData = new FormData(productForm);
    const editId = document.getElementById('edit-product-id').value;
    const submitBtn = document.getElementById('product-submit-btn');

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

    const url = editId ? `/api/products/${editId}` : '/api/products';
    const method = editId ? 'PUT' : 'POST';

    try {
        const res = await authFetch(url, {
            method: method,
            body: formData
        });

        const json = await res.json();

        if (res.ok && json.success) {
            showToast(editId ? 'Product updated successfully!' : 'Product added to inventory!', 'success');
            resetProductForm();
            loadAdminProducts();
        } else {
            showToast(json.message || 'Failed to save product.', 'error');
        }
    } catch (err) {
        showToast(err.message || 'Error processing request.', 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Save Product';
    }
}

function editProduct(id) {
    const product = allAdminProducts.find(p => (p._id === id || p.id === id));
    if (!product) return;

    document.getElementById('edit-product-id').value = product._id || product.id;
    document.getElementById('prod-name').value = product.name;
    document.getElementById('prod-price').value = product.price;
    document.getElementById('prod-category').value = (product.category || 't-shirts').toLowerCase();
    document.getElementById('prod-badge').value = product.stockBadge || '';
    document.getElementById('prod-desc').value = product.description || '';

    document.getElementById('product-form-title').innerText = 'Edit Apparel Product';
    document.getElementById('product-submit-btn').innerHTML = '<i class="fa-solid fa-check"></i> Update Product';
    document.getElementById('cancel-edit-btn').style.display = 'inline-flex';

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetProductForm() {
    const form = document.getElementById('product-form');
    if (form) form.reset();

    const imgBox = document.getElementById('image-preview-box');
    if (imgBox) imgBox.style.display = 'none';
    const vidBox = document.getElementById('video-preview-box');
    if (vidBox) vidBox.style.display = 'none';

    document.getElementById('edit-product-id').value = '';
    document.getElementById('product-form-title').innerText = 'Add New Apparel Item';
    document.getElementById('product-submit-btn').innerHTML = '<i class="fa-solid fa-plus"></i> Save Product';
    document.getElementById('cancel-edit-btn').style.display = 'none';
}

async function deleteProduct(id) {
    if (!confirm('Are you sure you want to permanently delete this product?')) return;

    try {
        const res = await authFetch(`/api/products/${id}`, {
            method: 'DELETE'
        });

        const json = await res.json();

        if (res.ok && json.success) {
            showToast('Product deleted from inventory', 'info');
            loadAdminProducts();
        } else {
            showToast(json.message || 'Failed to delete product', 'error');
        }
    } catch (err) {
        showToast('Error deleting product', 'error');
    }
}

// Settings Info Loader
async function loadSettingsInfo() {
    try {
        const res = await fetch('/api/payment/config');
        const json = await res.json();
        if (res.ok && json.success && json.data) {
            const upiElem = document.getElementById('settings-upi-id');
            if (upiElem) upiElem.innerText = json.data.upiId || 'sujalbhalerao71@okhdfcbank';
            const payeeElem = document.getElementById('settings-payee-name');
            if (payeeElem) payeeElem.innerText = json.data.payeeName || 'BRAND CLOTHES';
            const rzpStatus = document.getElementById('settings-razorpay-status');
            if (rzpStatus) {
                if (json.data.isRazorpayConfigured) {
                    rzpStatus.className = 'status-pill status-delivered';
                    rzpStatus.innerText = 'Live Gateway Active';
                } else {
                    rzpStatus.className = 'status-pill status-pending';
                    rzpStatus.innerText = 'Simulated / Standby';
                }
            }
        }
    } catch (e) {}
}

// ==========================================
// RETURNS & REFUNDS ENTERPRISE MANAGEMENT
// ==========================================

let allReturns = [];
let currentReturnFilter = 'all';
let currentReturnSearch = '';

async function fetchReturns() {
    try {
        const [returnsRes, statsRes] = await Promise.all([
            authFetch('/api/admin/returns'),
            authFetch('/api/admin/returns/stats')
        ]);

        if (returnsRes.ok) {
            const data = await returnsRes.json();
            allReturns = data.data || [];
            renderReturnsTable();
        }

        if (statsRes.ok) {
            const statsData = await statsRes.json();
            updateReturnStats(statsData.data || {});
        }
    } catch (err) {
        console.error('Failed to fetch returns:', err);
    }
}

function updateReturnStats(stats) {
    const totalEl = document.getElementById('returns-stat-total');
    const pendingEl = document.getElementById('returns-stat-pending');
    const approvedEl = document.getElementById('returns-stat-approved');
    const rejectedEl = document.getElementById('returns-stat-rejected');
    const procEl = document.getElementById('returns-stat-processing');
    const compEl = document.getElementById('returns-stat-completed');
    const tabCountEl = document.getElementById('returns-tab-count');

    if (totalEl) totalEl.innerText = stats.total || 0;
    if (pendingEl) pendingEl.innerText = stats.pending || 0;
    if (approvedEl) approvedEl.innerText = stats.approved || 0;
    if (rejectedEl) rejectedEl.innerText = stats.rejected || 0;
    if (procEl) procEl.innerText = stats.processing || 0;
    if (compEl) compEl.innerText = stats.completed || 0;
    if (tabCountEl) tabCountEl.innerText = stats.pending || 0;
}

function setReturnFilter(filter, btn) {
    currentReturnFilter = filter;
    const parent = btn.parentElement;
    if (parent) {
        parent.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
    }
    renderReturnsTable();
}

function filterReturnsLive() {
    const searchInput = document.getElementById('returns-search-input');
    currentReturnSearch = searchInput ? searchInput.value.toLowerCase().trim() : '';
    renderReturnsTable();
}

function renderReturnsTable() {
    const tbody = document.getElementById('returns-table-body');
    if (!tbody) return;

    let filtered = allReturns.slice();

    // 1. Status Filter
    if (currentReturnFilter !== 'all') {
        filtered = filtered.filter(r => {
            const st = (r.status || '').toLowerCase();
            if (currentReturnFilter === 'pending') return st === 'return requested' || st === 'under review';
            if (currentReturnFilter === 'approved') return st === 'approved';
            if (currentReturnFilter === 'received') return st === 'return pickup pending' || st === 'item received';
            if (currentReturnFilter === 'processing') return st === 'refund processing';
            if (currentReturnFilter === 'completed') return st === 'refund completed';
            if (currentReturnFilter === 'rejected') return st === 'rejected' || st === 'return cancelled';
            return true;
        });
    }

    // 2. Search Filter
    if (currentReturnSearch) {
        filtered = filtered.filter(r => {
            const retId = (r.returnId || '').toLowerCase();
            const ordId = (r.orderId || '').toLowerCase();
            const name = (r.customer?.name || '').toLowerCase();
            const phone = (r.customer?.phone || '').toLowerCase();
            const reason = (r.returnReason || '').toLowerCase();
            return retId.includes(currentReturnSearch) ||
                   ordId.includes(currentReturnSearch) ||
                   name.includes(currentReturnSearch) ||
                   phone.includes(currentReturnSearch) ||
                   reason.includes(currentReturnSearch);
        });
    }

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="12" style="text-align: center; color: var(--text-muted); padding: 35px 20px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 1.8rem; margin-bottom: 8px; display:block; opacity: 0.5;"></i>
                    No return requests matching your filter criteria.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(ret => {
        const retId = ret.returnId || 'RET';
        const ordId = ret.orderId || 'ORD';
        const custName = ret.customer?.name || 'Customer';
        const custPhone = ret.customer?.phone || '';
        const items = ret.items || [];
        const itemSummary = items.map(i => `${escapeHtml(i.name)} (${i.quantity}x, ${i.size || 'M'})`).join(', ');
        const totalQty = items.reduce((acc, i) => acc + (i.quantity || 1), 0);
        const dateStr = ret.createdAt 
            ? new Date(ret.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
            : 'Recent';

        const pStatus = ret.originalPayment?.paymentStatus || 'Verified';
        const pMethod = ret.originalPayment?.method || 'Razorpay';
        const refundAmt = Number(ret.refund?.amount || 0).toFixed(2);
        const status = ret.status || 'Return Requested';

        // Status badge styling
        let badgeColor = '#d97706';
        let badgeBg = '#fffbeb';
        if (status === 'Approved') { badgeColor = '#059669'; badgeBg = '#ecfdf5'; }
        else if (status === 'Item Received' || status === 'Return Pickup Pending') { badgeColor = '#2563eb'; badgeBg = '#eff6ff'; }
        else if (status === 'Refund Processing') { badgeColor = '#7c3aed'; badgeBg = '#f5f3ff'; }
        else if (status === 'Refund Completed') { badgeColor = '#16a34a'; badgeBg = '#f0fdf4'; }
        else if (status === 'Rejected' || status === 'Return Cancelled') { badgeColor = '#dc2626'; badgeBg = '#fef2f2'; }

        // Action Buttons logic
        const canApprove = status === 'Return Requested' || status === 'Under Review';
        const canReject = !['Rejected', 'Return Cancelled', 'Refund Completed'].includes(status);
        const canUpdateStatus = !['Rejected', 'Return Cancelled', 'Refund Completed'].includes(status);
        const canRefund = (status === 'Approved' || status === 'Item Received' || status === 'Return Pickup Pending' || status === 'Refund Processing') && 
                          ret.refund?.status !== 'Completed';
        const isRefundDone = ret.refund?.status === 'Completed';

        return `
            <tr>
                <td style="font-family: monospace; font-weight: 700; font-size: 0.85rem;">
                    <a href="javascript:void(0)" onclick="openAdminReturnDetails('${retId}')" style="color:var(--primary); text-decoration:underline;">
                        ${retId}
                    </a>
                </td>
                <td style="font-family: monospace; font-size: 0.82rem;">${ordId}</td>
                <td><strong>${escapeHtml(custName)}</strong></td>
                <td style="font-size: 0.82rem;">
                    <a href="https://wa.me/91${custPhone.replace(/\D/g, '').slice(-10)}" target="_blank" style="color:#059669; text-decoration:none;" title="Chat on WhatsApp">
                        <i class="fa-brands fa-whatsapp"></i> ${escapeHtml(custPhone)}
                    </a>
                </td>
                <td style="max-width: 180px; font-size: 0.82rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(itemSummary)}">
                    ${escapeHtml(itemSummary || 'Item')}
                </td>
                <td style="font-size: 0.82rem; text-align: center;"><strong>${totalQty}</strong></td>
                <td style="font-size: 0.82rem; max-width: 140px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(ret.returnReason)}">
                    ${escapeHtml(ret.returnReason)}
                </td>
                <td style="font-size: 0.8rem; color: var(--text-muted);">${dateStr}</td>
                <td>
                    <span class="status-pill ${pStatus.toLowerCase() === 'verified' || pStatus.toLowerCase() === 'completed' || pStatus.toLowerCase() === 'paid' ? 'status-delivered' : 'status-pending'}" style="font-size:0.72rem; padding: 2px 7px;">
                        ${escapeHtml(pStatus)}
                    </span>
                </td>
                <td style="font-size: 0.78rem;">${escapeHtml(pMethod)}</td>
                <td style="font-weight: 700; color: #166534; font-size: 0.88rem;">₹${refundAmt}</td>
                <td>
                    <span style="display:inline-block; font-size: 0.74rem; font-weight: 700; color: ${badgeColor}; background: ${badgeBg}; border: 1px solid ${badgeColor}33; padding: 3px 8px; border-radius: 999px;">
                        ${escapeHtml(status)}
                    </span>
                </td>
                <td>
                    <div style="display: flex; gap: 5px; flex-wrap: wrap;">
                        <button type="button" class="btn-secondary btn-sm" onclick="openAdminReturnDetails('${retId}')" title="View Complete Dossier & Audit Log" style="padding: 4px 8px; font-size: 0.76rem;">
                            <i class="fa-solid fa-eye"></i> Details
                        </button>

                        ${canApprove ? `
                            <button type="button" class="btn-primary btn-sm" onclick="promptApproveReturn('${retId}')" title="Approve Return Request" style="background: #059669; border-color: #059669; padding: 4px 8px; font-size: 0.76rem;">
                                <i class="fa-solid fa-check"></i> Approve
                            </button>
                        ` : ''}

                        ${canReject ? `
                            <button type="button" class="btn-secondary btn-sm" onclick="promptRejectReturn('${retId}')" title="Reject Return Request" style="color: #dc2626; border-color: #dc2626; padding: 4px 8px; font-size: 0.76rem;">
                                <i class="fa-solid fa-ban"></i> Reject
                            </button>
                        ` : ''}

                        ${canUpdateStatus ? `
                            <button type="button" class="btn-secondary btn-sm" onclick="openAdminStatusModal('${retId}')" title="Update Pickup or Warehouse Receipt" style="padding: 4px 8px; font-size: 0.76rem;">
                                <i class="fa-solid fa-truck-ramp-box"></i> Status
                            </button>
                        ` : ''}

                        ${canRefund ? `
                            <button type="button" class="btn-primary btn-sm" onclick="promptProcessRefund('${retId}')" title="Execute Real Refund Payout" style="background: #16a34a; border-color: #16a34a; padding: 4px 8px; font-size: 0.76rem;">
                                <i class="fa-solid fa-money-bill-transfer"></i> Refund
                            </button>
                        ` : ''}

                        ${isRefundDone ? `
                            <span style="font-size: 0.74rem; color: #16a34a; font-weight: 700; padding: 4px 6px; display: inline-flex; align-items: center; gap: 3px;">
                                <i class="fa-solid fa-check-double"></i> Refunded
                            </span>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// 1. View Return Dossier Modal
async function openAdminReturnDetails(returnId) {
    const modal = document.getElementById('admin-return-details-modal');
    const content = document.getElementById('admin-return-details-content');
    if (!modal || !content) return;

    modal.style.display = 'flex';
    content.innerHTML = `<p style="text-align:center; color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> Loading return record...</p>`;

    try {
        const res = await authFetch(`/api/admin/returns/${returnId}`);
        const data = await res.json();

        if (res.ok && data.success && data.data) {
            const ret = data.data;
            const items = ret.items || [];
            const history = ret.statusHistory || [];
            const notifications = ret.notificationHistory || [];
            const proof = ret.proofImages && ret.proofImages.length > 0 ? ret.proofImages[0] : null;

            content.innerHTML = `
                <!-- Header Banner -->
                <div style="background: #f8fafc; border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 16px; margin-bottom: 18px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        <div>
                            <span style="font-family: monospace; font-size: 1.1rem; font-weight: 800; color:var(--primary);">${ret.returnId}</span>
                            <div style="font-size: 0.85rem; color:var(--text-muted); margin-top: 3px;">
                                Linked Order: <strong>#${ret.orderId}</strong> &nbsp;|&nbsp; Placed on: ${new Date(ret.createdAt).toLocaleString('en-IN')}
                            </div>
                        </div>
                        <div>
                            <span class="status-pill status-delivered" style="font-size: 0.85rem; font-weight: 700; padding: 4px 12px;">
                                ${escapeHtml(ret.status)}
                            </span>
                        </div>
                    </div>
                </div>

                <!-- 2-Column Info Grid -->
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-bottom: 18px;">
                    <!-- Customer Details -->
                    <div style="border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; background: #fff;">
                        <h5 style="margin: 0 0 10px 0; font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted);">
                            <i class="fa-solid fa-user"></i> Customer Profile
                        </h5>
                        <p style="margin: 0 0 4px 0; font-size: 0.92rem;"><strong>Name:</strong> ${escapeHtml(ret.customer?.name || 'N/A')}</p>
                        <p style="margin: 0 0 4px 0; font-size: 0.88rem;"><strong>Phone:</strong> +91 ${escapeHtml(ret.customer?.phone || '')}</p>
                        <p style="margin: 0 0 4px 0; font-size: 0.85rem;"><strong>Email:</strong> ${escapeHtml(ret.customer?.email || 'N/A')}</p>
                        <p style="margin: 0; font-size: 0.82rem; color: var(--text-muted);"><strong>Address:</strong> ${escapeHtml(ret.customer?.address || 'N/A')}</p>
                    </div>

                    <!-- Payment & Financial Snapshot -->
                    <div style="border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; background: #fff;">
                        <h5 style="margin: 0 0 10px 0; font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted);">
                            <i class="fa-solid fa-receipt"></i> Payment & Refund Snapshot
                        </h5>
                        <p style="margin: 0 0 4px 0; font-size: 0.88rem;"><strong>Payment Method:</strong> ${escapeHtml(ret.originalPayment?.method || 'Razorpay')}</p>
                        <p style="margin: 0 0 4px 0; font-size: 0.88rem;"><strong>Payment Status:</strong> ${escapeHtml(ret.originalPayment?.paymentStatus || 'Verified')}</p>
                        <p style="margin: 0 0 4px 0; font-size: 0.85rem; font-family: monospace;"><strong>Gateway Payment ID:</strong> ${escapeHtml(ret.originalPayment?.paymentId || 'N/A')}</p>
                        <div style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--border); display:flex; justify-content:space-between; align-items:center;">
                            <span style="font-weight: 600; font-size: 0.88rem;">Calculated Refund:</span>
                            <strong style="color: #166534; font-size: 1.15rem;">₹${Number(ret.refund?.amount || 0).toFixed(2)}</strong>
                        </div>
                        ${ret.refund?.providerRefundId ? `<div style="font-size: 0.8rem; color: #166534; font-family: monospace; margin-top: 4px;">Provider Ref: ${escapeHtml(ret.refund.providerRefundId)} (${escapeHtml(ret.refund.status)})</div>` : ''}
                    </div>
                </div>

                <!-- Return Reason & Items -->
                <div style="border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; background: #fff; margin-bottom: 18px;">
                    <h5 style="margin: 0 0 10px 0; font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted);">
                        <i class="fa-solid fa-shirt"></i> Returned Items & Justification
                    </h5>
                    <div style="background: #fffbeb; border: 1px solid #fef3c7; border-radius: 4px; padding: 10px; margin-bottom: 12px;">
                        <strong style="color: #92400e; font-size: 0.9rem;">Reason: ${escapeHtml(ret.returnReason)}</strong>
                        ${ret.customerComments ? `<p style="margin: 4px 0 0 0; font-size: 0.85rem; color: #78350f;">"${escapeHtml(ret.customerComments)}"</p>` : ''}
                    </div>

                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${items.map(it => `
                            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: #f8fafc; border: 1px solid var(--border); border-radius: 4px; font-size: 0.88rem;">
                                <span>${escapeHtml(it.name)} <strong>(Size: ${escapeHtml(it.size || 'M')}, Qty: ${it.quantity})</strong></span>
                                <strong>₹${Number(it.price * it.quantity).toFixed(2)}</strong>
                            </div>
                        `).join('')}
                    </div>

                    ${proof ? `
                        <div style="margin-top: 14px;">
                            <span style="font-size: 0.8rem; font-weight: 600; color: var(--text-muted); display: block; margin-bottom: 6px;">Customer Uploaded Photo Proof:</span>
                            <a href="${proof}" target="_blank">
                                <img src="${proof}" alt="Proof" style="max-height: 140px; border-radius: 6px; border: 1px solid var(--border); object-fit: cover;">
                            </a>
                        </div>
                    ` : ''}
                </div>

                <!-- Rejection Details if applicable -->
                ${ret.rejectionDetails?.reason ? `
                    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: var(--radius-sm); padding: 14px; margin-bottom: 18px; color: #991b1b;">
                        <h5 style="margin: 0 0 4px 0; font-size: 0.88rem;"><i class="fa-solid fa-ban"></i> Rejection Details</h5>
                        <p style="margin: 0 0 2px 0; font-size: 0.86rem;"><strong>Reason:</strong> ${escapeHtml(ret.rejectionDetails.reason)}</p>
                        <small style="font-size: 0.78rem; opacity: 0.8;">Rejected by ${escapeHtml(ret.rejectionDetails.rejectedBy || 'Admin')} on ${new Date(ret.rejectionDetails.rejectedAt).toLocaleString('en-IN')}</small>
                    </div>
                ` : ''}

                <!-- Status History Timeline -->
                <div style="border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; background: #fff; margin-bottom: 18px;">
                    <h5 style="margin: 0 0 10px 0; font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted);">
                        <i class="fa-solid fa-timeline"></i> Action & Status Audit Trail
                    </h5>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${history.map(h => `
                            <div style="border-left: 2px solid var(--accent); padding-left: 10px; font-size: 0.82rem;">
                                <strong>${escapeHtml(h.status)}</strong> <span style="color: var(--text-muted); font-size: 0.75rem;">(${escapeHtml(h.updatedBy || 'System')} &bull; ${new Date(h.updatedAt).toLocaleString('en-IN')})</span>
                                ${h.note ? `<div style="color: var(--text-muted); margin-top: 2px;">${escapeHtml(h.note)}</div>` : ''}
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- WhatsApp Notifications Log -->
                <div style="border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; background: #fff;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                        <h5 style="margin: 0; font-size: 0.85rem; text-transform: uppercase; color: var(--text-muted);">
                            <i class="fa-brands fa-whatsapp" style="color: #10b981;"></i> Automatic WhatsApp Notifications Log
                        </h5>
                        <button type="button" class="btn-secondary btn-sm" onclick="retryReturnNotification('${ret.returnId}', '${ret.status === 'Approved' ? 'RETURN_APPROVED' : 'RETURN_REQUEST_SUBMITTED'}')" style="font-size: 0.75rem; padding: 3px 8px;">
                            <i class="fa-solid fa-paper-plane"></i> Re-send Notification
                        </button>
                    </div>

                    ${notifications.length === 0 ? `
                        <p style="font-size: 0.82rem; color: var(--text-muted); margin: 0;">No automated notifications recorded yet.</p>
                    ` : `
                        <div style="display: flex; flex-direction: column; gap: 8px;">
                            ${notifications.map(n => `
                                <div style="background: #f8fafc; border: 1px solid var(--border); border-radius: 4px; padding: 8px 10px; font-size: 0.8rem;">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <strong>${escapeHtml(n.event)}</strong>
                                        <span class="status-pill ${n.status === 'sent' || n.status === 'delivered' ? 'status-delivered' : 'status-pending'}" style="font-size: 0.7rem; padding: 1px 6px;">
                                            ${escapeHtml(n.status)} (${escapeHtml(n.provider)})
                                        </span>
                                    </div>
                                    <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 3px;">
                                        Recipient: ${escapeHtml(n.recipient)} &bull; ${new Date(n.timestamp).toLocaleString('en-IN')}
                                    </div>
                                    ${n.error ? `<div style="color: #dc2626; font-size: 0.75rem; margin-top: 2px;"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(n.error)}</div>` : ''}
                                </div>
                            `).join('')}
                        </div>
                    `}
                </div>
            `;
        }
    } catch (err) {
        content.innerHTML = `<p style="text-align:center; color:#dc2626;">Error retrieving return details.</p>`;
    }
}

function closeAdminReturnDetailsModal() {
    const modal = document.getElementById('admin-return-details-modal');
    if (modal) modal.style.display = 'none';
}

// 2. Approve Return with Confirmation Dialog
async function promptApproveReturn(returnId) {
    const ret = allReturns.find(r => r.returnId === returnId);
    const custName = ret ? ret.customer?.name : 'Customer';

    const confirmed = confirm(`Are you sure you want to APPROVE the return request [${returnId}] for ${custName}?\n\nThis will update the customer's return status to "Approved" and send an official WhatsApp approval notification.`);
    if (!confirmed) return;

    try {
        const res = await authFetch(`/api/admin/returns/${returnId}/approve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                note: 'Approved by admin',
                nextStep: 'Doorstep pickup will be scheduled by our courier partner within 24-48 business hours.'
            })
        });

        const result = await res.json();
        if (res.ok && result.success) {
            showToast(`Return request #${returnId} has been successfully approved!`, 'success');
            fetchReturns();
        } else {
            showToast(result.message || 'Approval failed.', 'error');
        }
    } catch (e) {
        showToast('Network error during approval.', 'error');
    }
}

// 3. Reject Return Modal
function promptRejectReturn(returnId) {
    const modal = document.getElementById('admin-return-reject-modal');
    const idInput = document.getElementById('admin-reject-return-id');
    const reasonInput = document.getElementById('admin-reject-reason');

    if (!modal) return;
    if (idInput) idInput.value = returnId;
    if (reasonInput) reasonInput.value = '';

    modal.style.display = 'flex';
}

function closeAdminRejectModal() {
    const modal = document.getElementById('admin-return-reject-modal');
    if (modal) modal.style.display = 'none';
}

async function handleAdminRejectSubmit(event) {
    event.preventDefault();

    const returnId = document.getElementById('admin-reject-return-id')?.value;
    const reason = document.getElementById('admin-reject-reason')?.value.trim();
    const submitBtn = document.getElementById('btn-confirm-reject');

    if (!returnId || !reason) {
        showToast('A rejection reason is strictly required.', 'warning');
        return;
    }

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Rejecting...';
    }

    try {
        const res = await authFetch(`/api/admin/returns/${returnId}/reject`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason })
        });

        const result = await res.json();
        if (res.ok && result.success) {
            closeAdminRejectModal();
            showToast(`Return request #${returnId} has been rejected.`, 'info');
            fetchReturns();
        } else {
            showToast(result.message || 'Rejection failed.', 'error');
        }
    } catch (e) {
        showToast('Network error during rejection.', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-ban"></i> Confirm Rejection';
        }
    }
}

// 4. Update Status Modal
function openAdminStatusModal(returnId) {
    const modal = document.getElementById('admin-return-status-modal');
    const idInput = document.getElementById('admin-status-return-id');
    const courierInput = document.getElementById('admin-status-courier');
    const trackingInput = document.getElementById('admin-status-tracking');
    const notesInput = document.getElementById('admin-status-notes');

    if (!modal) return;
    if (idInput) idInput.value = returnId;
    if (courierInput) courierInput.value = '';
    if (trackingInput) trackingInput.value = '';
    if (notesInput) notesInput.value = '';

    modal.style.display = 'flex';
}

function closeAdminStatusModal() {
    const modal = document.getElementById('admin-return-status-modal');
    if (modal) modal.style.display = 'none';
}

async function handleAdminStatusSubmit(event) {
    event.preventDefault();

    const returnId = document.getElementById('admin-status-return-id')?.value;
    const status = document.getElementById('admin-status-select')?.value;
    const courierPartner = document.getElementById('admin-status-courier')?.value.trim();
    const trackingNumber = document.getElementById('admin-status-tracking')?.value.trim();
    const note = document.getElementById('admin-status-notes')?.value.trim();
    const submitBtn = document.getElementById('btn-confirm-status');

    if (!returnId || !status) return;

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';
    }

    try {
        const res = await authFetch(`/api/admin/returns/${returnId}/status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, courierPartner, trackingNumber, note })
        });

        const result = await res.json();
        if (res.ok && result.success) {
            closeAdminStatusModal();
            showToast(`Status updated to "${status}".`, 'success');
            fetchReturns();
        } else {
            showToast(result.message || 'Status update failed.', 'error');
        }
    } catch (e) {
        showToast('Network error updating status.', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Update Status';
        }
    }
}

// 5. Dedicated Process Refund Modal
function promptProcessRefund(returnId) {
    const ret = allReturns.find(r => r.returnId === returnId);
    if (!ret) return;

    const modal = document.getElementById('admin-return-refund-modal');
    const idInput = document.getElementById('admin-refund-return-id');
    const summaryBox = document.getElementById('admin-refund-summary-box');
    const manualFields = document.getElementById('admin-refund-manual-fields');
    const refInput = document.getElementById('admin-refund-reference');
    const notesInput = document.getElementById('admin-refund-notes');

    if (!modal) return;
    if (idInput) idInput.value = returnId;
    if (refInput) refInput.value = '';
    if (notesInput) notesInput.value = '';

    const pMethod = (ret.originalPayment?.method || '').toLowerCase();
    const isCod = pMethod.includes('cod') || pMethod.includes('cash on delivery') || pMethod.includes('manual');
    const paymentId = ret.originalPayment?.paymentId || '';
    const isRealRzpPayment = paymentId.startsWith('pay_');

    if (summaryBox) {
        summaryBox.innerHTML = `
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:0.86rem;">
                <span>Return Request:</span>
                <strong style="font-family:monospace;">${ret.returnId}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:0.86rem;">
                <span>Order ID:</span>
                <strong>#${ret.orderId}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:0.86rem;">
                <span>Customer:</span>
                <strong>${escapeHtml(ret.customer?.name || '')}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:0.86rem;">
                <span>Payment Method:</span>
                <strong>${escapeHtml(ret.originalPayment?.method || 'Razorpay')}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:0.86rem;">
                <span>Payment ID:</span>
                <span style="font-family:monospace;">${escapeHtml(paymentId || 'N/A')}</span>
            </div>
            <div style="display:flex; justify-content:space-between; border-top:1px solid var(--border); padding-top:8px; margin-top:8px; align-items:center;">
                <span style="font-weight:700; color:#166534;">Verified Refund Amount:</span>
                <strong style="font-size:1.25rem; color:#166534;">₹${Number(ret.refund?.amount || 0).toFixed(2)}</strong>
            </div>
        `;
    }

    // If COD or non-gateway payment, manual settlement confirmation is mandatory
    if (manualFields) {
        if (isCod || !isRealRzpPayment) {
            manualFields.style.display = 'block';
        } else {
            manualFields.style.display = 'none';
        }
    }

    modal.style.display = 'flex';
}

function closeAdminRefundModal() {
    const modal = document.getElementById('admin-return-refund-modal');
    if (modal) modal.style.display = 'none';
}

async function handleAdminRefundSubmit(event) {
    event.preventDefault();

    const returnId = document.getElementById('admin-refund-return-id')?.value;
    const manualReference = document.getElementById('admin-refund-reference')?.value.trim();
    const manualNotes = document.getElementById('admin-refund-notes')?.value.trim();
    const submitBtn = document.getElementById('btn-confirm-refund');

    if (!returnId) return;

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing Refund...';
    }

    try {
        const res = await authFetch(`/api/admin/returns/${returnId}/refund`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ manualReference, manualNotes })
        });

        const result = await res.json();
        if (res.ok && result.success) {
            closeAdminRefundModal();
            showToast(result.message || 'Refund successfully processed!', 'success');
            fetchReturns();
        } else {
            showToast(result.message || 'Refund execution failed.', 'error');
        }
    } catch (e) {
        showToast(e.message || 'Network error processing refund.', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-lock"></i> Authorize & Execute Refund';
        }
    }
}

// 6. Retry WhatsApp Notification
async function retryReturnNotification(returnId, eventName) {
    try {
        const res = await authFetch(`/api/admin/returns/${returnId}/notify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: eventName })
        });

        const result = await res.json();
        if (res.ok && result.success) {
            showToast('WhatsApp notification dispatched and recorded.', 'success');
            openAdminReturnDetails(returnId);
        } else {
            showToast('Failed to retry notification.', 'error');
        }
    } catch (e) {
        showToast('Error sending notification.', 'error');
    }
}

// Global Window Bindings for bulletproof event handling
window.handleAdminLogin = handleAdminLogin;
window.logoutAdmin = logoutAdmin;
window.switchAdminTab = switchAdminTab;
window.setOrderFilter = setOrderFilter;
window.filterOrdersLive = filterOrdersLive;
window.updateOrderStatus = updateOrderStatus;
window.updatePaymentStatus = updatePaymentStatus;
window.openCustomerWhatsApp = openCustomerWhatsApp;
window.copyCustomerAddress = copyCustomerAddress;
window.exportOrdersToCSV = exportOrdersToCSV;
window.openInvoiceModal = openInvoiceModal;
window.closeInvoiceModal = closeInvoiceModal;
window.fetchOrders = fetchOrders;
window.loadAdminProducts = loadAdminProducts;
window.previewUploadMedia = previewUploadMedia;
window.editProduct = editProduct;
window.resetProductForm = resetProductForm;
window.deleteProduct = deleteProduct;
window.renderCustomerDirectory = renderCustomerDirectory;
window.printAdminInvoice = printAdminInvoice;

// Returns Management Window Exports
window.fetchReturns = fetchReturns;
window.setReturnFilter = setReturnFilter;
window.filterReturnsLive = filterReturnsLive;
window.openAdminReturnDetails = openAdminReturnDetails;
window.closeAdminReturnDetailsModal = closeAdminReturnDetailsModal;
window.promptApproveReturn = promptApproveReturn;
window.promptRejectReturn = promptRejectReturn;
window.closeAdminRejectModal = closeAdminRejectModal;
window.handleAdminRejectSubmit = handleAdminRejectSubmit;
window.openAdminStatusModal = openAdminStatusModal;
window.closeAdminStatusModal = closeAdminStatusModal;
window.handleAdminStatusSubmit = handleAdminStatusSubmit;
window.promptProcessRefund = promptProcessRefund;
window.closeAdminRefundModal = closeAdminRefundModal;
window.handleAdminRefundSubmit = handleAdminRefundSubmit;
window.retryReturnNotification = retryReturnNotification;