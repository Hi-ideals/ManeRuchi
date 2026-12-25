import { Share, SquarePlus } from 'lucide-react';
import { useEffect } from 'react';
import { useInstall } from '../hooks/device.js';
import { useSheet } from '../hooks/useSheet.js';
import { createSavedStore } from '../utils/store.js';
import { Sheet } from './Sheet.jsx';
import { Button } from './ui.jsx';

// Remembered on this device, so the popup appears only the first time.
const seen = createSavedStore('lf-install-popup-seen');
const DELAY_MS = 2500;

const PERKS = [
  ['⚡', 'Opens in a tap, straight from your home screen'],
  ['🔔', 'Hear at once when your food is cooked and on its way'],
  ['📦', 'Uses very little space, and no app store needed'],
];

/**
 * Offers to install the app once, a moment after someone first opens it. It shows only where
 * installing is possible and the app is not installed yet. The home page card stays as a reminder.
 */
export function InstallPopup() {
  const { mode, install } = useInstall();
  const wasSeen = seen.use();
  const sheet = useSheet('install-app');

  useEffect(() => {
    if (!mode || wasSeen) return undefined;
    const timer = setTimeout(() => {
      seen.set(true);
      sheet.open();
    }, DELAY_MS);
    return () => clearTimeout(timer);
    // Opened once; `sheet` changes with every page and must not restart the wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, wasSeen]);

  const installNow = async () => {
    sheet.close();
    await install();
  };

  return (
    <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="Get the Mane Ruchi app 📲">
      <div className="flex items-center gap-4 rounded-3xl bg-wood-800 p-4 text-white">
        <img src="/icon-192.png" alt="" className="size-16 rounded-2xl shadow-lg" />
        <div className="leading-snug">
          <p className="font-display text-xl font-bold">Mane Ruchi</p>
          <p className="text-gold-300">Homemade meals, made with love.</p>
        </div>
      </div>
      <ul className="mt-4 space-y-2.5">
        {PERKS.map(([emoji, text]) => (
          <li key={text} className="flex items-center gap-3 text-lg leading-snug">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-100 text-xl" aria-hidden="true">{emoji}</span>
            {text}
          </li>
        ))}
      </ul>
      {mode === 'ios' ? (
        <div className="mt-5 rounded-2xl bg-wood-50 p-4 text-lg leading-relaxed">
          <p className="font-semibold">To add it on iPhone:</p>
          <p>1. Tap <Share className="inline size-5 align-text-bottom" aria-label="Share" /> Share at the bottom of Safari.</p>
          <p>2. Choose <SquarePlus className="inline size-5 align-text-bottom" aria-hidden="true" /> “Add to Home Screen”.</p>
          <Button className="mt-4 w-full" onClick={sheet.close}>Got it</Button>
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-2">
          <Button className="w-full shadow-lg shadow-gold-400/40" onClick={installNow}>Install the app</Button>
          <Button variant="quiet" className="w-full" onClick={sheet.close}>Maybe later</Button>
        </div>
      )}
    </Sheet>
  );
}
