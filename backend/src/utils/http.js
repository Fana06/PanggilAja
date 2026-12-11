export function asyncHandler(handler) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    customerProfile: user.customerProfile ?? null,
    mitraProfile: user.mitraProfile ?? null
  };
}

export function toNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}
