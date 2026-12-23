import { query, withTransaction } from '../../config/db.js';
import { AppError, notFound } from '../../utils/errors.js';
import { siteImages } from '../../utils/image-store.js';

const toImage = (key) => (key ? siteImages.urls(key) : null);

const toCategory = (row) => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  image: toImage(row.image_key),
  isActive: row.is_active,
});

async function readHome(where = '') {
  const [categories, settings] = await Promise.all([
    query(`SELECT * FROM categories ${where} ORDER BY position, created_at`),
    query('SELECT hero_image_key FROM platform_settings'),
  ]);
  return {
    categories: categories.rows.map(toCategory),
    heroImage: toImage(settings.rows[0].hero_image_key),
  };
}

export const getHome = () => readHome('WHERE is_active');
/** Also lists the hidden categories. */
export const getHomeForAdmin = () => readHome();

const oneCategory = ({ rows }) => {
  if (!rows[0]) throw notFound('Category not found.');
  return toCategory(rows[0]);
};

export async function createCategory({ name, emoji, isActive = true }) {
  return oneCategory(await query(
    `INSERT INTO categories (name, emoji, is_active, position)
     SELECT $1, $2, $3, COALESCE(max(position) + 1, 0) FROM categories RETURNING *`,
    [name, emoji, isActive],
  ));
}

export async function updateCategory(id, { name, emoji, isActive }) {
  return oneCategory(await query(
    `UPDATE categories SET name = COALESCE($2, name), emoji = COALESCE($3, emoji),
       is_active = COALESCE($4, is_active)
     WHERE id = $1 RETURNING *`,
    [id, name, emoji, isActive],
  ));
}

/** Food in this category stays on sale, without a category. */
export async function deleteCategory(id) {
  const { rows } = await query('DELETE FROM categories WHERE id = $1 RETURNING image_key', [id]);
  if (!rows[0]) throw notFound('Category not found.');
  if (rows[0].image_key) await siteImages.remove([rows[0].image_key]);
}

/** `ids` must name every category exactly once. */
export async function orderCategories(ids) {
  await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id FROM categories FOR UPDATE');
    const wanted = new Set(ids);
    if (wanted.size !== ids.length || rows.length !== ids.length || !rows.every((row) => wanted.has(row.id))) {
      throw new AppError(409, 'CATEGORIES_CHANGED', 'The categories have changed. Reload and try again.');
    }
    await client.query(
      `UPDATE categories c SET position = o.position
       FROM unnest($1::uuid[]) WITH ORDINALITY AS o (id, position) WHERE c.id = o.id`,
      [ids],
    );
  });
}

/** Saves the new photo, if any, then deletes the one it replaces. `swap(key)` returns the old key. */
async function replaceImage(buffer, swap) {
  const key = buffer ? await siteImages.save(buffer) : null;
  let oldKey;
  try {
    oldKey = await swap(key);
  } catch (error) {
    if (key) await siteImages.remove([key]);
    throw error;
  }
  if (oldKey) await siteImages.remove([oldKey]);
}

/** Without a buffer the photo is removed and the emoji is shown again. */
export const setCategoryImage = (id, buffer) =>
  replaceImage(buffer, async (key) => {
    const { rows } = await query(
      `UPDATE categories c SET image_key = $2
       FROM (SELECT id, image_key FROM categories WHERE id = $1 FOR UPDATE) old
       WHERE c.id = old.id RETURNING old.image_key`,
      [id, key],
    );
    if (!rows[0]) throw notFound('Category not found.');
    return rows[0].image_key;
  });

/** Without a buffer the photo is removed and the drawing is shown again. */
export const setHeroImage = (buffer) =>
  replaceImage(buffer, async (key) => {
    const { rows } = await query(
      `UPDATE platform_settings SET hero_image_key = $1
       FROM (SELECT hero_image_key FROM platform_settings FOR UPDATE) old
       RETURNING old.hero_image_key`,
      [key],
    );
    return rows[0].hero_image_key;
  });
