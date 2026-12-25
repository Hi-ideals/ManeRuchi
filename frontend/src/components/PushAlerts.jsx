import { BellRing, Share } from 'lucide-react';
import { usePush } from '../api/push.js';
import { createSavedStore } from '../utils/store.js';
import { showToast } from './toast.jsx';
import { Button, Switch } from './ui.jsx';

// "Not now" hides the banner on this device for a week.
const hiddenUntil = createSavedStore('lf-push-banner-hidden');
const HIDE_MS = 7 * 86_400_000;

const WHY = {
  seller: ['Never miss an order 🔔', 'Your phone rings the moment a customer pays, even when the app is closed.'],
  partner: ['Hear about deliveries at once 🛵', 'Get new delivery requests on your phone, even when the app is closed.'],
  customer: ['Know when your food is coming 🔔', 'Get a phone alert when your food is ready and on its way.'],
  admin: ['Alerts for the admin 🔔', 'Hear at once about new forms to approve and new complaints.'],
};

const tryIt = (work) => async () => {
  try {
    await work();
  } catch (error) {
    showToast(error.message);
  }
};

/** Asks to turn on phone notifications, where that is possible and not done yet. */
export function PushBanner({ who, className = '' }) {
  const { state, busy, turnOn } = usePush();
  const hidden = Number(hiddenUntil.use()) > Date.now();
  if (hidden || !['off', 'install', 'blocked'].includes(state)) return null;
  const [title, text] = WHY[who];
  return (
    <section className={`flex items-start gap-4 rounded-3xl bg-wood-800 p-4 text-white shadow-card ${className}`}>
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-gold-400 text-wood-900">
        <BellRing className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-tight">{title}</h2>
        {state === 'blocked' && <p className="mt-1 leading-snug text-wood-100">{NOTES.blocked}</p>}
        {state === 'install' && (
          <p className="mt-1 leading-snug text-wood-100">
            On iPhone, first add the app: tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> Share, then “Add to Home Screen”. Open it from there and turn alerts on.
          </p>
        )}
        {state === 'off' && <p className="mt-1 leading-snug text-wood-100">{text}</p>}
        <div className="mt-3 flex gap-2">
          {state === 'off' && (
            <Button className="min-h-11! px-4! text-base!" busy={busy} onClick={tryIt(turnOn)}>Turn on alerts</Button>
          )}
          <Button variant="quiet" className="min-h-11! px-3! text-base! text-white!" onClick={() => hiddenUntil.set(Date.now() + HIDE_MS)}>Not now</Button>
        </div>
      </div>
    </section>
  );
}

const NOTES = {
  install: 'Add the app to your home screen first',
  blocked: 'Blocked by the browser. Tap the icon left of the web address, set Notifications to Allow, then reload.',
  unsupported: 'This browser cannot show them',
};

/** An on and off switch for the account menu. */
export function PushRow() {
  const { state, busy, turnOn, turnOff, sendTest } = usePush();
  if (state === null) return null;
  const isOn = state === 'on';
  const canSwitch = state === 'on' || state === 'off';
  return (
    <div className="flex min-h-15 items-center gap-4 px-5 py-2">
      <BellRing className="size-5 shrink-0 text-wood-700" aria-hidden="true" />
      <span className="flex-1 leading-tight">
        <span className="block text-lg font-medium">Phone alerts</span>
        <span className="block text-sm text-muted">{busy ? 'One moment…' : NOTES[state] ?? (isOn ? 'On for this device' : 'Off for this device')}</span>
        {isOn && !busy && (
          <button type="button" className="mt-1 min-h-9 text-sm font-semibold text-wood-700 underline underline-offset-2"
            onClick={tryIt(async () => { await sendTest(); showToast('Test alert sent. It should pop up in a moment.'); })}>
            Send a test alert
          </button>
        )}
      </span>
      {canSwitch && (
        <Switch label="Phone alerts" checked={isOn} disabled={busy} onChange={tryIt(isOn ? turnOff : turnOn)} />
      )}
    </div>
  );
}
