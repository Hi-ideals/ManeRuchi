import { randomInt } from 'node:crypto';
import { pool } from '../src/config/db.js';
import { resetPassword } from '../src/modules/auth/auth.service.js';

// Without letters and digits that look alike, because it is read out on the phone.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz';
const pick = (from, count) => Array.from({ length: count }, () => from[randomInt(from.length)]).join('');
const password = [pick(LETTERS, 4), pick(LETTERS, 4), pick('23456789', 4)].join('-');

const email = process.argv[2]?.trim().toLowerCase();
try {
  const user = email && (await resetPassword(email, password));
  if (user) {
    console.log(`New password for ${user.fullName} (${user.email}): ${password}`);
    console.log('Call the number in their account to pass it on, and ask them to change it.');
  } else {
    console.error(email ? `No account uses ${email}.` : 'Use: npm run password:reset -- their@email.com');
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
