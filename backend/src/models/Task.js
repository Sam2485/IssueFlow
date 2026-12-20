import mongoose from 'mongoose';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_VALUES,
  TASK_STATUSES,
  TASK_STATUS_VALUES,
} from '../constants/task.js';

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const taskSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project reference is required'],
    },
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      minlength: [2, 'Task title must be at least 2 characters'],
      maxlength: [160, 'Task title must not exceed 160 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [4000, 'Task description must not exceed 4000 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: TASK_STATUS_VALUES,
        message: 'Invalid task status: {VALUE}',
      },
      default: TASK_STATUSES.TODO,
      required: true,
    },
    priority: {
      type: String,
      enum: {
        values: TASK_PRIORITY_VALUES,
        message: 'Invalid task priority: {VALUE}',
      },
      default: TASK_PRIORITIES.MEDIUM,
      required: true,
    },
    assignee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator reference is required'],
    },
    deadline: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    position: {
      type: Number,
      default: 0,
      min: [0, 'Position cannot be negative'],
      validate: {
        validator: Number.isFinite,
        message: 'Position must be a finite number',
      },
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  },
);

taskSchema.index({ project: 1, status: 1, position: 1 });
taskSchema.index({ assignee: 1, status: 1, deadline: 1 });
taskSchema.index({ project: 1, priority: 1 });
taskSchema.index({ project: 1, createdAt: -1 });
taskSchema.index({ deadline: 1, status: 1 });
taskSchema.index({ createdAt: -1 });

const Task = mongoose.model('Task', taskSchema);

export default Task;
