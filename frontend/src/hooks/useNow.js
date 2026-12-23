import { useSyncExternalStore } from 'react';

// One timer for the whole page, however many countdowns are showing.
const listeners = new Set();
let timer = null;

function subscribe(listener) {
  listeners.add(listener);
  timer ??= setInterval(() => listeners.forEach((call) => call()), 1000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const currentSecond = () => Math.floor(Date.now() / 1000);

/** The time now, in milliseconds, updated every second. */
export const useNow = () => useSyncExternalStore(subscribe, currentSecond) * 1000;
