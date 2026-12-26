import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { del, get, patch, pool, post, put, registerUser, resetDatabase } from './helpers.js';
import { code, newSeller, publish } from './factories.js';
import { indiaDate } from '../src/utils/dates.js';

let seller;
before(async () => {
  await resetDatabase();
  seller = await newSeller();
});
after(() => pool.end());

const soldOut = (listing) => pool.query('UPDATE listings SET quantity_available = 0 WHERE id = $1', [listing.id]);
const ask = (listing, person) => put(`/listings/${listing.id}/request`, undefined, person.token);
const pastFood = async () => (await get(`/sellers/${seller.id}/past-food`)).body.data.listings;
const backNews = async (person) => (await get('/notifications', person.token)).body.data.notifications
  .filter((item) => item.type === 'FOOD_BACK');

test('customers can ask only for food that is sold out or closed, and take it back', async () => {
  const [ravi, meena] = [await registerUser(), await registerUser()];
  const dosa = await publish(seller, { title: 'Masala Dosa' });
  assert.equal(code(await ask(dosa, ravi)), 'STILL_ON_SALE');
  await soldOut(dosa);
  assert.equal((await ask(dosa, ravi)).status, 204);
  assert.equal((await ask(dosa, ravi)).status, 204); // twice counts once
  assert.equal((await ask(dosa, meena)).status, 204);
  assert.equal(code(await ask(dosa, seller)), 'OWN_LISTING');
  assert.equal((await put(`/listings/${dosa.id}/request`)).status, 401);

  const draft = await post('/sellers/me/listings', {
    title: 'Upma', description: 'Soft rava upma', foodType: 'VEG', pricePaise: 5000, quantity: 5,
    preparationDate: dosa.preparationDate, deliveryDate: dosa.deliveryDate, deliveryTime: '13:00', orderDeadline: dosa.orderDeadline,
  }, seller.token);
  assert.equal(code(await ask(draft.body.data.listing, ravi)), 'NOT_FOUND');

  assert.deepEqual((await get('/listings/requested', ravi.token)).body.data.listingIds, [dosa.id]);
  assert.equal((await get(`/listings/${dosa.id}`)).body.data.listing.wantCount, 2);
  assert.equal((await del(`/listings/${dosa.id}/request`, meena.token)).status, 204);
  assert.equal((await get(`/listings/${dosa.id}`)).body.data.listing.wantCount, 1);
});

test('a kitchen shows its recent past food once per dish, and not while it is on sale', async () => {
  const kitchen = await newSeller();
  const mine = (extra) => publish(kitchen, extra);
  const older = await mine({ title: 'Poori' });
  const newer = await mine({ title: 'poori' });
  const closed = await mine({ title: 'Khichdi' });
  await mine({ title: 'Idli' }); // on sale
  const idliBefore = await mine({ title: 'IDLI' });
  await Promise.all([older, newer, idliBefore].map(soldOut));
  await pool.query("UPDATE listings SET status = 'CLOSED' WHERE id = $1", [closed.id]);
  await pool.query("UPDATE listings SET created_at = now() - interval '1 hour' WHERE id = $1", [older.id]);

  const shown = (await get(`/sellers/${kitchen.id}/past-food`)).body.data.listings;
  assert.deepEqual(shown.map((item) => item.id).sort(), [closed.id, newer.id].sort());
  assert.ok(shown.every((item) => item.isOrderable === false && typeof item.wantCount === 'number'));
});

