import { useEffect, useRef } from 'react';
import { currentToken, refreshSession } from '../api/client.js';
import { useRefreshMine } from '../api/mine.js';
import { usePushSync } from '../api/push.js';
import { useAuth } from '../context/AuthContext.jsx';
import { notificationLink } from '../utils/notifications.js';
import { showToast } from './toast.jsx';

/** Keeps a live connection while someone is logged in, and refreshes the page on news. */
export function Live() {
  const { user } = useAuth();
  const refresh = useRefreshMine();
  const onNews = useRef(refresh);
  useEffect(() => { onNews.current = refresh; });

  const userId = user?.id;
  const role = user?.role;
  usePushSync(userId);
  useEffect(() => {
    if (!userId) return undefined;
    let socket;
    let ended = false;
    let triedAgain = false;
    (async () => {
      const { io } = await import('socket.io-client');
      if (ended) return;
      socket = io({ auth: (send) => { currentToken().then((token) => send({ token })); } });
      socket.on('connect', () => { triedAgain = false; });
      socket.io.on('reconnect', () => onNews.current()); // Something may have happened meanwhile.
      socket.on('notification', (notification) => {
        onNews.current();
        const link = notificationLink(notification, role);
        // Browsers allow vibration only after the first touch.
        if (notification.type === 'DELIVERY_REQUEST' && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(300);
        // The page it is about shows the news by itself.
        const { pathname } = window.location;
        const isShown = pathname === link || (notification.type.startsWith('COMPLAINT_') && pathname.startsWith(`${link}/`));
        if (!isShown) showToast(notification.title, link);
      });
      socket.on('delivery:closed', () => onNews.current());
      socket.on('connect_error', async () => {
        // Still active means a network problem, which the library retries by itself.
        if (socket.active || triedAgain) return;
        triedAgain = true;
        await refreshSession().then(() => { if (!ended) socket.connect(); }).catch(() => {});
      });
    })().catch(() => {}); // Without live messages the app still works.
    return () => {
      ended = true;
      socket?.disconnect();
    };
  }, [userId, role]);
  return null;
}
