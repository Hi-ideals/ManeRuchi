import { pool } from '../src/config/db.js';
import { registerUserSchema } from '../src/modules/auth/auth.schemas.js';
import { createAccount } from '../src/modules/auth/auth.service.js';

try {
  const input = registerUserSchema.safeParse({
    fullName: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    phone: process.env.ADMIN_PHONE,
    password: process.env.ADMIN_PASSWORD,
  });
  if (!input.success) {
    console.error('Set ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE and ADMIN_PASSWORD in .env:');
    for (const issue of input.error.issues) console.error(`  ${issue.path}: ${issue.message}`);
    process.exitCode = 1;
  } else {
    const admin = await createAccount(pool, input.data, 'ADMIN');
    console.log(`Created admin ${admin.email}. Now remove ADMIN_PASSWORD from .env.`);
  }
} catch (error) {
  if (error.code !== '23505') throw error;
  console.error('An account with this email or phone already exists.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
