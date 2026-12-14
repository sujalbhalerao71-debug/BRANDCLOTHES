const express = require('express');
const router = express.Router();
const returnController = require('../controllers/returnController');
const { requireAdminAuth } = require('../middleware/authMiddleware');

// All admin return endpoints require admin authentication
router.use(requireAdminAuth);

router.get('/', returnController.getAllReturns);
router.get('/stats', returnController.getReturnStats);
router.get('/:returnId', returnController.getReturnDetails);
router.post('/:returnId/approve', returnController.approveReturn);
router.post('/:returnId/reject', returnController.rejectReturn);
router.post('/:returnId/mark-received', (req, res, next) => {
    req.body.status = 'Item Received';
    returnController.updateStatus(req, res, next);
});
router.post('/:returnId/status', returnController.updateStatus);
router.post('/:returnId/refund', returnController.processRefund);
router.get('/:returnId/refund-status', returnController.getReturnDetails);
router.post('/:returnId/notify', returnController.retryNotification);

module.exports = router;

