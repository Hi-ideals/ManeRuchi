import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { newSeller, publish } from './factories.js';
import { app, del, get, loginAdmin, patch, pool, post, put, request, resetDatabase, uploadDir } from './helpers.js';

// Categories are part of the platform, so resetting the accounts does not remove them.
const clean = () => pool.query("DELETE FROM categories WHERE name LIKE 'Test %'");

let admin;
let photo;
before(async () => {
  await resetDatabase();
  await clean();
  await pool.query('UPDATE categories SET image_key = NULL, is_active = TRUE');
  await pool.query('UPDATE platform_settings SET hero_image_key = NULL');
  admin = await loginAdmin();
  photo = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#c83' } }).jpeg().toBuffer();
});
after(async () => {
  await clean();
  await pool.end();
});

const home = async () => (await get('/home')).body.data;
const upload = (path, buffer = photo) =>
  request(app).put(`/api/v1/admin/home/${path}`).set('Authorization', `Bearer ${admin.token}`)
    .attach('image', buffer, 'food.jpg');
const onDisk = (image) => existsSync(join(uploadDir, image.url.replace('/uploads/', '')));
const create = async (name) => {
  const res = await post('/admin/home/categories', { name, emoji: '🍕' }, admin.token);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.category;
};

test('the home page starts with emojis and no photos', async () => {
  const { categories, heroImage } = await home();
  assert.equal(heroImage, null);
  const starters = categories.filter(({ name }) => ['Dosa', 'Idli'].includes(name));
  assert.deepEqual(starters.map(({ name, emoji, image }) => [name, emoji, image]),
    [['Dosa', '🥞', null], ['Idli', '🍚', null]]);
});

test('a category photo can be added, replaced and removed', async () => {
  const { id } = await create('Test Pizza');
  const image = async () => (await home()).categories.find((category) => category.id === id).image;

  assert.equal((await upload(`categories/${id}/image`)).status, 204);
  const first = await image();
  assert.equal((await request(app).get(first.thumbUrl)).headers['content-type'], 'image/webp');

  assert.equal((await upload(`categories/${id}/image`)).status, 204);
  const second = await image();
  assert.ok(onDisk(second) && !onDisk(first));
  assert.equal((await upload(`categories/${id}/image`, Buffer.from('not a photo'))).status, 400);
  assert.deepEqual(await image(), second);

  assert.equal((await del(`/admin/home/categories/${id}/image`, admin.token)).status, 204);
  assert.equal(await image(), null);
  assert.ok(!onDisk(second));
  assert.equal((await upload('categories/00000000-0000-4000-8000-000000000000/image')).status, 404);
});

test('the banner photo can be set and removed', async () => {
  assert.equal((await upload('hero-image')).status, 204);
  const { heroImage } = await home();
  assert.ok(onDisk(heroImage));
  assert.equal((await del('/admin/home/hero-image', admin.token)).status, 204);
  assert.equal((await home()).heroImage, null);
  assert.ok(!onDisk(heroImage));
});

test('categories can be renamed, hidden, ordered and deleted', async () => {
  const { id } = await create('Test Healthy');
  const path = `/admin/home/categories/${id}`;
  assert.equal((await post('/admin/home/categories', { name: 'test healthy', emoji: '🥗' }, admin.token)).body.error.code, 'DUPLICATE');
  for (const emoji of ['abc', '🥗 salad', '12']) {
    assert.equal((await patch(path, { emoji }, admin.token)).status, 400, emoji);
  }
  assert.equal((await patch(path, { emoji: '🥗' }, admin.token)).body.data.category.name, 'Test Healthy');

  const ids = (await get('/admin/home', admin.token)).body.data.categories.map((category) => category.id);
  const order = [id, ...ids.filter((other) => other !== id)];
  assert.equal((await put('/admin/home/categories/order', { ids: order }, admin.token)).status, 204);
  assert.equal((await home()).categories[0].id, id);
  assert.equal((await put('/admin/home/categories/order', { ids: order.slice(1) }, admin.token)).status, 409);

  await patch(path, { isActive: false }, admin.token);
  assert.ok(!(await home()).categories.some((category) => category.id === id));
  assert.ok((await get('/admin/home', admin.token)).body.data.categories.some((category) => category.id === id));
  assert.equal((await del(path, admin.token)).status, 204);
  assert.equal((await del(path, admin.token)).status, 404);
});

test('food is found by its category, or by title when it has none', async () => {
  const seller = await newSeller();
  const category = await create('Test Salad');
  const chosen = await publish(seller, { title: 'Green bowl', categoryId: category.id });
  const named = await publish(seller, { title: 'Big test salad' });
  const { id: dosa } = (await home()).categories.find(({ name }) => name === 'Dosa');
  await publish(seller, { title: 'Test salad dosa', categoryId: dosa });
  const found = async () =>
    (await get(`/listings?categoryId=${category.id}`)).body.data.listings.map(({ id }) => id).sort();
  assert.deepEqual(await found(), [chosen.id, named.id].sort());

  const own = `/sellers/me/listings/${chosen.id}`;
  const unknown = await patch(own, { categoryId: '00000000-0000-4000-8000-000000000000' }, seller.token);
  assert.equal(unknown.body.error.details[0].field, 'categoryId');
  assert.equal((await patch(own, { title: 'Green bowl 2' }, seller.token)).body.data.listing.categoryId, category.id);
  assert.equal((await patch(own, { categoryId: null }, seller.token)).body.data.listing.categoryId, null);

  await patch(own, { categoryId: category.id }, seller.token);
  assert.equal((await del(`/admin/home/categories/${category.id}`, admin.token)).status, 204);
  assert.equal((await get(`/listings/${chosen.id}`)).body.data.listing.categoryId, null);
});

test('a category emoji is optional, and a copied emoji with invisible marks is accepted', async () => {
  const admin = await loginAdmin();
  const create = (body) => post('/admin/home/categories', body, admin.token);
  const plain = await create({ name: 'Test Plain Plate' });
  assert.equal(plain.status, 201, JSON.stringify(plain.body));
  assert.equal(plain.body.data.category.emoji, '🍽️');
  const copied = await create({ name: 'Test Copied Bowl', emoji: '\u200b 🥣\ufeff ' });
  assert.equal(copied.body.data.category.emoji, '🥣');
  assert.equal((await create({ name: 'Test Letters', emoji: 'abc' })).status, 400);

  const id = copied.body.data.category.id;
  const rename = await patch(`/admin/home/categories/${id}`, { name: 'Test Bowl' }, admin.token);
  assert.equal(rename.body.data.category.emoji, '🥣', 'an edit without an emoji keeps it');
  const cleared = await patch(`/admin/home/categories/${id}`, { emoji: '' }, admin.token);
  assert.equal(cleared.body.data.category.emoji, '🍽️');
});

test('empty see-through edges of a cut-out picture are trimmed, a normal photo is kept whole', async () => {
  const { trimClear } = await import('../src/utils/image-store.js');
  const food = await sharp({ create: { width: 200, height: 100, channels: 4, background: '#c0392b' } }).png().toBuffer();
  const cutOut = await sharp(food).extend({ top: 60, bottom: 40, left: 0, right: 0, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const trimmed = await sharp(await trimClear(cutOut)).metadata();
  assert.deepEqual([trimmed.width, trimmed.height], [200, 100]);
  const photo = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
  const kept = await sharp(await trimClear(photo)).metadata();
  assert.deepEqual([kept.width, kept.height], [300, 200]);
});
