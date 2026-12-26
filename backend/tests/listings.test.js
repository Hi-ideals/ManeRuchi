import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import {
  app, approveSeller, del, get, loginAdmin, patch, pool, post, put, registerPartner, registerUser, request,
  resetDatabase, uploadDir,
} from './helpers.js';
import { indiaDate } from '../src/utils/dates.js';

const BASE = '/sellers/me/listings';
const DAY = 86_400_000;
const inDays = (days) => indiaDate(new Date(Date.now() + days * DAY));
const deadlineInDays = (days) => new Date(Date.now() + days * DAY).toISOString();

const food = (extra = {}) => ({
  title: 'Masala Dosa',
  description: 'Crisp dosa with potato filling',
  foodType: 'VEG',
  pricePaise: 8000,
  quantity: 30,
  preparationDate: inDays(2),
  deliveryDate: inDays(2),
  deliveryTime: '13:00',
  orderDeadline: deadlineInDays(1),
  ...extra,
});
const profile = (extra = {}) => ({
  kitchenName: "Asha's Kitchen",
  description: 'Home food',
  pickupAddress: '12, 3rd Cross, Jayanagar',
  city: 'Bengaluru',
  pincode: '560041',
  ...extra,
});

const picture = (options = {}) =>
  sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#c83', ...options } })
    .jpeg()
    .withExif({ IFD0: { Copyright: 'secret-location' } })
    .toBuffer();
const upload = (seller, id, buffer) =>
  request(app)
    .post(`/api/v1${BASE}/${id}/images`)
    .set('Authorization', `Bearer ${seller.token}`)
    .attach('image', buffer, 'photo.jpg');

async function newSeller(extra) {
  const seller = await registerUser();
  await approveSeller(seller.id);
  assert.equal((await put('/sellers/me', profile(extra), seller.token)).status, 200);
  return seller;
}
async function draft(seller, extra) {
  const res = await post(BASE, food(extra), seller.token);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.listing;
}
async function published(seller, extra) {
  const listing = await draft(seller, extra);
  assert.equal((await upload(seller, listing.id, jpeg)).status, 201);
  const res = await post(`${BASE}/${listing.id}/publish`, {}, seller.token);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.data.listing;
}
const filesOnDisk = () => readdir(join(uploadDir, 'listings')).catch(() => []);

let jpeg;
let seller;
before(async () => {
  await resetDatabase();
  jpeg = await picture();
  seller = await newSeller();
});
after(() => pool.end());

test('seller mode starts with a profile, and only users have it', async () => {
  const user = await registerUser();
  const me = (await get('/sellers/me', user.token)).body.data;
  assert.deepEqual([me.profile, me.approvalStatus], [null, 'NOT_SUBMITTED']);
  // Nothing sells before the admin approves the seller form.
  assert.equal((await put('/sellers/me', profile(), user.token)).body.error.code, 'SELLER_NOT_APPROVED');
  assert.equal((await post(BASE, food(), user.token)).body.error.code, 'SELLER_NOT_APPROVED');
  await approveSeller(user.id);
  const early = await post(BASE, food(), user.token);
  assert.equal(early.body.error.code, 'SELLER_PROFILE_REQUIRED');

  assert.equal((await put('/sellers/me', profile({ pincode: '12' }), user.token)).status, 400);
  assert.equal((await put('/sellers/me', profile(), user.token)).status, 200);
  const renamed = await put('/sellers/me', profile({ kitchenName: 'New Name' }), user.token);
  assert.equal(renamed.body.data.profile.kitchenName, 'New Name');
  assert.equal((await post(BASE, food(), user.token)).status, 201);

  const partner = await registerPartner();
  assert.equal((await get('/sellers/me')).status, 401);
  assert.equal((await get('/sellers/me', partner.token)).status, 403);
});

test('the public seller page hides private details', async () => {
  const res = await get(`/sellers/${seller.id}`);
  assert.equal(res.status, 200);
  assert.deepEqual(
    Object.keys(res.body.data.seller).sort(),
    ['city', 'description', 'id', 'kitchenName', 'rating', 'sellingSince'],
  );
});

