const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date in India as YYYY-MM-DD, whatever the server's own time zone. */
export function indiaDate(moment = new Date()) {
  const parts = Object.fromEntries(
    formatter.formatToParts(moment).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** A TIME column as 'HH:MM', or null. */
export const hhmm = (time) => (time ? String(time).slice(0, 5) : null);

/** The moment a date and time in India happen. */
export const indiaMoment = (date, time) => new Date(`${date}T${time}:00+05:30`);
