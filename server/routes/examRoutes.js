const express = require('express');
const router = express.Router();
const {
  getExams,
  getExamById,
  createExam,
  startExam,
  autosaveAnswers,
  submitExam,
  logViolation,
} = require('../controllers/examController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

router.get('/', protect, getExams);
router.post('/', protect, authorizeRoles('admin'), createExam);
router.get('/:id', protect, getExamById);
router.post('/:id/start', protect, authorizeRoles('student'), startExam);
router.put('/:id/autosave', protect, authorizeRoles('student'), autosaveAnswers);
router.post('/:id/submit', protect, authorizeRoles('student'), submitExam);
router.post('/:id/violations', protect, authorizeRoles('student'), logViolation);

module.exports = router;