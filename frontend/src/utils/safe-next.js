/** Only paths inside this site, so a crafted link cannot send people elsewhere. */
export const safeNext = (next) => (next && /^\/(?![/\\])/.test(next) ? next : null);
