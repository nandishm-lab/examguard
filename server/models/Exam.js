const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  questionText: {
    type: String,
    required: true,
    trim: true,
  },
  type: {
    type: String,
    enum: ['mcq', 'descriptive'],
    default: 'mcq',
  },
  options: {
    type: [String],
    default: [],
  },
  correctOptionIndex: {
    type: Number,
    default: null, // Used only for MCQ auto-grading on server
  },
  marks: {
    type: Number,
    default: 1,
  },
});

const examSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Exam title is required'],
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    durationMinutes: {
      type: Number,
      required: true,
      default: 15,
    },
    instructions: {
      type: [String],
      default: [
        'Ensure your webcam and microphone are working properly.',
        'Do not switch browser tabs or minimize the exam window.',
        'Answers are automatically saved every 30 seconds.',
        'The exam will auto-submit when the countdown timer reaches zero.',
      ],
    },
    maxViolations: {
      type: Number,
      default: 5,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    questions: [questionSchema],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Exam', examSchema);