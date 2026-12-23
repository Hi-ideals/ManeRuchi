import { Minus, Plus } from 'lucide-react';

const STEP = 'tap grid size-12 place-items-center rounded-xl text-wood-800 disabled:opacity-35';

export function QuantityPicker({ value, max, onChange }) {
  return (
    <div className="flex shrink-0 items-center rounded-2xl border-2 border-line bg-white" role="group" aria-label="Quantity">
      <button type="button" className={STEP} aria-label="One less" disabled={value <= 1} onClick={() => onChange(value - 1)}><Minus aria-hidden="true" /></button>
      <output className="w-8 text-center font-display text-xl font-bold" aria-live="polite">{value}</output>
      <button type="button" className={STEP} aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}><Plus aria-hidden="true" /></button>
    </div>
  );
}
