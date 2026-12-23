import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { Link } from 'react-router';
import { unreadQuery } from '../api/mine.js';
import { useArea, useAuth } from '../context/AuthContext.jsx';

export function NotificationBell() {
  const { user } = useAuth();
  const area = useArea();
  const { data: unread = 0 } = useQuery({ ...unreadQuery(), enabled: Boolean(user) });
  if (!user) return null;
  return (
    <Link to={`${area}/notifications`} viewTransition aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
      className="tap relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10">
      <Bell className="size-6" aria-hidden="true" />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-gold-400 px-1 text-center text-xs font-bold leading-5 text-wood-900">{unread > 9 ? '9+' : unread}</span>
      )}
    </Link>
  );
}
