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

/** Turns '13:30' or '13:30:00' into '1:30 PM'. */
export function formatTime(time) {
  const [hours, minutes] = String(time).split(':').map(Number);
  const suffix = hours < 12 ? 'AM' : 'PM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

/** '24 Dec, 1:30 PM', or just '24 Dec' when there is no time. */
export const formatWhen = (date, time) =>
  time ? `${formatDate(date)}, ${formatTime(time)}` : formatDate(date);
