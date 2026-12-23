import { dayFromNow, dayParts } from '../utils/format.js';

/** Starts with today. Pre-ordering starts with the day, so this is the main way into the food. */
export function DayStrip({ value = '', onChange, days: count = 10, withAnyDay = true, className = '' }) {
  const days = Array.from({ length: count }, (_, index) => dayFromNow(index));
  return (
    <div role="group" aria-label="Delivery day" className={`scroll-row gap-2 ${className}`}>
      {withAnyDay && (
        <DayButton selected={!value} onClick={() => onChange('')}>
          <span className="text-2xl leading-8" aria-hidden="true">🗓️</span>
          <span className="text-sm font-semibold">Any day</span>
        </DayButton>
      )}
      {days.map((day) => {
        const { weekday, number, month } = dayParts(day);
        return (
          <DayButton key={day} selected={value === day} onClick={() => onChange(day)}>
            <span className="text-xs font-semibold">{weekday}</span>
            <span className="font-display text-2xl font-bold leading-7">{number}</span>
            <span className="text-xs">{month}</span>
          </DayButton>
        );
      })}
    </div>
  );
}

function DayButton({ selected, ...props }) {
  return (
    <button type="button" aria-pressed={selected}
      className={`tap flex h-20 min-w-18 flex-col items-center justify-center rounded-2xl border-2 px-2 transition-colors
        ${selected ? 'border-gold-400 bg-gold-400 text-wood-900' : 'border-line bg-white text-ink hover:border-wood-300'}`}
      {...props} />
  );
}
