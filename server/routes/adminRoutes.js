const express = require('express');
const router = express.Router();
const {
  getOverview,
  getAllSubmissions,
  getSubmissionViolations,
  deleteSubmission,
} = require('../controllers/adminController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

router.use(protect, authorizeRoles('admin'));

router.get('/overview', getOverview);
router.get('/submissions', getAllSubmissions);
router.get('/submissions/:submissionId/violations', getSubmissionViolations);
router.delete('/submissions/:submissionId', deleteSubmission);

module.exports = router;