import { WifiOff } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useIsOnline } from '../hooks/device.js';

/** Tells the user when the connection is gone or a new version is ready. */
export function AppStatus() {
  const isOnline = useIsOnline();
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW();
  return (
    <>
      {!isOnline && (
        <p role="status" className="flex items-center justify-center gap-2 bg-ink px-4 py-2 text-sm font-medium text-white">
          <WifiOff className="size-4" aria-hidden="true" /> You are offline. Showing saved food.
        </p>
      )}
      {needRefresh && (
        <div role="status" className="fixed inset-x-4 bottom-44 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink py-2.5 pl-5 pr-2.5 text-white shadow-card md:bottom-8">
          <p className="flex-1 font-medium">A new version is ready ✨</p>
          <button type="button" className="min-h-11 px-2 font-semibold" onClick={() => setNeedRefresh(false)}>Later</button>
          <button type="button" className="tap min-h-11 rounded-xl bg-gold-400 px-4 font-semibold text-wood-900"
            onClick={() => updateServiceWorker(true)}>Update</button>
        </div>
      )}
    </>
  );
}
