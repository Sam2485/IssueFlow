import mongoose from 'mongoose';
import { PROJECT_STATUSES, PROJECT_STATUS_VALUES } from '../constants/project.js';

function deduplicateObjectIds(values) {
  if (!Array.isArray(values)) {
    return values;
  }

  const seen = new Set();
  const unique = [];

  for (const item of values) {
    const key = item?.toString?.();
    if (!key || !seen.has(key)) {
      if (key) {
        seen.add(key);
      }
      unique.push(item);
    }
  }

  return unique;
}

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const projectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      minlength: [2, 'Project name must be at least 2 characters'],
      maxlength: [120, 'Project name must not exceed 120 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [2000, 'Project description must not exceed 2000 characters'],
      default: '',
    },
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Project manager reference is required'],
    },
    members: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
      ],
      default: [],
      set: deduplicateObjectIds,
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    deadline: {
      type: Date,
      required: [true, 'Deadline is required'],
      validate: {
        validator(value) {
          if (!value || !this.startDate) {
            return true;
          }
          return value.getTime() >= this.startDate.getTime();
        },
        message: 'Deadline must be on or after the start date',
      },
    },
    status: {
      type: String,
      enum: {
        values: PROJECT_STATUS_VALUES,
        message: 'Invalid project status: {VALUE}',
      },
      default: PROJECT_STATUSES.ACTIVE,
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator reference is required'],
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  },
);

projectSchema.index({ manager: 1, status: 1 });
projectSchema.index({ members: 1, status: 1 });
projectSchema.index({ manager: 1, createdAt: -1 });
projectSchema.index({ members: 1, createdAt: -1 });
projectSchema.index({ deadline: 1 });
projectSchema.index({ status: 1, createdAt: -1 });
projectSchema.index({ createdAt: -1 });
projectSchema.index({ name: 1 });

const Project = mongoose.model('Project', projectSchema);

export default Project;
