let allProducts = [];

document.addEventListener('DOMContentLoaded', () => {
    // Automatically show dashboard if unlocked via popup prompt
    if (sessionStorage.getItem('admin_unlocked') === 'true') {
        showDashboard();
    } else {
        const passcodeCard = document.getElementById('passcode-card');
        if (passcodeCard) passcodeCard.style.display = 'block';
    }

    const productForm = document.getElementById('product-form');
    if (productForm) {
        productForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const formData = new FormData(productForm);
            const editId = document.getElementById('edit-product-id').value;

            const url = editId ? `/api/products/${editId}` : '/api/products';
            const method = editId ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method: method,
                body: formData
            });

            if (res.ok) {
                alert(editId ? 'Product updated successfully!' : 'Product added successfully!');
                resetForm();
                loadAdminProducts();
            } else {
                alert('Failed to save product.');
            }
        });
    }
});

function unlockPortal() {
    const input = document.getElementById('dev-passcode-input')?.value;
    if (input === 'admin123') {
        sessionStorage.setItem('admin_unlocked', 'true');
        showDashboard();
    } else {
        alert('Incorrect Passcode!');
    }
}

function showDashboard() {
    const passcodeCard = document.getElementById('passcode-card');
    const dashboardSection = document.getElementById('dashboard-section');

    if (passcodeCard) passcodeCard.style.display = 'none';
    if (dashboardSection) dashboardSection.style.display = 'block';

    loadAdminProducts();
    fetchOrders();
}

async function loadAdminProducts() {
    try {
        const res = await fetch('/api/products');
        allProducts = await res.json();
        const container = document.getElementById('admin-product-list');

        if (!container) return;

        if (allProducts.length === 0) {
            container.innerHTML = '<p>No products in inventory.</p>';
            return;
        }

        container.innerHTML = allProducts.map(p => `
            <div class="admin-product-card" style="display: flex; align-items: center; justify-content: space-between; border: 1px solid #e5e7eb; padding: 12px; margin-bottom: 12px; border-radius: 6px; background: #fff;">
                <div style="display: flex; align-items: center; gap: 15px;">
                    <img src="${p.image || 'https://via.placeholder.com/60'}" alt="${p.name}" style="width: 60px; height: 60px; object-fit: cover; border-radius: 4px;">
                    <div>
                        <h4 style="margin: 0; font-size: 16px;">${p.name}</h4>
                        <p style="margin: 4px 0 0 0; color: #555;"><strong>₹${p.price}</strong> | Category: ${p.category}</p>
                    </div>
                </div>
                <div class="admin-actions" style="display: flex; gap: 8px;">
                    <button type="button" onclick="editProduct('${p._id}')" class="btn-secondary" style="padding: 6px 14px; cursor: pointer; border: 1px solid #ccc; background: #f9f9f9; border-radius: 4px;"><i class="fa-solid fa-pen"></i> Edit</button>
                    <button type="button" onclick="deleteProduct('${p._id}')" class="btn-primary" style="padding: 6px 14px; background: #e63946; color: white; border: none; border-radius: 4px; cursor: pointer;"><i class="fa-solid fa-trash"></i> Delete</button>
                </div>
            </div>
        `).join('');
    } catch (err) {
        console.error('Error loading products:', err);
    }
}

function editProduct(id) {
    const product = allProducts.find(p => p._id === id);
    if (!product) return;

    document.getElementById('edit-product-id').value = product._id;
    document.getElementById('prod-name').value = product.name;
    document.getElementById('prod-price').value = product.price;
    document.getElementById('prod-category').value = product.category.toLowerCase();
    document.getElementById('prod-badge').value = product.stockBadge || '';

    document.getElementById('form-title').innerText = 'Edit Apparel Product';
    document.getElementById('submit-btn').innerText = 'Update Product';
    document.getElementById('cancel-edit-btn').style.display = 'inline-block';

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetForm() {
    const productForm = document.getElementById('product-form');
    if (productForm) productForm.reset();
    
    document.getElementById('edit-product-id').value = '';
    document.getElementById('form-title').innerText = 'Add New Apparel Product';
    document.getElementById('submit-btn').innerText = 'Add Product';
    document.getElementById('cancel-edit-btn').style.display = 'none';
}

async function deleteProduct(id) {
    if (!confirm('Are you sure you want to delete this product?')) return;

    const res = await fetch(`/api/products/${id}`, {
        method: 'DELETE'
    });

    if (res.ok) {
        loadAdminProducts();
    } else {
        alert('Failed to delete product.');
    }
}

async function fetchOrders() {
    try {
        const res = await fetch('/api/orders');
        const orders = await res.json();
        const countElem = document.getElementById('orders-count');
        if (countElem) countElem.innerText = orders.length;
        renderAdminOrders(orders);
    } catch (err) {
        console.error('Error fetching orders:', err);
    }
}

// Fixed & Integrated renderAdminOrders Function
function renderAdminOrders(orders) {
    const container = document.getElementById('orders-list-container');
    if (!container) return;

    if (orders.length === 0) {
        container.innerHTML = '<p>No customer orders received yet.</p>';
        return;
    }

    container.innerHTML = orders.map(o => {
        const orderId = o.paymentId || o._id || o.id;
        const currentStatus = o.status || 'Pending';

        return `
            <div style="border: 1px solid #ddd; padding: 15px; margin-bottom: 12px; border-radius: 8px; background: #fff; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <p style="margin:0;"><strong>Order ID:</strong> ${orderId}</p>
                    <div>
                        <label><strong>Status: </strong></label>
                        <select onchange="updateOrderStatus('${orderId}', this.value)" style="padding: 5px 10px; border-radius: 4px; border: 1px solid #ccc; font-weight: bold;">
                            <option value="Pending" ${currentStatus === 'Pending' ? 'selected' : ''}>Pending</option>
                            <option value="Packed" ${currentStatus === 'Packed' ? 'selected' : ''}>Packed</option>
                            <option value="Shipped" ${currentStatus === 'Shipped' ? 'selected' : ''}>Shipped</option>
                            <option value="Delivered" ${currentStatus === 'Delivered' ? 'selected' : ''}>Delivered</option>
                        </select>
                    </div>
                </div>
                <p style="margin: 4px 0;"><strong>Customer:</strong> ${o.customer?.name || 'N/A'} (${o.customer?.phone || 'N/A'})</p>
                <p style="margin: 4px 0;"><strong>Address:</strong> ${o.customer?.address || ''}, ${o.customer?.city || ''} - ${o.customer?.pincode || ''}</p>
                <p style="margin: 4px 0; color: #28a745;"><strong>Amount Paid:</strong> ₹${o.amount}</p>
            </div>
        `;
    }).join('');
}

async function updateOrderStatus(orderId, newStatus) {
    try {
        const res = await fetch('/api/update-order-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId, status: newStatus })
        });
        
        if (res.ok) {
            alert(`Order status updated to: ${newStatus}`);
        } else {
            alert('Failed to update order status.');
        }
    } catch (err) {
        console.error('Error updating status:', err);
    }
}