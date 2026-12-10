const User = require('../models/User');
const Exam = require('../models/Exam');
const Submission = require('../models/Submission');
const ViolationLog = require('../models/ViolationLog');

// @desc    Get high-level proctoring dashboard stats (Admin only)
// @route   GET /api/admin/overview
exports.getOverview = async (req, res) => {
  try {
    const [totalStudents, totalExams, totalSubmissions, totalViolations] =
      await Promise.all([
        User.countDocuments({ role: 'student' }),
        Exam.countDocuments(),
        Submission.countDocuments(),
        ViolationLog.countDocuments(),
      ]);

    res.status(200).json({
      stats: {
        totalStudents,
        totalExams,
        totalSubmissions,
        totalViolations,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all student submissions with populated student & exam info
// @route   GET /api/admin/submissions
exports.getAllSubmissions = async (req, res) => {
  try {
    const submissions = await Submission.find()
      .populate('student', 'name email rollNumber')
      .populate('exam', 'title durationMinutes maxViolations')
      .sort({ updatedAt: -1 });

    res.status(200).json({ submissions });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all violation logs (including AI webcam snapshots) for a submission
// @route   GET /api/admin/submissions/:submissionId/violations
exports.getSubmissionViolations = async (req, res) => {
  try {
    const logs = await ViolationLog.find({
      submission: req.params.submissionId,
    }).sort({ createdAt: -1 });

    res.status(200).json({ logs });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Reset/delete a student's submission & its violation logs (allows retake)
// @route   DELETE /api/admin/submissions/:submissionId
exports.deleteSubmission = async (req, res) => {
  try {
    const submission = await Submission.findById(req.params.submissionId);
    if (!submission) {
      return res.status(404).json({ message: 'Submission not found' });
    }

    await ViolationLog.deleteMany({ submission: submission._id });
    await submission.deleteOne();

    res.status(200).json({ message: 'Submission and violation logs cleared.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};