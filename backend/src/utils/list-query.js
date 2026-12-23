import { query } from '../config/db.js';

export const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

/**
 * Runs a filtered, paged query and counts all matches. Each filter is
 * `[value, (placeholder) => condition]` and is skipped when its value is
 * undefined or ''. Only values may come from the request, never SQL text.
 */
export async function listQuery({ select, from, filters = [], orderBy, page, pageSize }) {
  const values = [];
  const conditions = ['TRUE'];
  for (const [value, condition] of filters) {
    if (value === undefined || value === '') continue;
    values.push(value);
    conditions.push(condition(`$${values.length}`));
  }
  const source = `FROM ${from} WHERE ${conditions.join(' AND ')}`;
  const [list, count] = await Promise.all([
    query(
      `SELECT ${select} ${source} ORDER BY ${orderBy}
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, (page - 1) * pageSize],
    ),
    query(`SELECT count(*) AS total ${source}`, values),
  ]);
  return { rows: list.rows, page, pageSize, total: count.rows[0].total };
}

/** A filter that finds `text` anywhere in one of the columns. */
export const searchFilter = (text, columns) => [
  text && `%${escapeLike(text)}%`,
  (p) => `(${columns.map((column) => `${column} ILIKE ${p}`).join(' OR ')})`,
];
