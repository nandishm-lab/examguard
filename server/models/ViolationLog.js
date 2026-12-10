const mongoose = require('mongoose');

const violationLogSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    exam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Exam',
      required: true,
    },
    submission: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Submission',
      required: true,
    },
    source: {
      type: String,
      enum: ['browser', 'ai'],
      required: true,
    },
    type: {
      type: String,
      required: true,
    },
    details: {
      type: String,
      default: '',
    },
    snapshot: {
      type: String, // Optional compressed JPEG data URL for AI alerts
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ViolationLog', violationLogSchema);