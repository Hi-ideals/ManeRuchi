import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { privateUploadDir } from '../config/env.js';
import { AppError, notFound } from './errors.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_PIXELS = 50_000_000;
// Large enough to read the small print on a card, small enough to open quickly.
const MAX_SIDE = 2000;

/**
 * Identity documents, such as an Aadhaar card, kept in one private folder. Unlike food photos they
 * are never in the public uploads folder: they are read only through checked requests.
 * Re-encoding proves each file is a real image and removes hidden data, like where it was taken.
 */
const createDocumentStore = (folder) => {
  const dir = join(privateUploadDir, folder);
  const pathOf = (key) => join(dir, `${key}.webp`);
  return {
    async save(buffer) {
      let encoded;
      try {
        const { format } = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
        if (!ALLOWED_FORMATS.has(format)) throw new Error(`Unsupported format ${format}`);
        encoded = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
          .rotate()
          .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
      } catch {
        throw new AppError(400, 'INVALID_IMAGE', 'Upload a clear JPG, PNG or WebP photo.');
      }
      const key = randomUUID();
      await mkdir(dir, { recursive: true });
      await writeFile(pathOf(key), encoded);
      return key;
    },

    async read(key) {
      try {
        return await readFile(pathOf(key));
      } catch {
        throw notFound('This document is missing.');
      }
    },

    /** A file that cannot be deleted is only wasted space, so it must not fail the request. */
    async remove(key) {
      await rm(pathOf(key), { force: true }).catch((error) => console.error('Could not delete a document:', error.message));
    },
  };
};

export const documentStore = createDocumentStore('partner-documents');
export const sellerDocumentStore = createDocumentStore('seller-documents');
