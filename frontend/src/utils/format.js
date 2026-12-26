const ZONE = 'Asia/Kolkata';
const DAY = 86_400_000;

const money = (digits) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: digits, maximumFractionDigits: digits,
});
const [whole, withPaise] = [money(0), money(2)];
/** '₹80', or '₹80.50' when there are paise. */
export const formatPrice = (paise) => (paise % 100 ? withPaise : whole).format(paise / 100);

const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
/** Today's date in India plus some days, as YYYY-MM-DD. */
export const dayFromNow = (days = 0) => isoDay.format(new Date(Date.now() + days * DAY));

export const addDays = (day, days) => isoDay.format(new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY));

// For date and time inputs, which know no time zone. All times here are Indian times.
const inputTime = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'short' });
export const toIndiaTime = (moment) => inputTime.format(new Date(moment)).replace(' ', 'T');
export const fromIndiaTime = (value) => (value ? new Date(`${value}:00+05:30`).toISOString() : '');

const asDate = (day) => new Date(`${day}T00:00:00Z`);
const part = (options) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...options });
const weekday = part({ weekday: 'short' });
const dayNumber = part({ day: 'numeric' });
const month = part({ month: 'short' });
const full = part({ weekday: 'short', day: 'numeric', month: 'short' });

export const dayParts = (day) => ({
  weekday: { [dayFromNow(0)]: 'Today', [dayFromNow(1)]: 'Tomorrow' }[day] ?? weekday.format(asDate(day)),
  number: dayNumber.format(asDate(day)),
  month: month.format(asDate(day)),
});

/** 'Today', 'Tomorrow' or 'Wed, 24 Dec'. */
export function formatDay(day) {
  if (day === dayFromNow(0)) return 'Today';
  if (day === dayFromNow(1)) return 'Tomorrow';
  return full.format(asDate(day));
}

/** The same inside a sentence: 'today', 'tomorrow' or 'Wed, 24 Dec'. */
export const dayInText = (day) => formatDay(day).replace(/^To/, 'to');

const moment = new Intl.DateTimeFormat('en-IN', {
  timeZone: ZONE, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
});
// The time never wraps between the number and am or pm.
export const formatMoment = (value) => moment.format(new Date(value)).replace(/\s(?=[ap]m$)/i, '\u00a0');

/** How long a customer still has to order. `urgent` is the last six hours. */
export function timeLeft(deadline) {
  const minutes = Math.floor((new Date(deadline) - Date.now()) / 60_000);
  if (minutes < 0) return { text: 'Orders closed', closed: true, urgent: false };
  if (minutes < 60) return { text: `Closes in ${Math.max(minutes, 1)} min`, urgent: true };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { text: `Closes in ${hours} h`, urgent: hours < 6 };
  return { text: `Order by ${formatMoment(deadline)}`, urgent: false };
}

/** '1 order', '3 orders'. */
export const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

export const firstName = (fullName) => fullName.trim().split(/\s+/)[0];

/** '13:30' becomes '1:30 pm'. The time never wraps before am or pm. */
export function formatTime(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')}\u00a0${hours < 12 ? 'am' : 'pm'}`;
}

/** 'Tomorrow, 1:30 pm', or just the day for older food that has no time. */
export const formatDayTime = (day, time) => (time ? `${formatDay(day)}, ${formatTime(time)}` : formatDay(day));

/** The same inside a sentence: 'tomorrow at 1:30 pm'. */
export const dayTimeInText = (day, time) => (time ? `${dayInText(day)} at ${formatTime(time)}` : dayInText(day));