test('schedule and value rules are enforced', async () => {
  const fails = async (extra, field) => {
    const res = await post(BASE, food(extra), seller.token);
    assert.equal(res.status, 400, field);
    assert.equal(res.body.error.details[0].field, field);
  };
  await fails({ deliveryDate: inDays(1) }, 'deliveryDate');
  await fails({ orderDeadline: deadlineInDays(3) }, 'orderDeadline');
  await fails({ orderDeadline: '2030-01-01T10:00:00' }, 'orderDeadline');
  await fails({ preparationDate: '2030-02-31' }, 'preparationDate');
  await fails({ pricePaise: 80.5 }, 'pricePaise');
  await fails({ quantity: 0 }, 'quantity');
  await fails({ deliveryTime: undefined }, 'deliveryTime');
  await fails({ deliveryTime: '25:00' }, 'deliveryTime');
  // Delivery cannot be before orders close.
  await fails({ preparationDate: inDays(1), deliveryDate: inDays(1), deliveryTime: '06:00',
    orderDeadline: new Date(`${inDays(1)}T09:00:00+05:30`).toISOString() }, 'deliveryTime');
  const ok = await post(BASE, food({ deliveryTime: '19:30' }), seller.token);
  assert.equal(ok.body.data.listing.deliveryTime, '19:30');
});

test('a listing is published only with a photo and a future schedule', async () => {
  const listing = await draft(seller);
  assert.equal(listing.status, 'DRAFT');
  assert.equal(listing.deliveryDate, inDays(2));
  assert.equal((await get(`/listings/${listing.id}`)).status, 404);

  const publish = (id) => post(`${BASE}/${id}/publish`, {}, seller.token);
  assert.equal((await publish(listing.id)).body.error.details[0].field, 'images');
  await upload(seller, listing.id, jpeg);
  const res = await publish(listing.id);
  assert.equal(res.body.data.listing.status, 'PUBLISHED');
  const seen = await get(`/listings/${listing.id}`);
  assert.equal(seen.body.data.listing.isOrderable, true);
  assert.equal(seen.body.data.listing.status, undefined);

  const late = await draft(seller, { orderDeadline: deadlineInDays(-1) });
  await upload(seller, late.id, jpeg);
  assert.equal((await publish(late.id)).body.error.details[0].field, 'orderDeadline');

  // Food for today can be sold while its orders are still open, food for yesterday cannot.
  const endOfToday = new Date(`${inDays(0)}T23:58:00+05:30`);
  const today = await draft(seller, {
    preparationDate: inDays(0), deliveryDate: inDays(0), deliveryTime: '23:59', orderDeadline: endOfToday.toISOString(),
  });
  await upload(seller, today.id, jpeg);
  assert.equal((await publish(today.id)).body.data.listing.status, 'PUBLISHED');
  const closed = await draft(seller, {
    preparationDate: inDays(0), deliveryDate: inDays(0), deliveryTime: '23:59', orderDeadline: new Date(Date.now() - 1000).toISOString(),
  });
  assert.equal((await publish(closed.id)).status, 400);
  const yesterday = await draft(seller, { preparationDate: inDays(-1), deliveryDate: inDays(-1), deliveryTime: '23:59', orderDeadline: deadlineInDays(-1) });
  await upload(seller, yesterday.id, jpeg);
  assert.ok((await publish(yesterday.id)).body.error.details.some(({ field }) => field === 'deliveryDate' || field === 'orderDeadline'));
});

test('photos are re-encoded without hidden data, served publicly and limited to five', async () => {
  const listing = await draft(seller);
  const first = await upload(seller, listing.id, jpeg);
  const image = first.body.data.listing.images[0];

  const served = await request(app).get(image.url).buffer(true).parse((res, done) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk)).on('end', () => done(null, Buffer.concat(chunks)));
  });
  assert.equal(served.status, 200);
  assert.equal(served.headers['cross-origin-resource-policy'], 'cross-origin');
  assert.ok((await sharp(jpeg).metadata()).exif);
  const meta = await sharp(served.body).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.exif], ['webp', 1400, 700, undefined]);
  assert.equal((await request(app).get(image.thumbUrl)).status, 200);

  const before = (await filesOnDisk()).length;
  const rest = await Promise.all(Array.from({ length: 6 }, () => upload(seller, listing.id, jpeg)));
  assert.equal(rest.filter((res) => res.status === 201).length, 4);
  assert.equal(rest.filter((res) => res.body.error?.code === 'TOO_MANY_IMAGES').length, 2);
  // Rejected uploads leave no files behind. Each photo is two files.
  assert.equal((await filesOnDisk()).length, before + 8);
});

