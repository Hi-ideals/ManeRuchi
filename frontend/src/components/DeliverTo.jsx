import { ChevronDown, MapPin } from 'lucide-react';
import { useState } from 'react';
import { useSheet } from '../hooks/useSheet.js';
import { createSavedStore } from '../utils/store.js';
import { Sheet } from './Sheet.jsx';
import { Button, Field } from './ui.jsx';

const pinStore = createSavedStore('lf-pin');
/** The PIN code food must be deliverable to, or null for everywhere. */
export const useDeliveryPin = pinStore.use;

export function DeliverTo({ className = '' }) {
  const pin = useDeliveryPin();
  const sheet = useSheet('deliver-to');
  return (
    <>
      {/* A pill: the pin in a gold circle, where the food goes, and an arrow to change it. */}
      <button type="button" onClick={sheet.open} aria-label={pin ? `Deliver to ${pin}. Change` : 'Choose where to deliver'}
        className={`tap group inline-flex min-h-11 items-center gap-2 rounded-full bg-black/20 py-1 pl-1 pr-2 text-left ring-1 ring-white/15 transition-colors hover:bg-black/30 hover:ring-gold-400/60 ${className}`}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gold-400 text-wood-900 shadow-sm">
          <MapPin className="size-[1.15rem]" aria-hidden="true" />
        </span>
        <span className="leading-none">
          <span className="block text-[0.65rem] font-bold uppercase tracking-wider text-gold-300">Deliver to</span>
          <span className="mt-0.5 block font-display font-bold">{pin ?? 'Enter PIN code'}</span>
        </span>
        <span className="grid size-6 place-items-center rounded-full bg-white/10 transition-transform duration-200 group-hover:translate-y-0.5">
          <ChevronDown className="size-4" aria-hidden="true" />
        </span>
      </button>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="Where should we deliver? 📍">
        <PinForm key={String(sheet.isOpen)} pin={pin} onDone={sheet.close} />
      </Sheet>
    </>
  );
}

function PinForm({ pin, onDone }) {
  const [value, setValue] = useState(pin ?? '');
  const [error, setError] = useState('');
  const save = (next) => { pinStore.set(next); onDone(); };
  const submit = (event) => {
    event.preventDefault();
    if (/^[1-9]\d{5}$/.test(value)) save(value);
    else setError('Enter a 6-digit PIN code, like 560041.');
  };
  return (
    <form onSubmit={submit} noValidate>
      <Field label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="560041"
        value={value} error={error} hint="You will only see food from kitchens that deliver there."
        onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))} />
      <Button type="submit" className="mt-5 w-full">Show food near me</Button>
      {pin && <Button variant="quiet" className="mt-2 w-full" onClick={() => save(null)}>Show food everywhere</Button>}
    </form>
  );
}
