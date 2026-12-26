// Fills the database with demo accounts and food for trying the app by hand.
// Run again at any time: it gives the demo accounts new passwords and tops up their food.
// Never run it on the live server: anybody who reads demo-accounts.txt could log in.
import { randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { pool, query } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { createAddress } from '../src/modules/addresses/addresses.service.js';
import { createAccount, resetPassword } from '../src/modules/auth/auth.service.js';
import { setAvailability } from '../src/modules/delivery/delivery.service.js';
import { addImage, createListing, publishListing } from '../src/modules/listings/seller-listings.service.js';
import { saveProfile } from '../src/modules/sellers/sellers.service.js';
import { indiaDate } from '../src/utils/dates.js';

if (env.NODE_ENV === 'production') {
  console.error('Demo accounts are not for the live server.');
  process.exit(1);
}

const LETTERS = 'abcdefghjkmnpqrstuvwxyz';
const pick = (from, count) => Array.from({ length: count }, () => from[randomInt(from.length)]).join('');
const newPassword = () => `${pick(LETTERS, 5)}-${pick(LETTERS, 5)}-${pick('23456789', 3)}`;

const ACCOUNTS = [
  { key: 'admin', role: 'ADMIN', fullName: 'Demo Admin', email: 'demo.admin@example.com', phone: '9000000901' },
  { key: 'customer', role: 'USER', fullName: 'Ravi Kumar', email: 'demo.customer@example.com', phone: '9000000902' },
  { key: 'seller', role: 'USER', fullName: 'Asha Rao', email: 'demo.seller@example.com', phone: '9000000903' },
  { key: 'partner', role: 'DELIVERY', fullName: 'Kiran Gowda', email: 'demo.delivery@example.com', phone: '9000000904' },
];

const DAY = 86_400_000;
const day = (days) => indiaDate(new Date(Date.now() + days * DAY));
const DISHES = [
  { title: 'Masala Dosa with Coconut Chutney', emoji: '🥞', category: 'Dosa', price: 80, days: 1, colours: ['#ffd98a', '#d9822b'] },
  { title: 'Soft Idli and Sambar (4 pieces)', emoji: '🍚', category: 'Idli', price: 60, days: 1, colours: ['#dcefe2', '#3b8a16'] },
  { title: 'Vegetable Dum Biryani', emoji: '🍛', category: 'Biryani', price: 160, days: 2, colours: ['#ffcb0f', '#b93714'] },
  { title: 'Full Veg Thali', emoji: '🍽️', category: 'Thali', price: 150, days: 2, colours: ['#f8e9cd', '#8f4a26'] },
  { title: 'Paneer Butter Masala', emoji: '🥘', category: 'Paneer', price: 190, days: 3, colours: ['#ff9a5a', '#b93714'] },
  { title: 'Gulab Jamun (6 pieces)', emoji: '🍮', category: 'Sweet', price: 120, days: 3, colours: ['#fff0bd', '#6f2f19'] },
];

const photo = ({ emoji, colours: [light, dark] }) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1000">
    <defs><radialGradient id="g"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>
    <rect width="1200" height="1000" fill="url(#g)"/><circle cx="600" cy="500" r="400" fill="#fff"/>
    <circle cx="600" cy="500" r="345" fill="#fff9ec"/>
    <text x="600" y="665" font-size="440" text-anchor="middle" font-family="Segoe UI Emoji, Noto Color Emoji">${emoji}</text>
  </svg>`)).jpeg().toBuffer();

async function account({ role, fullName, email, phone }, password) {
  const { rows } = await query('SELECT id, role FROM users WHERE email = $1', [email]);
  if (rows[0]) {
    if (rows[0].role !== role) throw new Error(`${email} already belongs to another kind of account.`);
    await resetPassword(email, password);
    return rows[0].id;
  }
  if (role !== 'DELIVERY') return (await createAccount(pool, { fullName, email, phone, password }, role)).id;
  const { id } = await createAccount(pool, { fullName, email, phone, password }, role);
  await query(
    "INSERT INTO delivery_partners (user_id, vehicle_type, vehicle_number, pincode) VALUES ($1, 'SCOOTER', 'KA01AB1234', '560001')",
    [id],
  );
  return id;
}

try {
  const passwords = Object.fromEntries(ACCOUNTS.map(({ key }) => [key, newPassword()]));
  const ids = {};
  for (const item of ACCOUNTS) ids[item.key] = await account(item, passwords[item.key]);

  await query(
    `UPDATE delivery_partners SET approval_status = 'APPROVED', reviewed_by = $2, reviewed_at = now()
     WHERE user_id = $1 AND approval_status <> 'APPROVED'`,
    [ids.partner, ids.admin],
  );
  await setAvailability(ids.partner, true);

  const { rowCount: hasAddress } = await query('SELECT 1 FROM addresses WHERE user_id = $1', [ids.customer]);
  if (!hasAddress) {
    await createAddress(ids.customer, {
      label: 'Home', recipientName: 'Ravi Kumar', phone: '9000000902', line1: '45, 5th Main, Malleshwaram',
      landmark: 'Near the temple', city: 'Bengaluru', pincode: '560003',
    });
  }

  await saveProfile(ids.seller, {
    kitchenName: "Asha's Kitchen",
    description: 'South Indian breakfasts and full meals, cooked fresh at home every morning.',
    pickupAddress: '12, 3rd Cross, Jayanagar 4th Block',
    city: 'Bengaluru',
    pincode: '560041',
  });

  const { rows: categories } = await query('SELECT id, name FROM categories');
  const { rows: onSale } = await query(
    "SELECT title FROM listings WHERE seller_id = $1 AND status = 'PUBLISHED' AND order_deadline > now()",
    [ids.seller],
  );
  let added = 0;
  for (const dish of DISHES) {
    if (onSale.some(({ title }) => title === dish.title)) continue;
    const deliveryDate = day(dish.days);
    const listing = await createListing(ids.seller, {
      title: dish.title,
      description: 'Made fresh at home in small batches with cold-pressed oil. Packed hot, in containers you can return.',
      foodType: 'VEG',
      categoryId: categories.find(({ name }) => name === dish.category)?.id ?? null,
      pricePaise: dish.price * 100,
      quantity: 20,
      preparationDate: deliveryDate,
      deliveryDate,
      deliveryTime: '13:00',
      // Orders close the evening before the food is cooked.
      orderDeadline: new Date(`${day(dish.days - 1)}T20:00:00+05:30`),
    });
    await addImage(ids.seller, listing.id, await photo(dish));
    await publishListing(ids.seller, listing.id);
    added += 1;
  }

  const file = new URL('../demo-accounts.txt', import.meta.url);
  const lines = ACCOUNTS.map(({ key, role, email }) => {
    const page = { ADMIN: '/admin/login', DELIVERY: '/delivery/login', USER: '/login' }[role];
    const label = { admin: 'Admin', customer: 'Customer', seller: 'Seller (opens Seller Mode)', partner: 'Delivery partner' }[key];
    return `${label}\n  Log in at: http://localhost:5173${page}\n  Email:     ${email}\n  Password:  ${passwords[key]}\n`;
  });
  writeFileSync(file, [
    'Demo accounts for trying Mane Ruchi on this computer. Made by "npm run seed:demo".',
    'Running it again gives every demo account a new password.',
    '',
    ...lines,
    'Payments: the Razorpay keys in .env are empty, so "Pay" shows that payment is not available.',
    '',
  ].join('\n'));
  console.log(`Demo accounts ready, ${added} dishes added. Logins are in backend/demo-accounts.txt`);
} finally {
  await pool.end();
}