test('files that are not safe images are refused', async () => {
  const listing = await draft(seller);
  const before = (await filesOnDisk()).length;
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
  for (const bad of [Buffer.from('<script>alert(1)</script>'), svg]) {
    const res = await upload(seller, listing.id, bad);
    assert.equal(res.body.error.code, 'INVALID_IMAGE');
  }
  assert.equal((await upload(seller, listing.id, Buffer.alloc(6 * 1024 * 1024))).status, 413);
  assert.equal((await post(`${BASE}/${listing.id}/images`, {}, seller.token)).status, 400);
  assert.equal((await filesOnDisk()).length, before);
});

test('photos can be reordered and removed, but not the last one of published food', async () => {
  const listing = await published(seller);
  const second = await upload(seller, listing.id, jpeg);
  const ids = second.body.data.listing.images.map((image) => image.id);
  const order = (imageIds) => put(`${BASE}/${listing.id}/images/order`, { imageIds }, seller.token);
  const reversed = await order([...ids].reverse());
  assert.deepEqual(reversed.body.data.listing.images.map((image) => image.id), [...ids].reverse());
  assert.equal((await order([ids[0], ids[0]])).status, 400);
  assert.equal((await order([ids[0]])).status, 400);

  const before = (await filesOnDisk()).length;
  const remove = (id) => del(`${BASE}/${listing.id}/images/${id}`, seller.token);
  assert.equal((await remove(ids[0])).status, 200);
  assert.equal((await filesOnDisk()).length, before - 2);
  assert.equal((await remove(ids[1])).body.error.code, 'LAST_IMAGE');
  assert.equal((await get(`/listings/${listing.id}`)).body.data.listing.images.length, 1);
});

test('a seller cannot touch the food of another seller', async () => {
  const listing = await published(seller);
  const other = await newSeller();
  const path = `${BASE}/${listing.id}`;
  const results = await Promise.all([
    get(path, other.token),
    patch(path, { title: 'Stolen' }, other.token),
    del(path, other.token),
    post(`${path}/close`, {}, other.token),
    upload(other, listing.id, jpeg),
    del(`${path}/images/${listing.images[0].id}`, other.token),
  ]);
  assert.deepEqual(results.map((res) => res.status), Array(6).fill(404));
});

test('edits respect food that is already ordered', async () => {
  const listing = await published(seller, { quantity: 10 });
  await pool.query('UPDATE listings SET quantity_available = 6 WHERE id = $1', [listing.id]);
  const edit = (body) => patch(`${BASE}/${listing.id}`, body, seller.token);

  assert.equal((await edit({ quantity: 3 })).body.error.details[0].field, 'quantity');
  const more = await edit({ quantity: 12, title: 'Set Dosa', preparationDate: listing.preparationDate });
  assert.equal(more.status, 200);
  assert.equal(more.body.data.listing.quantityAvailable, 8);
  assert.equal(more.body.data.listing.title, 'Set Dosa');
  assert.equal((await edit({ deliveryDate: inDays(5) })).body.error.code, 'LISTING_HAS_ORDERS');
  assert.equal((await edit({ orderDeadline: deadlineInDays(-1) })).status, 400);
  await assert.rejects(
    pool.query('UPDATE listings SET quantity_available = -1 WHERE id = $1', [listing.id]),
    /listings_stock_check/,
  );
});

test('closing hides food and reopening shows it; only drafts are deleted', async () => {
  const listing = await published(seller);
  const path = `${BASE}/${listing.id}`;
  assert.equal((await del(path, seller.token)).body.error.code, 'NOT_A_DRAFT');
  assert.equal((await post(`${path}/close`, {}, seller.token)).body.data.listing.status, 'CLOSED');
  assert.equal((await get(`/listings/${listing.id}`)).status, 404);
  assert.equal((await post(`${path}/publish`, {}, seller.token)).status, 200);
  assert.equal((await get(`/listings/${listing.id}`)).status, 200);

  const unwanted = await draft(seller);
  await upload(seller, unwanted.id, jpeg);
  const before = (await filesOnDisk()).length;
  assert.equal((await post(`${BASE}/${unwanted.id}/close`, {}, seller.token)).status, 409);
  assert.equal((await del(`${BASE}/${unwanted.id}`, seller.token)).status, 204);
  assert.equal((await filesOnDisk()).length, before - 2);

  await pool.query("UPDATE listings SET status = 'REMOVED' WHERE id = $1", [listing.id]);
  assert.equal((await post(`${path}/publish`, {}, seller.token)).body.error.code, 'LISTING_REMOVED');
});

