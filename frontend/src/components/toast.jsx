import { Link } from 'react-router';
import { createStore } from '../utils/store.js';

const current = createStore(null);
let timer;

/** With `to`, the message gets a link to that page and stays a little longer. */
export function showToast(message, to = null) {
  clearTimeout(timer);
  current.set({ message, to });
  timer = setTimeout(() => current.set(null), to ? 6000 : 3500);
}

export const hideToast = () => current.set(null);

/** An Android-style snackbar above the bottom navigation. */
export function Toaster() {
  const toast = current.use();
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-44 z-50 flex justify-center md:bottom-8">
      {toast && (
        <p className="flex items-center gap-4 rounded-2xl bg-ink px-5 py-3.5 font-medium text-white shadow-card">
          {toast.message}
          {toast.to && (
            <Link to={toast.to} viewTransition onClick={hideToast}
              className="pointer-events-auto -my-2 py-2 font-bold text-gold-400">View</Link>
          )}
        </p>
      )}
    </div>
  );
}
