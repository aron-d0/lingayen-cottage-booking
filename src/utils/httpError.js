// One error type for every failure the API reports on purpose. A
// controller or service throws `new HttpError(409, '...')` and the
// error-handling middleware turns it into `{ "error": "..." }` with that
// status. Anything that is NOT an HttpError is treated as a bug and
// answered with a generic 500, so internal details never leak.

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, message, details);
export const unauthorized = (message = 'Please log in to continue.') => new HttpError(401, message);
export const forbidden = (message = 'Your account is not allowed to do that.') => new HttpError(403, message);
export const notFound = (message = 'Not found.') => new HttpError(404, message);
export const conflict = (message, details) => new HttpError(409, message, details);
