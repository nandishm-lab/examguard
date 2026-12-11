const express = require('express');
const router = express.Router();
const {
  getOverview,
  getAllSubmissions,
  getSubmissionViolations,
  deleteSubmission,
  getAdminExams,
  addQuestionToExam,
} = require('../controllers/adminController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

router.use(protect, authorizeRoles('admin'));

router.get('/overview', getOverview);
router.get('/submissions', getAllSubmissions);
router.get('/submissions/:submissionId/violations', getSubmissionViolations);
router.delete('/submissions/:submissionId', deleteSubmission);
router.get('/exams', getAdminExams);
router.post('/exams/:examId/questions', addQuestionToExam);

module.exports = router;