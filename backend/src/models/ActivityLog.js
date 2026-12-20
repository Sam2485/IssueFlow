import mongoose from 'mongoose';
import { ACTIVITY_ACTION_VALUES, ACTIVITY_ENTITY_TYPE_VALUES } from '../constants/activity.js';

const activityChangeSchema = new mongoose.Schema(
  {
    field: {
      type: String,
      required: [true, 'Changed field name is required'],
      trim: true,
      maxlength: [60, 'Field name must not exceed 60 characters'],
    },
    from: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    to: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false },
);

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const activityLogSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project reference is required'],
      immutable: true,
    },
    entityType: {
      type: String,
      enum: {
        values: ACTIVITY_ENTITY_TYPE_VALUES,
        message: 'Invalid entity type: {VALUE}',
      },
      required: [true, 'Entity type is required'],
      immutable: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Entity ID reference is required'],
      immutable: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Actor reference is required'],
      immutable: true,
    },
    action: {
      type: String,
      enum: {
        values: ACTIVITY_ACTION_VALUES,
        message: 'Invalid activity action: {VALUE}',
      },
      required: [true, 'Activity action is required'],
      immutable: true,
    },
    summary: {
      type: String,
      required: [true, 'Activity summary is required'],
      trim: true,
      minlength: [1, 'Activity summary cannot be empty'],
      maxlength: [300, 'Activity summary must not exceed 300 characters'],
      immutable: true,
    },
    changes: {
      type: [activityChangeSchema],
      default: [],
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  },
);

// Enforce strict append-only immutability.
// Historical ActivityLog records are intentionally preserved even when a project is deleted.
activityLogSchema.pre('save', function enforceAppendOnly() {
  if (!this.isNew) {
    throw new Error('ActivityLog entries are immutable and cannot be modified');
  }
});

const IMMUTABLE_OPERATIONS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
  'bulkWrite',
];

for (const op of IMMUTABLE_OPERATIONS) {
  activityLogSchema.pre(op, { document: true, query: true }, function blockActivityMutation() {
    throw new Error(`ActivityLog entries are immutable; operation "${op}" is not permitted`);
  });
}

// Guard model-level bulkWrite & deleteOne/deleteMany paths explicitly in Mongoose 9
activityLogSchema.statics.bulkWrite = function blockBulkWrite() {
  return Promise.reject(
    new Error('ActivityLog entries are immutable; operation "bulkWrite" is not permitted'),
  );
};

activityLogSchema.index({ project: 1, createdAt: -1 });
activityLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
activityLogSchema.index({ actor: 1, createdAt: -1 });

const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);

export default ActivityLog;
