const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const logger = require('../utils/logger');

// Ensure invoices directory exists in public/
const INVOICES_DIR = path.join(__dirname, '..', '..', 'public', 'invoices');
if (!fs.existsSync(INVOICES_DIR)) {
    fs.mkdirSync(INVOICES_DIR, { recursive: true });
}

/**
 * Format date in standard Indian locale style
 */
function formatDate(dateInput) {
    try {
        const d = dateInput ? new Date(dateInput) : new Date();
        return d.toLocaleDateString('en-IN', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch (e) {
        return new Date().toLocaleDateString('en-IN');
    }
}

const invoicePdfService = {
    /**
     * Generate 1-Page Official Tax Invoice PDF
     * Layout & styles exactly match Admin Panel / Customer Receipt Modal
     * @param {Object} order - Complete order object from dataService
     * @returns {Promise<{ filePath: string, publicUrl: string, buffer: Buffer }>}
     */
    async generateInvoicePdf(order) {
        return new Promise((resolve, reject) => {
            try {
                if (!order) {
                    throw new Error('Order data is required to generate Tax Invoice PDF');
                }

                const orderId = order.orderId || order.id || 'ORD-' + Date.now();
                const cleanOrderId = orderId.replace(/[^a-zA-Z0-9-_]/g, '');
                const fileName = `Tax_Invoice_${cleanOrderId}.pdf`;
                const filePath = path.join(INVOICES_DIR, fileName);
                const publicUrl = `/invoices/${fileName}`;

                // Create A4 PDF Document (Portrait: 595.28 x 841.89 points)
                const doc = new PDFDocument({
                    size: 'A4',
                    margin: 36, // 0.5 inch margins
                    info: {
                        Title: `Tax Invoice - ${orderId}`,
                        Author: 'BRAND CLOTHES',
                        Subject: `Official Tax Invoice & Order Receipt #${orderId}`,
                        Keywords: 'Tax Invoice, Brand Clothes, Receipt, Order'
                    }
                });

                const buffers = [];
                doc.on('data', chunk => buffers.push(chunk));

                // Pipe to file
                const fileWriteStream = fs.createWriteStream(filePath);
                doc.pipe(fileWriteStream);

                const c = order.customer || {};
                const items = Array.isArray(order.items) && order.items.length > 0 ? order.items : [
                    {
                        name: 'Streetwear Apparel Collection Order',
                        size: 'M',
                        quantity: 1,
                        price: order.amount || 0
                    }
                ];

                const pStatus = (order.paymentStatus || '').toLowerCase();
                const oStatus = (order.status || '').toLowerCase();
                const isPaid = ['completed', 'verified', 'paid'].includes(pStatus) || oStatus === 'verified';

                const rawNumeric = (order.orderId || order.id || order._id || '').replace(/[^0-9]/g, '');
                const invoiceNum = 'INV-' + (rawNumeric.length >= 8 ? rawNumeric.slice(-8) : String(Date.now()).slice(-8));
                const dateStr = formatDate(order.createdAt);
                const subtotal = Number(order.amount || 0);
                const gstRate = 0.12;
                const basePrice = subtotal / (1 + gstRate);
                const gstAmount = subtotal - basePrice;

                // Margins & Dimensions
                const left = 36;
                const top = 36;
                const contentWidth = 523; // 595 - 72

                // ================= 1. BRAND HEADER CARD =================
                // Background Card for Brand Header
                const brandCardY = top;
                const brandCardHeight = 84;
                doc.roundedRect(left, brandCardY, contentWidth, brandCardHeight, 6)
                    .fillAndStroke('#F8FAFC', '#E2E8F0');

                // Left Brand Details
                doc.font('Helvetica-Bold').fontSize(20).fillColor('#0F172A')
                    .text('BRAND', left + 16, brandCardY + 14, { continued: true });
                doc.fillColor('#E11D48')
                    .text('CLOTHES');

                doc.font('Helvetica').fontSize(9).fillColor('#475569')
                    .text('Luxury Streetwear & High-GSM Couture', left + 16, brandCardY + 40);

                doc.font('Helvetica').fontSize(7.5).fillColor('#64748B')
                    .text('GSTIN: 27AABCB1234F1Z8 | CIN: U74999MH2026PTC10987', left + 16, brandCardY + 56);

                // Right Status Badge & Metadata
                const badgeWidth = 140;
                const badgeHeight = 18;
                const badgeX = left + contentWidth - badgeWidth - 16;
                const badgeY = brandCardY + 12;

                if (isPaid) {
                    doc.roundedRect(badgeX, badgeY, badgeWidth, badgeHeight, 4)
                        .fillAndStroke('#DCFCE7', '#86EFAC');
                    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#15803D')
                        .text('TAX INVOICE • PAID', badgeX, badgeY + 4.5, { width: badgeWidth, align: 'center' });
                } else {
                    doc.roundedRect(badgeX, badgeY, badgeWidth, badgeHeight, 4)
                        .fillAndStroke('#FEF3C7', '#FDE68A');
                    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#92400E')
                        .text(`ORDER RECEIPT • ${order.paymentStatus || 'PENDING'}`, badgeX, badgeY + 4.5, { width: badgeWidth, align: 'center' });
                }

                // Metadata lines
                doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A')
                    .text('Invoice No: ', left + contentWidth - 180, brandCardY + 36, { width: 70, align: 'right' });
                doc.font('Helvetica').fontSize(8).fillColor('#334155')
                    .text(invoiceNum, left + contentWidth - 105, brandCardY + 36, { width: 90, align: 'left' });

                doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A')
                    .text('Date: ', left + contentWidth - 180, brandCardY + 48, { width: 70, align: 'right' });
                doc.font('Helvetica').fontSize(8).fillColor('#334155')
                    .text(dateStr, left + contentWidth - 105, brandCardY + 48, { width: 90, align: 'left' });

                doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A')
                    .text('Order ID: ', left + contentWidth - 180, brandCardY + 60, { width: 70, align: 'right' });
                doc.font('Helvetica').fontSize(8).fillColor('#334155')
                    .text(orderId, left + contentWidth - 105, brandCardY + 60, { width: 90, align: 'left' });

                // ================= 2. BILLED & PAYMENT DETAILS (2-COLUMN GRID) =================
                const partyY = brandCardY + brandCardHeight + 14;
                const partyHeight = 98;
                const colWidth = (contentWidth - 16) / 2;

                // Left Column Box: Billed & Shipped To
                doc.roundedRect(left, partyY, colWidth, partyHeight, 5)
                    .fillAndStroke('#F8FAFC', '#E2E8F0');

                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748B')
                    .text('BILLED & SHIPPED TO:', left + 14, partyY + 10);

                doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0F172A')
                    .text(c.name || 'Valued Customer', left + 14, partyY + 23);

                doc.font('Helvetica').fontSize(8.5).fillColor('#475569')
                    .text(c.address || 'Address on file', left + 14, partyY + 38, { width: colWidth - 28, height: 26, ellipsis: true });

                const cityPincode = `${c.city || ''}${c.city && c.pincode ? ' - ' : ''}${c.pincode || ''}`.trim();
                if (cityPincode) {
                    doc.font('Helvetica').fontSize(8.5).fillColor('#475569')
                        .text(cityPincode, left + 14, partyY + 58);
                }

                doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A')
                    .text(`Phone: ${c.phone || 'Phone on file'}`, left + 14, partyY + 76);

                // Right Column Box: Payment Details
                const rightColX = left + colWidth + 16;
                doc.roundedRect(rightColX, partyY, colWidth, partyHeight, 5)
                    .fillAndStroke('#F8FAFC', '#E2E8F0');

                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748B')
                    .text('PAYMENT DETAILS:', rightColX + 14, partyY + 10);

                const detailRow = (label, val, yOffset, isValBold = false, valColor = '#334155') => {
                    doc.font('Helvetica-Bold').fontSize(8).fillColor('#1E293B')
                        .text(label, rightColX + 14, partyY + yOffset, { width: 95 });
                    doc.font(isValBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(valColor)
                        .text(val, rightColX + 112, partyY + yOffset, { width: colWidth - 124, ellipsis: true });
                };

                detailRow('Method:', (order.paymentMethod || 'UPI').toUpperCase(), 26);
                detailRow('Ref / Txn ID:', order.paymentId || ('UPI-' + Date.now()), 42);
                detailRow(
                    'Payment Status:',
                    isPaid ? 'Verified • Completed' : (order.paymentStatus || 'Pending'),
                    58,
                    true,
                    isPaid ? '#15803D' : '#B45309'
                );
                detailRow('Fulfillment State:', order.orderStatus || order.status || 'Pending', 74);

                // ================= 3. ITEM DESCRIPTION TABLE =================
                const tableTop = partyY + partyHeight + 14;
                const headerHeight = 22;

                // Table Header background
                doc.rect(left, tableTop, contentWidth, headerHeight)
                    .fillAndStroke('#F8FAFC', '#E2E8F0');

                // Columns layout:
                // Desc: 245pt, Size: 60pt, Qty: 40pt, Rate: 85pt, Amount: 93pt
                const colDesc = left + 12;
                const colSize = left + 265;
                const colQty = left + 325;
                const colRate = left + 375;
                const colAmt = left + 450;

                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A')
                    .text('ITEM DESCRIPTION', colDesc, tableTop + 6)
                    .text('FIT/SIZE', colSize, tableTop + 6, { width: 50, align: 'center' })
                    .text('QTY', colQty, tableTop + 6, { width: 35, align: 'center' })
                    .text('RATE', colRate, tableTop + 6, { width: 65, align: 'right' })
                    .text('AMOUNT', colAmt, tableTop + 6, { width: 65, align: 'right' });

                // Render Table Rows
                let currentY = tableTop + headerHeight;
                const rowHeight = 32;

                items.forEach((item, index) => {
                    const isEven = index % 2 === 0;
                    doc.rect(left, currentY, contentWidth, rowHeight)
                        .fillAndStroke(isEven ? '#FFFFFF' : '#FAFAFA', '#E2E8F0');

                    // Item Name + HSN Subtitle
                    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A')
                        .text(item.name || 'Streetwear Apparel Item', colDesc, currentY + 5, { width: 245, ellipsis: true });
                    doc.font('Helvetica').fontSize(7).fillColor('#64748B')
                        .text('HSN: 61091000 | 100% Premium Cotton', colDesc, currentY + 17);

                    // Fit/Size Badge
                    const sizeBadgeWidth = 26;
                    const sizeBadgeHeight = 14;
                    const sizeBadgeX = colSize + 12;
                    doc.roundedRect(sizeBadgeX, currentY + 9, sizeBadgeWidth, sizeBadgeHeight, 3)
                        .fillAndStroke('#F1F5F9', '#CBD5E1');
                    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155')
                        .text(item.size || 'M', sizeBadgeX, currentY + 12, { width: sizeBadgeWidth, align: 'center' });

                    // Qty
                    const qty = item.quantity || 1;
                    doc.font('Helvetica').fontSize(8.5).fillColor('#1E293B')
                        .text(String(qty), colQty, currentY + 11, { width: 35, align: 'center' });

                    // Rate
                    const price = Number(item.price || 0);
                    doc.font('Helvetica').fontSize(8.5).fillColor('#1E293B')
                        .text(`Rs. ${price.toFixed(2)}`, colRate, currentY + 11, { width: 65, align: 'right' });

                    // Total Item Amount
                    const itemTotal = price * qty;
                    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A')
                        .text(`Rs. ${itemTotal.toFixed(2)}`, colAmt, currentY + 11, { width: 65, align: 'right' });

                    currentY += rowHeight;
                });

                // ================= 4. TOTALS & NOTES =================
                const totalsY = currentY + 14;
                const totalsBoxHeight = 84;
                const notesWidth = contentWidth * 0.52;
                const totalsWidth = contentWidth - notesWidth - 14;

                // Notes Box (Left)
                doc.roundedRect(left, totalsY, notesWidth, totalsBoxHeight, 5)
                    .fillAndStroke('#F8FAFC', '#E2E8F0');

                doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A')
                    .text('Terms & Conditions:', left + 14, totalsY + 10);
                doc.font('Helvetica').fontSize(7.5).fillColor('#64748B')
                    .text('• 7-day hassle-free replacement for sizing exchanges.', left + 14, totalsY + 24)
                    .text('• This is an authentic certified computer-generated e-tax invoice.', left + 14, totalsY + 38)
                    .text('• Luxury streetwear crafted with 280+ GSM French Terry cotton.', left + 14, totalsY + 52)
                    .text('• Customer Support & Inquiries: support@brandclothes.in', left + 14, totalsY + 66);

                // Totals Box (Right)
                const totalsX = left + notesWidth + 14;
                doc.roundedRect(totalsX, totalsY, totalsWidth, totalsBoxHeight, 5)
                    .fillAndStroke('#F8FAFC', '#E2E8F0');

                const totRow = (lbl, val, yOff, isBold = false, lblColor = '#475569', valColor = '#334155') => {
                    doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(lblColor)
                        .text(lbl, totalsX + 12, totalsY + yOff, { width: 110 });
                    doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(valColor)
                        .text(val, totalsX + totalsWidth - 100, totalsY + yOff, { width: 88, align: 'right' });
                };

                totRow('Taxable Value:', `Rs. ${basePrice.toFixed(2)}`, 10);
                totRow('Integrated GST (12%):', `Rs. ${gstAmount.toFixed(2)}`, 24);
                totRow('Shipping Charges:', 'FREE (Promo)', 38, true, '#475569', '#15803D');

                // Grand Total Divider
                doc.strokeColor('#0F172A').lineWidth(1.2)
                    .moveTo(totalsX + 12, totalsY + 54)
                    .lineTo(totalsX + totalsWidth - 12, totalsY + 54)
                    .stroke();

                doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A')
                    .text('Grand Total:', totalsX + 12, totalsY + 62);
                doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#15803D')
                    .text(`Rs. ${subtotal.toFixed(2)}`, totalsX + totalsWidth - 110, totalsY + 60, { width: 98, align: 'right' });

                // ================= 5. FOOTER =================
                const footerY = totalsY + totalsBoxHeight + 14;
                doc.strokeColor('#CBD5E1').lineWidth(0.8).dash(3, { space: 2 })
                    .moveTo(left, footerY)
                    .lineTo(left + contentWidth, footerY)
                    .stroke();
                doc.undash();

                doc.font('Helvetica').fontSize(7.5).fillColor('#64748B')
                    .text(
                        'This is an authorized, computer-generated single-page retail tax invoice. No physical signature required.',
                        left,
                        footerY + 8,
                        { width: contentWidth, align: 'center' }
                    );
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A')
                    .text(
                        'Thank you for shopping with BRAND CLOTHES! High-GSM luxury streetwear engineered for durability.',
                        left,
                        footerY + 20,
                        { width: contentWidth, align: 'center' }
                    );

                doc.end();

                fileWriteStream.on('finish', () => {
                    const finalBuffer = Buffer.concat(buffers);
                    logger.info(`Tax Invoice PDF generated successfully for Order #${orderId} -> ${filePath}`);
                    resolve({
                        filePath,
                        publicUrl,
                        buffer: finalBuffer
                    });
                });

                fileWriteStream.on('error', (err) => {
                    logger.error(`Error saving invoice PDF for ${orderId}:`, err);
                    reject(err);
                });

            } catch (err) {
                logger.error('Error generating Invoice PDF:', err);
                reject(err);
            }
        });
    },

    /**
     * Get path of existing invoice PDF or generate on-demand
     * @param {Object} order
     * @param {boolean} [forceRegenerate=false]
     */
    async getOrGenerateInvoicePdf(order, forceRegenerate = false) {
        const orderId = order.orderId || order.id || 'ORD';
        const cleanOrderId = orderId.replace(/[^a-zA-Z0-9-_]/g, '');
        const fileName = `Tax_Invoice_${cleanOrderId}.pdf`;
        const filePath = path.join(INVOICES_DIR, fileName);

        if (!forceRegenerate && fs.existsSync(filePath)) {
            return {
                filePath,
                publicUrl: `/invoices/${fileName}`,
                buffer: fs.readFileSync(filePath)
            };
        }

        return this.generateInvoicePdf(order);
    }
};

module.exports = invoicePdfService;
