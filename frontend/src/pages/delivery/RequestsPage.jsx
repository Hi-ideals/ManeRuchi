import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { acceptRequest, deliveriesQuery, requestsQuery, setOnline } from '../../api/delivery.js';
import { partnerQuery, useChange } from '../../api/mine.js';
import { Route } from '../../components/DeliveryParts.jsx';
import { Card, ConfirmButton, LoadError, Notice, Skeleton, Switch } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { NotificationBell } from '../../layouts/NotificationBell.jsx';
import { TabPage } from '../../layouts/Page.jsx';
import { formatDayTime, formatPrice } from '../../utils/format.js';
import { PushBanner } from '../../components/PushAlerts.jsx';

export function RequestsPage() {
  useTitle('Delivery requests');
  const { data: partner } = useQuery(partnerQuery());
  const { data: requests, error, refetch } = useQuery({ ...requestsQuery(), enabled: partner.isOnline });
  const online = useChange(setOnline);
  const navigate = useNavigate();
  // Kept here and not in the card, because an accepted request leaves the list at once.
  const accept = useChange(acceptRequest, 'It is yours! 🎉');
  const take = (id) => accept.mutate(id, {
    onSuccess: () => navigate(`/delivery/orders/${id}`, { viewTransition: true }),
  });
  return (
    <TabPage title="Requests" action={<span className="md:hidden"><NotificationBell /></span>}>
      <PushBanner who="partner" className="mb-5" />
      <ToDo />
      <Card className={`mb-5 flex items-center gap-4 ${partner.isOnline ? 'bg-leaf-50!' : ''}`}>
        <span className="text-4xl" aria-hidden="true">{partner.isOnline ? '🛵' : '😴'}</span>
        <div className="flex-1 leading-tight">
          <h2 className="text-2xl">{partner.isOnline ? 'You are online' : 'You are offline'}</h2>
          <p className="text-muted">{partner.isOnline ? `Requests around ${partner.pincode}` : 'Go online to get requests.'}</p>
        </div>
        <Switch label="Online" checked={partner.isOnline} disabled={online.isPending} onChange={(next) => online.mutate(next)} />
      </Card>
      {partner.isOnline && (
        <>
          {error && !requests && <LoadError error={error} retry={refetch} />}
          {!error && !requests && <Skeleton className="h-60 rounded-3xl" />}
          {requests?.length === 0 && (
            <Notice emoji="👀" title="Waiting for orders">A new request shows up here by itself. The first to accept gets it.</Notice>
          )}
          <div className="flex flex-col gap-4">
            {requests?.map((request) => (
              <Request key={request.orderId} request={request} onAccept={take}
                isBusy={accept.isPending && accept.variables === request.orderId} disabled={accept.isPending} />
            ))}
          </div>
        </>
      )}
    </TabPage>
  );
}

function Request({ request, onAccept, isBusy, disabled }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-muted">Deliver on</p>
          <h2 className="text-2xl">{formatDayTime(request.deliveryDate, request.deliveryTime)}</h2>
        </div>
        <div className="text-right">
          <p className="text-muted">You earn</p>
          <p className="font-display text-3xl font-bold leading-none text-leaf-700">{formatPrice(request.earningPaise)}</p>
        </div>
      </div>
      <p className="mt-2 text-lg leading-snug">{request.title} × {request.quantity}</p>
      <div className="my-4"><Route pickup={request.pickup} drop={request.drop} /></div>
      <ConfirmButton variant="primary" className="w-full text-wood-900!" busy={isBusy} disabled={disabled}
        confirm="Tap again. You must deliver it."
        onConfirm={() => onAccept(request.orderId)}>
        Accept
      </ConfirmButton>
    </Card>
  );
}

/**
 * Deliveries this partner already has, accepted or given by the admin. They live in the
 * Deliveries tab, so they are pointed out here, where the partner looks first.
 */
function ToDo() {
  const { data } = useInfiniteQuery({ ...deliveriesQuery('active'), refetchInterval: 60_000 });
  const count = data?.pages[0]?.total ?? 0;
  if (!count) return null;
  return (
    <Link to="/delivery/mine" viewTransition
      className="tap mb-5 flex items-center gap-4 rounded-3xl bg-gold-400 p-4 text-wood-900 shadow-card md:p-5">
      <span className="text-4xl" aria-hidden="true">📦</span>
      <span className="flex-1 leading-tight">
        <span className="block font-display text-xl font-bold">You have {count === 1 ? '1 delivery' : `${count} deliveries`} to do</span>
        <span className="text-wood-800">Open them in Deliveries</span>
      </span>
      <ChevronRight className="size-6 shrink-0" aria-hidden="true" />
    </Link>
  );
}
