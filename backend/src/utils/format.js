const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const shortDate = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export const formatPaise = (paise) => rupees.format(paise / 100);
/** Turns '2026-12-24' into '24 Dec'. */
export const formatDate = (date) => shortDate.format(new Date(`${date}T00:00:00Z`));
