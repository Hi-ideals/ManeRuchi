import multer from 'multer';
import { AppError } from '../utils/errors.js';

const MAX_MB = 5;

const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1, fields: 0 },
}).single('image');

/** Reads one image from the form field `image` into `req.file`. */
export function uploadImage(req, res, next) {
  receive(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(413, 'IMAGE_TOO_LARGE', `The image must be under ${MAX_MB} MB.`));
    }
    // Any other multer or form-parsing failure means the request itself was wrong.
    if (error || !req.file) {
      return next(new AppError(400, 'INVALID_UPLOAD', 'Send one image in the "image" field.'));
    }
    next();
  });
}
