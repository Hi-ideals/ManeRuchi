/** Where each kind of account lives. Customers and sellers have the main site. */
export const areaOf = (role) => ({ DELIVERY: '/delivery', ADMIN: '/admin' })[role] ?? '';
export const homeFor = (role) => areaOf(role) || '/';
