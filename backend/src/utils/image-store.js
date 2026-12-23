import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { uploadDir } from '../config/env.js';
import { AppError } from './errors.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_PIXELS = 50_000_000;

const fileNames = (key) => ({ full: `${key}.webp`, thumb: `${key}-thumb.webp` });

/** Cuts away fully see-through edges. A picture that is see-through all over is kept as it is. */
export async function trimClear(buffer) {
  try {
    return await sharp(buffer, { limitInputPixels: MAX_PIXELS }).rotate().trim({ threshold: 1 }).toBuffer();
  } catch {
    return buffer;
  }
}

/**
 * Re-encodes an upload as WebP in two sizes. Re-encoding proves the file is a real
 * image and drops hidden data such as the GPS position of a phone photo.
 */
async function encode(buffer) {
  try {
    const { format, hasAlpha } = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
    if (!ALLOWED_FORMATS.has(format)) throw new Error(`Unsupported format ${format}`);
    // A cut-out picture often has empty see-through edges, which would show as gaps.
    const source = hasAlpha ? await trimClear(buffer) : buffer;
    const resize = (size) =>
      sharp(source, { limitInputPixels: MAX_PIXELS })
        .rotate()
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    return await Promise.all([resize(1400), resize(480)]);
  } catch {
    throw new AppError(400, 'INVALID_IMAGE', 'Upload a valid JPG, PNG or WebP image.');
  }
}

/** Keeps images in one folder under the upload directory. The database stores only their keys. */
function createImageStore(folder) {
  const dir = join(uploadDir, folder);

  function urls(key) {
    const { full, thumb } = fileNames(key);
    return { url: `/uploads/${folder}/${full}`, thumbUrl: `/uploads/${folder}/${thumb}` };
  }

  /** Saves an upload and returns its key. */
  async function save(buffer) {
    const [full, thumb] = await encode(buffer);
    const key = randomUUID();
    const names = fileNames(key);
    await mkdir(dir, { recursive: true });
    try {
      await writeFile(join(dir, names.full), full);
      await writeFile(join(dir, names.thumb), thumb);
    } catch (error) {
      await remove([key]);
      throw error;
    }
    return key;
  }

  /** A file that cannot be deleted is only wasted space, so it must not fail the request. */
  async function remove(keys) {
    const paths = keys.flatMap((key) => Object.values(fileNames(key)));
    const results = await Promise.allSettled(
      paths.map((name) => rm(join(dir, name), { force: true })),
    );
    for (const { reason } of results) {
      if (reason) console.error('Could not delete an image:', reason.message);
    }
  }

  return { urls, save, remove };
}

export const listingImages = createImageStore('listings');
export const siteImages = createImageStore('site');
