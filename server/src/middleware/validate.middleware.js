import { AppError } from '../utils/apiResponse.js';

export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return next(
      new AppError(
        details[0]?.message || 'Validation failed.',
        400,
        'VALIDATION_ERROR',
        details
      )
    );
  }
  req[source] = result.data;
  return next();
};
