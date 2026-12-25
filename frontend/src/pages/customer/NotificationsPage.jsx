import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { markAllRead, markRead, notificationsQuery, useChange } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { LoadMore } from '../../components/LoadMore.jsx';
import { PushRow } from '../../components/PushAlerts.jsx';
import { Button, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useArea, useAuth } from '../../context/AuthContext.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { formatMoment } from '../../utils/format.js';
import { notificationEmoji, notificationLink } from '../../utils/notifications.js';

export function NotificationsPage() {
  useTitle('Notifications');
  const navigate = useNavigate();
  const area = useArea();
  const { user } = useAuth();
  const query = useInfiniteQuery(notificationsQuery());
  const notifications = allOf(query, 'notifications');
  const unread = query.data?.pages[0].unreadCount ?? 0;
  const read = useChange(markRead);
  const readAll = useChange(markAllRead);
  const open = (notification) => {
    if (!notification.isRead) read.mutate(notification.id);
    const link = notificationLink(notification, user.role);
    if (link) navigate(link, { viewTransition: true });
  };
  return (
    <Page title="Notifications" fallback={area || '/'}>
      <div className="mb-4 overflow-hidden rounded-3xl bg-white shadow-card"><PushRow /></div>
      {query.isPending && <Skeleton className="h-60 rounded-3xl" />}
      {query.isError && !notifications.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !notifications.length && <Notice emoji="🔔" title="All quiet">News about your orders will appear here.</Notice>}
      {unread > 0 && (
        <div className="mb-2 flex justify-end">
          <Button variant="quiet" className="min-h-11! text-base!" busy={readAll.isPending} onClick={() => readAll.mutate()}>Mark all as read</Button>
        </div>
      )}
      {notifications.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-white shadow-card">
          {notifications.map((notification) => (
            <li key={notification.id}>
              <button type="button" onClick={() => open(notification)}
                className={`tap flex w-full gap-4 p-4 text-left ${notification.isRead ? '' : 'bg-gold-100/50'}`}>
                <span className="text-3xl" aria-hidden="true">{notificationEmoji(notification.type)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-lg leading-tight ${notification.isRead ? 'font-medium' : 'font-bold'}`}>{notification.title}</span>
                  <span className="block leading-snug text-muted">{notification.body}</span>
                  <span className="text-sm text-muted">{formatMoment(notification.createdAt)}</span>
                </span>
                {!notification.isRead && <span className="mt-2 size-3 shrink-0 rounded-full bg-clay-500"><span className="sr-only">New</span></span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <LoadMore query={query} />
    </Page>
  );
}
