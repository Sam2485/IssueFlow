import 'dotenv/config';
import { connectDB, disconnectDB } from '../config/db.js';
import { ActivityLog, Bug, Project, RefreshToken, Task, User } from '../models/index.js';

const MODELS = [User, RefreshToken, Project, Task, Bug, ActivityLog];

async function syncAllIndexes() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required to sync MongoDB indexes');
  }

  await connectDB(uri, { autoIndex: false });
  try {
    for (const Model of MODELS) {
      const dropped = await Model.syncIndexes();
      console.log(
        `[Indexes] ${Model.modelName}: synced` +
          (dropped.length > 0 ? ` (dropped: ${dropped.join(', ')})` : ''),
      );
    }
  } finally {
    await disconnectDB();
  }
}

syncAllIndexes().catch((err) => {
  console.error(`[Indexes Error] ${err.message}`);
  process.exit(1);
});