test('only vegetarian food can be listed', async () => {
  const cook = await newSeller();
  for (const foodType of ['EGG', 'NON_VEG']) {
    const res = await post(BASE, food({ foodType }), cook.token);
    assert.equal(res.status, 400);
    assert.equal(res.body.error.details[0].field, 'foodType');
  }
});

test('browse searches, filters, sorts and pages', async () => {
  const cook = await newSeller({ kitchenName: 'Mysuru Meals', city: 'Mysuru', pincode: '570001' });
  await published(cook, { title: 'Idli 100% rice', pricePaise: 5000 });
  await published(cook, { title: 'Upma', pricePaise: 6000, preparationDate: inDays(4), deliveryDate: inDays(4) });
  await published(cook, { title: 'Paneer Curry', pricePaise: 20000 });
  const titles = async (params) => {
    const res = await get(`/listings?${new URLSearchParams({ sellerId: cook.id, ...params })}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data.listings.map((listing) => listing.title);
  };

  assert.deepEqual(await titles({ sort: 'price_asc' }), ['Idli 100% rice', 'Upma', 'Paneer Curry']);
  assert.deepEqual(await titles({ sort: 'price_desc', pageSize: 1, page: 2 }), ['Upma']);
  assert.deepEqual(await titles({ q: 'IDLI' }), ['Idli 100% rice']);
  assert.deepEqual(await titles({ q: '0%' }), ['Idli 100% rice']);
  assert.deepEqual(await titles({ q: '_' }), []);
  assert.equal((await titles({ q: 'mysuru meals' })).length, 3);
  assert.deepEqual(await titles({ minPricePaise: 5500, maxPricePaise: 7000 }), ['Upma']);
  assert.deepEqual(await titles({ deliveryFrom: inDays(3), deliveryTo: inDays(4) }), ['Upma']);
  assert.equal((await titles({ city: 'mysuru', pincode: '570001' })).length, 3);
  assert.deepEqual(await titles({ city: 'Bengaluru' }), []);
  assert.equal((await titles({ deliverTo: '570099' })).length, 3);
  assert.deepEqual(await titles({ deliverTo: '560001' }), []);
  await pool.query("UPDATE listings SET order_deadline = now() + interval '1 hour' WHERE title = 'Upma'");
  assert.equal((await titles({ sort: 'closing' }))[0], 'Upma');

  const all = await get('/listings?city=MYSURU&pageSize=2');
  assert.equal(all.body.data.total, 3);
  assert.equal(all.body.data.listings.length, 2);
  assert.equal((await get('/listings?sort=random')).status, 400);
});

test('expired, sold-out and blocked sellers\' food cannot be browsed', async () => {
  const cook = await newSeller();
  const expired = await published(cook);
  const soldOut = await published(cook);
  await published(cook);
  const total = async () => (await get(`/listings?sellerId=${cook.id}`)).body.data.total;
  assert.equal(await total(), 3);

  await pool.query('UPDATE listings SET order_deadline = now() WHERE id = $1', [expired.id]);
  await pool.query('UPDATE listings SET quantity_available = 0 WHERE id = $1', [soldOut.id]);
  assert.equal(await total(), 1);
  assert.equal((await get(`/listings/${expired.id}`)).body.data.listing.isOrderable, false);
  assert.equal((await get(`/listings/${soldOut.id}`)).body.data.listing.isOrderable, false);

  const admin = await loginAdmin();
  await patch(`/admin/users/${cook.id}/status`, { status: 'BLOCKED' }, admin.token);
  assert.equal(await total(), 0);
  assert.equal((await get(`/listings/${soldOut.id}`)).status, 404);
  assert.equal((await get(`/sellers/${cook.id}`)).status, 404);
});
