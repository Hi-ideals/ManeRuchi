import { useInstall } from '../hooks/device.js';
import { createSavedStore } from '../utils/store.js';
import { Button } from './ui.jsx';

const dismissed = createSavedStore('lf-install-dismissed');

export function InstallCard() {
  const { mode, install } = useInstall();
  const isDismissed = dismissed.use();
  if (!mode || isDismissed) return null;
  return (
    <section className="flex items-center gap-4 rounded-3xl bg-white p-4 shadow-card">
      <img src="/icon-192.png" alt="" className="size-14" />
      <div className="flex-1">
        <h2 className="text-lg">Keep Mane Ruchi on your phone 📲</h2>
        <p className="leading-snug text-muted">
          {mode === 'ios' ? 'Tap Share, then “Add to Home Screen”.' : 'Opens like an app and uses very little space.'}
        </p>
        <div className="mt-2 flex gap-2">
          {mode === 'prompt' && <Button variant="dark" className="min-h-11! px-4! text-base!" onClick={install}>Install</Button>}
          <Button variant="quiet" className="min-h-11! px-3! text-base!" onClick={() => dismissed.set(true)}>Not now</Button>
        </div>
      </div>
    </section>
  );
}
