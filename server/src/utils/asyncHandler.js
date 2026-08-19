// Wraps an async controller and forwards rejections to next() so the
// centralized error middleware handles them. Avoids try/catch in every route.
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
