import 'dotenv/config';
import { z } from 'zod';
import { connectDB, disconnectDB } from '../config/db.js';
import { ROLES } from '../constants/roles.js';
import { User } from '../models/index.js';
import { hashPassword } from './token.js';

const seedAdminSchema = z.object({
  SEED_ADMIN_NAME: z.string().trim().min(2).max(80),
  SEED_ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  SEED_ADMIN_PASSWORD: z.string().min(8, 'SEED_ADMIN_PASSWORD must be at least 8 characters'),
  MONGODB_URI: z.string().trim().min(1),
});

async function seedAdmin() {
  const parsed = seedAdminSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid seed environment configuration: ${details}`);
  }

  const { SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, MONGODB_URI } = parsed.data;

  await connectDB(MONGODB_URI);

  const existing = await User.findOne({ email: SEED_ADMIN_EMAIL });
  if (existing) {
    console.log(`[Seed] Admin account already exists for ${SEED_ADMIN_EMAIL}. No changes made.`);
    return;
  }

  const passwordHash = await hashPassword(SEED_ADMIN_PASSWORD);
  await User.create({
    name: SEED_ADMIN_NAME,
    email: SEED_ADMIN_EMAIL,
    passwordHash,
    role: ROLES.ADMIN,
    jobTitle: 'System Administrator',
    isActive: true,
  });

  console.log(`[Seed] Initial admin account created for ${SEED_ADMIN_EMAIL}.`);
}

async function run() {
  const mode = process.argv[2];

  if (mode !== '--admin') {
    console.log('Usage: node src/utils/seed.js --admin');
    process.exitCode = 1;
    return;
  }

  try {
    await seedAdmin();
  } finally {
    await disconnectDB();
  }
}

run().catch((err) => {
  console.error(`[Seed Error] ${err.message}`);
  process.exit(1);
});
