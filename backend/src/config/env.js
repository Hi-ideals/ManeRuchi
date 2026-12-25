import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const backendDir = fileURLToPath(new URL('../../', import.meta.url));
const envFile = resolve(backendDir, '.env');
// Variables already set in the environment win over the file.
if (existsSync(envFile)) process.loadEnvFile(envFile);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  // In production only Nginx, on the same server, may connect.
  HOST: z.string().min(1).default(process.env.NODE_ENV === 'production' ? '127.0.0.1' : '::'),
  DB_HOST: z.string().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ACCESS_TOKEN_MINUTES: z.coerce.number().positive().default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().positive().default(30),
  CLIENT_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  // Identity documents. Never served as plain files, so never inside UPLOAD_DIR.
  PRIVATE_UPLOAD_DIR: z.string().min(1).default('private-uploads'),
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  RAZORPAY_KEY_ID: z.string().default(''),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().default(''),
  RAZORPAY_API_URL: z.url().default('https://api.razorpay.com/v1'),
  // Phone notifications. Without keys the app still works, with the bell only.
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  VAPID_SUBJECT: z.string().default('mailto:admin@example.com'),
  // Emails. Without SMTP_HOST nothing is sent, and in development each email is printed instead.
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  // true for port 465. Port 587 starts plain and switches to TLS, which is required.
  SMTP_SECURE: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  MAIL_FROM: z.string().default('Mane Ruchi <no-reply@localhost>'),
  // The address people open, for links in emails. Defaults to the first CLIENT_ORIGINS.
  APP_URL: z.string().default(''),
}).superRefine((values, context) => {
  if (values.NODE_ENV !== 'production') return;
  for (const name of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) {
    if (!values[name]) {
      context.addIssue({ code: 'custom', path: [name], message: 'is required in production' });
    }
  }
});

const result = schema.safeParse(process.env);
if (!result.success) {
  const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
}

export const env = Object.freeze(result.data);
/** Absolute path. A relative UPLOAD_DIR is taken from the backend folder. */
export const uploadDir = resolve(backendDir, env.UPLOAD_DIR);
export const privateUploadDir = resolve(backendDir, env.PRIVATE_UPLOAD_DIR);
if (privateUploadDir === uploadDir || privateUploadDir.startsWith(`${uploadDir}${sep}`)) {
  throw new Error('PRIVATE_UPLOAD_DIR must not be inside UPLOAD_DIR, which is public.');
}
export const isProduction = env.NODE_ENV === 'production';
