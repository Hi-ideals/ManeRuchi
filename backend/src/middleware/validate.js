import { AppError } from '../utils/errors.js';

/** Checks request parts against zod schemas and puts the clean values in `req.valid`. */
export const validate = (schemas) => (req, res, next) => {
  const valid = {};
  const details = [];
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) valid[part] = result.data;
    else {
      for (const issue of result.error.issues) {
        details.push({ field: issue.path.join('.') || part, message: issue.message });
      }
    }
  }
  if (details.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please check the highlighted fields.', details);
  }
  req.valid = valid;
  next();
};
