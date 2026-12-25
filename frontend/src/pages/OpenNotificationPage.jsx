import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { api } from '../api/client.js';
import { markRead } from '../api/mine.js';
import { useAuth } from '../context/AuthContext.jsx';
import { areaOf } from '../utils/areas.js';
import { notificationLink } from '../utils/notifications.js';

/**
 * Where a tapped phone alert leads. It cannot know the right page by itself, because that
 * depends on who is signed in, so it looks the notification up and moves on.
 */
export function OpenNotificationPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) return;
    const list = `${areaOf(user.role)}/notifications`;
    api(`/notifications/${encodeURIComponent(id)}`)
      .then(({ notification }) => {
        markRead(notification.id).catch(() => {});
        navigate(notificationLink(notification, user.role) ?? list, { replace: true });
      })
      // Gone, or meant for someone who used this phone before: the list still helps.
      .catch(() => navigate(list, { replace: true }));
  }, [id, user, navigate]);

  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
  return <p className="p-8 text-center text-lg text-muted" role="status">Opening…</p>;
}
