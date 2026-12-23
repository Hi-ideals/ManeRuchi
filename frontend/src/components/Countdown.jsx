import { useNow } from '../hooks/useNow.js';

const pad = (number) => String(number).padStart(2, '0');

/** '2d 04 : 05 : 09', '04 : 05 : 09'. */
export function clockText(milliseconds) {
  let seconds = Math.floor(milliseconds / 1000);
  const days = Math.floor(seconds / 86_400);
  seconds %= 86_400;
  const clock = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map(pad).join(' : ');
  return days ? `${days}d ${clock}` : clock;
}

/** '2 days 4 hours 5 minutes', for screen readers. */
function spokenText(milliseconds) {
  const minutes = Math.ceil(milliseconds / 60_000);
  const parts = [[Math.floor(minutes / 1440), 'day'], [Math.floor((minutes % 1440) / 60), 'hour'], [minutes % 60, 'minute']];
  return parts.filter(([number]) => number).map(([number, word]) => `${number} ${word}${number === 1 ? '' : 's'}`).join(' ');
}

/**
 * A live "ticket" counting down to the order deadline, every second.
 * Gold normally; red, with "Hurry", in the last six hours.
 */
export function Countdown({ deadline, className = '' }) {
  const now = useNow();
  const left = new Date(deadline) - now;
  const urgent = left > 0 && left < 6 * 3_600_000;
  const ticket = left <= 0 ? 'border-wood-200 bg-wood-50' : urgent ? 'border-clay-500 bg-clay-50' : 'border-gold-400 bg-[#fffdf6]';
  const watch = left <= 0 ? 'bg-wood-100' : urgent ? 'animate-pulse bg-clay-500' : 'bg-gold-400';
  // A container, so that the ticket is smaller in narrow cards and bigger where there is room.
  return (
    <span className={`@container block ${className}`}>
      <span role={left > 0 ? 'timer' : undefined} aria-label={left > 0 ? `Orders close in ${spokenText(left)}` : undefined}
        className={`flex items-center gap-2 rounded-2xl border-2 border-dashed px-2 py-1.5 @3xs:gap-3 @3xs:px-3 @2xs:gap-3 @2xs:px-3 @2xs:py-2 ${ticket}`}>
        <span className={`grid size-9 shrink-0 place-items-center rounded-full text-lg shadow-sm @3xs:size-11 @3xs:text-xl @2xs:size-12 @2xs:text-2xl ${watch}`} aria-hidden="true">
          {left > 0 ? '⏱️' : '⏰'}
        </span>
        {left <= 0 ? <span className="font-display text-lg font-bold text-muted @2xs:text-xl">Orders closed</span> : (
          <span className="min-w-0 leading-none" aria-hidden="true">
            <span className="block truncate text-[0.7rem] font-bold uppercase tracking-wider text-clay-600 @3xs:text-xs">
              {urgent ? 'Hurry · closing soon' : 'Order before it closes'}
            </span>
            <span className="mt-1 block whitespace-nowrap font-display text-[1.3rem] font-extrabold leading-none tabular-nums text-wood-800 @3xs:text-[1.55rem] @2xs:text-[1.75rem]">
              {clockText(left)}
            </span>
          </span>
        )}
      </span>
    </span>
  );
}
