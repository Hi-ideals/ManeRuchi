import { safeNext } from './safe-next.js';

/** Where each kind of account lives. Customers and sellers have the main site. */
export const areaOf = (role) => ({ DELIVERY: '/delivery', ADMIN: '/admin' })[role] ?? '';
export const homeFor = (role) => areaOf(role) || '/';

/**
 * Where to go after logging in. A `next` link from before is followed only into the person's own
 * area, so a customer's old link does not open the admin pages, or the other way round.
 */
export function destinationFor(role, next) {
  const path = safeNext(next);
  const area = areaOf(role);
  const fits = path && (area ? path === area || path.startsWith(`${area}/`) : !/^\/(delivery|admin)(\/|$)/.test(path));
  return fits ? path : homeFor(role);
}
