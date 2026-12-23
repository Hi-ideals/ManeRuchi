import { z } from 'zod';
import { id } from '../../utils/schemas.js';

/** Used where a category has no photo and no emoji was given. */
export const DEFAULT_EMOJI = '🍽️';

const isOneEmoji = (value) =>
  /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(value) && !/[\p{L}\p{N}]/u.test(value);

/** Optional. Emoji keyboards and copied text may add spaces or invisible marks, which are removed. */
const emoji = z
  .string()
  .transform((value) => value.replace(/[\s\u200b\u200c\u2060\ufeff\u00ad]/gu, ''))
  .pipe(z.string().max(16, 'Enter one emoji.').refine((value) => !value || isOneEmoji(value), 'Enter one emoji, or leave it empty.'))
  .transform((value) => value || DEFAULT_EMOJI);

const categoryFields = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(30, 'Use at most 30 characters.'),
  emoji,
  isActive: z.boolean().optional(),
});
export const createCategoryBody = categoryFields.extend({ emoji: emoji.default(DEFAULT_EMOJI) });
// Leaving a field out keeps what is stored.
export const updateCategoryBody = categoryFields.partial();
export const categoryOrderBody = z.object({ ids: z.array(id).min(1).max(200) });