test('selling it again tells everyone who asked, once, with a link to the new food', async () => {
  const [ravi, meena] = [await registerUser(), await registerUser()];
  const thali = await publish(seller, { title: 'Full Veg Thali' });
  await soldOut(thali);
  await ask(thali, ravi);
  await ask(thali, meena);
  const asked = (await get('/sellers/me/requests', seller.token)).body.data.listings;
  assert.equal(asked.find((item) => item.id === thali.id).wantCount, 2);

  const day = indiaDate(new Date(Date.now() + 2 * 86_400_000));
  const again = await post('/sellers/me/listings', {
    title: 'Full Veg Thali', description: 'Rice, chapati and two curries', foodType: 'VEG', pricePaise: 15000,
    quantity: 10, preparationDate: day, deliveryDate: day, deliveryTime: '13:00', orderDeadline: new Date(Date.now() + 86_400_000).toISOString(),
    copiedFromId: thali.id,
  }, seller.token);
  const copy = again.body.data.listing;
  assert.deepEqual(await backNews(ravi), [], 'a draft is not news');
  await pool.query("INSERT INTO listing_images (listing_id, file_key, position) VALUES ($1, gen_random_uuid()::text, 0)", [copy.id]);
  assert.equal((await post(`/sellers/me/listings/${copy.id}/publish`, {}, seller.token)).status, 200);

  for (const person of [ravi, meena]) {
    const [news] = await backNews(person);
    assert.equal(news.listingId, copy.id);
    assert.match(news.title, /Full Veg Thali is back/);
  }
  assert.equal((await get(`/listings/${thali.id}`)).body.data.listing.wantCount, 0);
  assert.ok(!(await get('/sellers/me/requests', seller.token)).body.data.listings.some((item) => item.id === thali.id));
  await post(`/sellers/me/listings/${copy.id}/close`, {}, seller.token);
  await post(`/sellers/me/listings/${copy.id}/publish`, {}, seller.token);
  assert.equal((await backNews(ravi)).length, 1, 'told only once');
});

test('adding portions to sold-out food also brings the news', async () => {
  const ravi = await registerUser();
  const jamun = await publish(seller, { title: 'Gulab Jamun', quantity: 10 });
  await soldOut(jamun);
  await ask(jamun, ravi);
  await patch(`/sellers/me/listings/${jamun.id}`, { title: 'Gulab Jamun (6 pieces)' }, seller.token);
  assert.equal((await backNews(ravi)).length, 0, 'still sold out');
  await pool.query('UPDATE listings SET quantity_total = 10, quantity_available = 0 WHERE id = $1', [jamun.id]);
  const more = await patch(`/sellers/me/listings/${jamun.id}`, { quantity: 15 }, seller.token);
  assert.equal(more.body.data.listing.isOrderable, true);
  const [news] = await backNews(ravi);
  assert.deepEqual([news.listingId, news.title], [jamun.id, 'Gulab Jamun (6 pieces) is back 🎉']);
  assert.deepEqual((await pastFood()).filter((item) => item.id === jamun.id), []);
});

test('customers can look through kitchens, with food on sale first', async () => {
  const quiet = await newSeller();
  const busy = await newSeller();
  await put('/sellers/me', { kitchenName: 'Zara Home Foods', pickupAddress: '1, Main Road, Mysuru', city: 'Mysuru', pincode: '570001' }, busy.token);
  await publish(busy, { title: 'Bisi Bele Bath' });
  const past = await publish(quiet, { title: 'Ragi Mudde' });
  await soldOut(past);
  const empty = await newSeller(); // never offered food

  const list = async (params = '') => (await get(`/sellers?pageSize=100${params}`)).body.data.kitchens;
  const all = await list();
  assert.ok(!all.some((kitchen) => kitchen.id === empty.id));
  const busyIndex = all.findIndex((kitchen) => kitchen.id === busy.id);
  const quietIndex = all.findIndex((kitchen) => kitchen.id === quiet.id);
  assert.ok(busyIndex >= 0 && quietIndex > busyIndex);
  assert.equal(all[busyIndex].dishesOnSale, 1);
  assert.equal(all[quietIndex].dishesOnSale, 0);
  assert.deepEqual((await list('&q=zara')).map((kitchen) => kitchen.id), [busy.id]);
  assert.ok(!(await list('&deliverTo=560001')).some((kitchen) => kitchen.id === busy.id));
  assert.ok((await list('&deliverTo=570009')).some((kitchen) => kitchen.id === busy.id));
  assert.equal(JSON.stringify(all).includes('pickupAddress'), false);
});

test('the home page lists sold-out food from every kitchen', async () => {
  const [one, two] = [await newSeller(), await newSeller()];
  const a = await publish(one, { title: 'Akki Roti' });
  const b = await publish(two, { title: 'Akki Roti' }); // same name, another kitchen
  await Promise.all([a, b].map(soldOut));
  const ids = async (params = '') => (await get(`/listings/sold-out${params}`)).body.data.listings.map(({ id }) => id);
  const all = await ids();
  assert.ok(all.includes(a.id) && all.includes(b.id));
  assert.ok((await ids('?deliverTo=560001')).includes(a.id));
  assert.equal((await ids('?deliverTo=110001')).includes(a.id), false);
  assert.equal((await get('/listings/sold-out?deliverTo=12')).status, 400);
});
