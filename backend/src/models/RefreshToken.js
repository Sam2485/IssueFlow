import mongoose from 'mongoose';

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/i;

function sanitizeTokenTransform(_doc, ret) {
  delete ret.tokenHash;
  delete ret.replacedByTokenHash;
  delete ret.__v;
  return ret;
}

const refreshTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
    },
    tokenHash: {
      type: String,
      required: [true, 'Token hash is required'],
      trim: true,
      lowercase: true,
      match: [SHA256_HEX_PATTERN, 'Token hash must be a valid 64-character SHA-256 hex digest'],
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration date is required'],
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    replacedByTokenHash: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
      validate: {
        validator(value) {
          return value === null || SHA256_HEX_PATTERN.test(value);
        },
        message: 'Replacement token hash must be a valid 64-character SHA-256 hex digest',
      },
    },
  },
  {
    timestamps: true,
    toJSON: { transform: sanitizeTokenTransform },
    toObject: { transform: sanitizeTokenTransform },
  },
);

refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ user: 1, revokedAt: 1 });

const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);

export default RefreshToken;
