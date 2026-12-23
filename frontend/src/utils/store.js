import { useSyncExternalStore } from 'react';

/** A tiny shared value that components can subscribe to with `store.use()`. */
export function createStore(initial) {
  let value = initial;
  const listeners = new Set();
  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const get = () => value;
  return {
    get,
    set(next) {
      value = next;
      listeners.forEach((listener) => listener());
    },
    use: () => useSyncExternalStore(subscribe, get),
  };
}

/** Storage can be blocked, for example in private windows. The app must still work. */
export const storage = {
  read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch { /* Not saved, only remembered until the page closes. */ }
  },
};

export function createSavedStore(key) {
  const store = createStore(storage.read(key));
  return {
    ...store,
    set(value) {
      storage.write(key, value);
      store.set(value);
    },
  };
}
