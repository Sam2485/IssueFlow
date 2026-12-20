import mongoose from 'mongoose';
import {
  BUG_SEVERITIES,
  BUG_SEVERITY_VALUES,
  BUG_STATUSES,
  BUG_STATUS_VALUES,
} from '../constants/bug.js';

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const bugSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project reference is required'],
    },
    title: {
      type: String,
      required: [true, 'Bug title is required'],
      trim: true,
      minlength: [2, 'Bug title must be at least 2 characters'],
      maxlength: [160, 'Bug title must not exceed 160 characters'],
    },
    description: {
      type: String,
      required: [true, 'Bug description is required'],
      trim: true,
      minlength: [2, 'Bug description must be at least 2 characters'],
      maxlength: [3000, 'Bug description must not exceed 3000 characters'],
    },
    reproductionSteps: {
      type: String,
      required: [true, 'Reproduction steps are required'],
      trim: true,
      minlength: [2, 'Reproduction steps must be at least 2 characters'],
      maxlength: [4000, 'Reproduction steps must not exceed 4000 characters'],
    },
    expectedResult: {
      type: String,
      required: [true, 'Expected result is required'],
      trim: true,
      minlength: [1, 'Expected result is required'],
      maxlength: [1500, 'Expected result must not exceed 1500 characters'],
    },
    actualResult: {
      type: String,
      required: [true, 'Actual result is required'],
      trim: true,
      minlength: [1, 'Actual result is required'],
      maxlength: [1500, 'Actual result must not exceed 1500 characters'],
    },
    severity: {
      type: String,
      enum: {
        values: BUG_SEVERITY_VALUES,
        message: 'Invalid bug severity: {VALUE}',
      },
      default: BUG_SEVERITIES.MEDIUM,
      required: true,
    },
    status: {
      type: String,
      enum: {
        values: BUG_STATUS_VALUES,
        message: 'Invalid bug status: {VALUE}',
      },
      default: BUG_STATUSES.OPEN,
      required: true,
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reporter reference is required'],
    },
    assignee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  },
);

bugSchema.index({ project: 1, status: 1, severity: 1 });
bugSchema.index({ project: 1, createdAt: -1 });
bugSchema.index({ assignee: 1, status: 1 });
bugSchema.index({ reportedBy: 1 });
bugSchema.index({ status: 1, createdAt: -1 });

const Bug = mongoose.model('Bug', bugSchema);

export default Bug;
