import { useId, useState } from 'react';
import { Link } from 'react-router';
import { CircleAlert, LoaderCircle } from 'lucide-react';

const BUTTONS = {
  primary: 'bg-gold-400 text-wood-900 hover:bg-gold-500',
  dark: 'bg-wood-800 text-white hover:bg-wood-900',
  outline: 'border-2 border-wood-200 bg-white text-wood-800 hover:border-wood-600',
  quiet: 'text-wood-800 hover:bg-wood-100',
};

/** Renders a link when `to` is given, otherwise a button. */
export function Button({ to, variant = 'primary', busy = false, className = '', children, ...props }) {
  const style = `tap inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 font-display text-lg
    font-semibold leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-60
    ${BUTTONS[variant]} ${className}`;
  if (to) return <Link to={to} viewTransition className={style} {...props}>{children}</Link>;
  return (
    <button type="button" className={style} disabled={busy || props.disabled} aria-busy={busy} {...props}>
      {busy && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** An input with its label and message. `multiline` gives a larger box. */
export function Field({ label, error, hint, multiline = false, className = '', ...props }) {
  const id = useId();
  const Input = multiline ? 'textarea' : 'input';
  const note = error || hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{label}</label>
      <Input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`block w-full rounded-2xl border-2 bg-white px-4 text-lg outline-none transition-colors
          ${multiline ? 'min-h-28 py-3 leading-snug field-sizing-content' : 'h-13'} disabled:bg-wood-50 disabled:text-muted
          placeholder:text-muted/70 focus:border-wood-600 ${error ? 'border-clay-600' : 'border-line'}`}
        {...props}
      />
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'font-medium text-clay-600' : 'text-muted'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-2xl bg-clay-50 px-4 py-3 font-medium text-clay-600">
      <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

export function Chip({ selected, children, className = '', ...props }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`tap inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-4
        font-semibold transition-colors ${selected
          ? 'border-wood-800 bg-wood-800 text-white'
          : 'border-line bg-white text-ink hover:border-wood-300'} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export const Skeleton = ({ className = '' }) => (
  <div className={`animate-pulse rounded-2xl bg-wood-100 ${className}`} />
);

export function Notice({ emoji, title, children, action }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-12 text-center">
      <span className="text-6xl" aria-hidden="true">{emoji}</span>
      <h2 className="mt-4 text-2xl">{title}</h2>
      <p className="mt-1.5 text-lg leading-snug text-muted">{children}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function LoadError({ error, retry }) {
  const offline = error.code === 'OFFLINE';
  return (
    <Notice
      emoji={offline ? '📡' : '🫙'}
      title={offline ? 'You are offline' : 'This did not load'}
      action={<Button variant="dark" onClick={() => retry()}>Try again</Button>}
    >
      {offline ? 'Connect to the internet, then try again.' : error.message}
    </Notice>
  );
}

/** The green square-and-dot that Indian food packets carry. All food here is vegetarian. */
export function VegMark({ label = 'Veg', withLabel = false }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-leaf-600">
      <span className="grid size-5 place-items-center rounded border-2 border-leaf-600 bg-white">
        <span className="size-2 rounded-full bg-leaf-600" />
      </span>
      <span className={withLabel ? '' : 'sr-only'}>{label}</span>
    </span>
  );
}

/** Asks for a second tap before doing something that cannot be undone. */
export function ConfirmButton({ children, confirm, onConfirm, ...props }) {
  const [sure, setSure] = useState(false);
  return (
    <Button variant="quiet" onClick={() => (sure ? onConfirm() : setSure(true))} onBlur={() => setSure(false)}
      {...props} className={`text-clay-600! ${props.className ?? ''}`}>
      {sure ? confirm : children}
    </Button>
  );
}

const TONES = {
  urgent: 'bg-clay-50 text-clay-600',
  open: 'bg-gold-100 text-wood-800',
  done: 'bg-leaf-50 text-leaf-700',
  closed: 'bg-wood-100 text-muted',
};
export const Pill = ({ tone = 'open', children }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONES[tone]}`}>{children}</span>
);

export const Card = ({ className = '', children, ...props }) => (
  <section className={`rounded-3xl bg-white p-5 shadow-card ${className}`} {...props}>{children}</section>
);

/** An on and off switch. */
export function Switch({ label, checked, onChange, ...props }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`h-10 w-18 shrink-0 rounded-full p-1 transition-colors disabled:opacity-60 ${checked ? 'bg-leaf-600' : 'bg-wood-300'}`} {...props}>
      <span className={`block size-8 rounded-full bg-white shadow-card transition-transform ${checked ? 'translate-x-8' : ''}`} />
    </button>
  );
}

/** Lines of text and amounts, with the total in bold. */
export function Bill({ lines, total }) {
  return (
    <dl className="flex flex-col gap-1.5">
      {[...lines, total].filter(Boolean).map(([label, value]) => (
        <div key={label} className={`flex justify-between gap-4 ${total?.[0] === label ? 'mt-1.5 border-t border-line pt-2.5 font-display text-xl font-bold' : ''}`}>
          <dt>{label}</dt><dd className="whitespace-nowrap">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
