const Exam = require('../models/Exam');
const Submission = require('../models/Submission');
const ViolationLog = require('../models/ViolationLog');

// Deterministic Fisher-Yates shuffle seeded per student submission
const shuffleWithSeed = (items, seedStr) => {
  const arr = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let state = hash >>> 0;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// Helper: strip answer keys and shuffle questions uniquely per student
const sanitizeExamForStudent = (examDoc, seedStr = '') => {
  const exam = examDoc.toObject();
  const safeQuestions = exam.questions.map(({ correctOptionIndex, ...safeQ }) => safeQ);
  exam.questions = seedStr ? shuffleWithSeed(safeQuestions, seedStr) : safeQuestions;
  return exam;
};

// Auto-grade MCQ answers
const gradeSubmission = (exam, answers = []) => {
  let score = 0;
  let totalMcqMarks = 0;

  const answerMap = new Map();
  for (const ans of answers) {
    answerMap.set(String(ans.questionId), ans);
  }

  for (const q of exam.questions) {
    if (q.type === 'mcq') {
      totalMcqMarks += q.marks || 1;
      const studentAns = answerMap.get(String(q._id));
      if (
        studentAns &&
        studentAns.selectedOption !== null &&
        studentAns.selectedOption !== undefined &&
        Number(studentAns.selectedOption) === Number(q.correctOptionIndex)
      ) {
        score += q.marks || 1;
      }
    }
  }

  return { score, totalMcqMarks };
};

// @desc    Get all active exams (with student's attempt status if student)
// @route   GET /api/exams
exports.getExams = async (req, res) => {
  try {
    const exams = await Exam.find({ isActive: true }).sort({ createdAt: -1 });

    if (req.user.role === 'student') {
      const submissions = await Submission.find({ student: req.user._id });
      const subMap = new Map(submissions.map((s) => [String(s.exam), s]));

      const list = exams.map((exam) => {
        const sub = subMap.get(String(exam._id));
        return {
          _id: exam._id,
          title: exam.title,
          description: exam.description,
          durationMinutes: exam.durationMinutes,
          maxViolations: exam.maxViolations,
          questionCount: exam.questions.length,
          attemptStatus: sub ? sub.status : 'not-started',
          score: sub ? sub.score : null,
          totalMcqMarks: sub ? sub.totalMcqMarks : null,
        };
      });

      return res.status(200).json({ exams: list });
    }

    res.status(200).json({ exams });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single exam details/instructions
// @route   GET /api/exams/:id
exports.getExamById = async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.id);
    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    if (req.user.role === 'student') {
      return res.status(200).json({ exam: sanitizeExamForStudent(exam) });
    }

    res.status(200).json({ exam });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create a new exam (Admin only)
// @route   POST /api/exams
exports.createExam = async (req, res) => {
  try {
    const exam = await Exam.create({
      ...req.body,
      createdBy: req.user._id,
    });
    res.status(201).json({ exam });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Start or resume an exam session (Student only)
// @route   POST /api/exams/:id/start
exports.startExam = async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.id);
    if (!exam || !exam.isActive) {
      return res.status(404).json({ message: 'Exam not found or inactive' });
    }

    let submission = await Submission.findOne({
      student: req.user._id,
      exam: exam._id,
    });

    if (submission && submission.status !== 'in-progress') {
      return res.status(400).json({ message: 'You have already submitted this exam' });
    }

if (!submission) {
      try {
        submission = await Submission.create({
          student: req.user._id,
          exam: exam._id,
          startedAt: new Date(),
          status: 'in-progress',
          answers: [],
        });
      } catch (createErr) {
        if (createErr.code === 11000) {
          submission = await Submission.findOne({
            student: req.user._id,
            exam: exam._id,
          });
        } else {
          throw createErr;
        }
      }
    }

    const elapsedSeconds = Math.floor((Date.now() - submission.startedAt.getTime()) / 1000);
    const totalSeconds = exam.durationMinutes * 60;
    const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);

    res.status(200).json({
      exam: sanitizeExamForStudent(exam, String(submission._id)),
      submission: {
        _id: submission._id,
        startedAt: submission.startedAt,
        answers: submission.answers,
        violationCount: submission.violationCount,
      },
      remainingSeconds,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Autosave answers (Student only)
// @route   PUT /api/exams/:id/autosave
exports.autosaveAnswers = async (req, res) => {
  try {
    const submission = await Submission.findOne({
      student: req.user._id,
      exam: req.params.id,
      status: 'in-progress',
    });

    if (!submission) {
      return res.status(404).json({ message: 'Active exam session not found' });
    }

    submission.answers = req.body.answers || [];
    await submission.save();

    res.status(200).json({ message: 'Answers saved' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Submit exam & auto-grade MCQs (Student only)
// @route   POST /api/exams/:id/submit
exports.submitExam = async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.id);
    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    const submission = await Submission.findOne({
      student: req.user._id,
      exam: exam._id,
    });

    if (!submission) {
      return res.status(404).json({ message: 'Exam session not found' });
    }

    if (submission.status !== 'in-progress') {
      return res.status(200).json({
        message: 'Exam already submitted',
        score: submission.score,
        totalMcqMarks: submission.totalMcqMarks,
        status: submission.status,
      });
    }

    const finalAnswers = Array.isArray(req.body.answers)
      ? req.body.answers
      : submission.answers;
    const autoSubmitted = Boolean(req.body.autoSubmitted);

    const { score, totalMcqMarks } = gradeSubmission(exam, finalAnswers);

    submission.answers = finalAnswers;
    submission.score = score;
    submission.totalMcqMarks = totalMcqMarks;
    submission.status = autoSubmitted ? 'auto-submitted' : 'submitted';
    submission.submittedAt = new Date();
    await submission.save();

    res.status(200).json({
      message: autoSubmitted ? 'Exam auto-submitted' : 'Exam submitted successfully',
      score,
      totalMcqMarks,
      status: submission.status,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Log a browser or AI proctoring violation (Student only)
// @route   POST /api/exams/:id/violations
exports.logViolation = async (req, res) => {
  try {
    const { type, details, source = 'browser', snapshot = null, answers } = req.body;

    if (!type) {
      return res.status(400).json({ message: 'Violation type is required' });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    const submission = await Submission.findOne({
      student: req.user._id,
      exam: exam._id,
    });

    if (!submission || submission.status !== 'in-progress') {
      return res.status(200).json({
        message: 'Exam is not active',
        violationCount: submission ? submission.violationCount : 0,
        maxViolations: exam.maxViolations,
        autoSubmitted: submission ? submission.status !== 'in-progress' : false,
      });
    }

    await ViolationLog.create({
      student: req.user._id,
      exam: exam._id,
      submission: submission._id,
      source: source === 'ai' ? 'ai' : 'browser',
      type,
      details: details || type,
      snapshot: typeof snapshot === 'string' && snapshot.length < 1000000 ? snapshot : null,
    });

    submission.violationCount += 1;

    if (submission.violationCount >= exam.maxViolations) {
      const finalAnswers = Array.isArray(answers) ? answers : submission.answers;
      const { score, totalMcqMarks } = gradeSubmission(exam, finalAnswers);

      submission.answers = finalAnswers;
      submission.status = 'auto-submitted';
      submission.submittedAt = new Date();
      submission.score = score;
      submission.totalMcqMarks = totalMcqMarks;
      await submission.save();

      return res.status(200).json({
        message: `Maximum violations (${exam.maxViolations}) reached. Your exam was automatically submitted.`,
        violationCount: submission.violationCount,
        maxViolations: exam.maxViolations,
        autoSubmitted: true,
        score,
        totalMcqMarks,
      });
    }

    await submission.save();

    res.status(200).json({
      message: 'Violation recorded',
      violationCount: submission.violationCount,
      maxViolations: exam.maxViolations,
      autoSubmitted: false,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};