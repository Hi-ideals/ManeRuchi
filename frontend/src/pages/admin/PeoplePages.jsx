import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { reviewPartner, setUserStatus, userQuery } from '../../api/admin.js';
import { useChange } from '../../api/mine.js';
import { AdminList, ListTools, ReasonForm, StatTile, Two } from '../../components/admin.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { Button, Card, ConfirmButton, LoadError, Pill, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page, TabPage } from '../../layouts/Page.jsx';
import { count, formatMoment, formatPrice } from '../../utils/format.js';
import { VEHICLES } from '../../utils/orders.js';

const ROLES = { USER: 'Customer', DELIVERY: 'Delivery partner', ADMIN: 'Admin' };
const APPROVAL = {
  PENDING: <Pill tone="urgent">To approve</Pill>,
  APPROVED: <Pill tone="done">Approved</Pill>,
  REJECTED: <Pill tone="closed">Not approved</Pill>,
};
const Blocked = ({ status }) => status === 'BLOCKED' && <Pill tone="urgent">Blocked</Pill>;

const SHOW = {
  SELLERS: { sellersOnly: true },
  DELIVERY: { role: 'DELIVERY' },
  ADMIN: { role: 'ADMIN' },
  BLOCKED: { status: 'BLOCKED' },
};

export function UsersPage() {
  useTitle('People');
  const [{ q, show }, change] = useFilters('q', 'show');
  return (
    <TabPage title="People" width="max-w-6xl">
      <ListTools search={q} onSearch={(next) => change({ q: next })} placeholder="Name, phone, email or kitchen"
        options={[['', 'Everyone'], ['SELLERS', 'Sellers'], ['DELIVERY', 'Delivery partners'], ['ADMIN', 'Admins'], ['BLOCKED', 'Blocked']]}
        value={show} onChoose={(next) => change({ show: next })} />
      <AdminList name="users" params={{ q, ...SHOW[show] }} to={(user) => `/admin/users/${user.id}`} columns={[
        { label: 'Name', width: 'minmax(0,1.3fr)', render: (user) => <>{user.fullName} <Blocked status={user.status} /></> },
        { label: 'Contact', width: 'minmax(0,1.4fr)', render: (user) => <Two top={user.phone} bottom={user.email} /> },
        { label: 'Kind', render: (user) => (user.kitchenName ? <Two top="Seller" bottom={user.kitchenName} /> : ROLES[user.role]) },
        { label: 'Joined', render: (user) => formatMoment(user.createdAt) },
      ]} />
    </TabPage>
  );
}

export function PartnersPage() {
  useTitle('Delivery partners');
  const [{ q, status }, change] = useFilters('q', 'status');
  const params = status === 'ONLINE' ? { online: true } : { status };
  return (
    <TabPage title="Delivery partners" width="max-w-6xl">
      <ListTools search={q} onSearch={(next) => change({ q: next })} placeholder="Name, phone or PIN code"
        options={[['', 'All'], ['PENDING', 'To approve'], ['APPROVED', 'Approved'], ['ONLINE', 'Online now'], ['REJECTED', 'Not approved']]}
        value={status} onChoose={(next) => change({ status: next })} />
      <AdminList name="delivery-partners" items="partners" params={{ q, ...params }} to={(partner) => `/admin/users/${partner.id}`} columns={[
        { label: 'Name', width: 'minmax(0,1.3fr)', render: (partner) => <>{partner.fullName} <Blocked status={partner.status} /></> },
        { label: 'Phone', render: (partner) => partner.phone },
        { label: 'Vehicle', render: (partner) => `${VEHICLES[partner.vehicleType]} ${partner.vehicleNumber ?? ''}` },
        { label: 'PIN code', width: '80px', render: (partner) => partner.pincode },
        { label: 'Deliveries now', width: '110px', render: (partner) => partner.activeDeliveries },
        { label: 'State', render: (partner) => <>{APPROVAL[partner.approvalStatus]} {partner.isOnline && <Pill tone="done">Online</Pill>}</> },
      ]} />
    </TabPage>
  );
}

export function UserPage() {
  const { id } = useParams();
  const { data: user, error, isPending, refetch } = useQuery(userQuery(id));
  const title = user?.fullName ?? 'Person';
  useTitle(title);
  return (
    <Page title={title} fallback="/admin/users" width="max-w-4xl">
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !user && <LoadError error={error} retry={refetch} />}
      {user && <User user={user} />}
    </Page>
  );
}

function User({ user }) {
  const status = useChange((next) => setUserStatus(user.id, next), 'Saved ✅');
  const { partner, seller } = user;
  return (
    <div className="flex flex-col gap-5">
      {partner && partner.approvalStatus !== 'APPROVED' && <Review user={user} />}
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <Pill>{ROLES[user.role]}</Pill>
          <Blocked status={user.status} />
          {partner && APPROVAL[partner.approvalStatus]}
        </div>
        <p className="mt-3 text-lg"><a href={`tel:+91${user.phone}`} className="font-semibold underline underline-offset-4">{user.phone}</a></p>
        <p className="wrap-break-word text-lg">{user.email}</p>
        <p className="text-muted">Joined {formatMoment(user.createdAt)}</p>
      </Card>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {user.role === 'USER' && <StatTile label="Bought" value={formatPrice(user.purchases.totalPaise)} note={count(user.purchases.count, 'order')} />}
        {seller && <StatTile label="Sold" value={formatPrice(user.sales.foodPaise)} note={count(user.sales.count, 'order')} />}
        {partner && <StatTile label="Delivered" value={user.deliveriesCompleted} note="orders" />}
        {(seller || partner) && <StatTile label="Still to pay them" value={formatPrice(user.duePaise)} />}
      </dl>
      {seller && (
        <Card>
          <h2 className="text-xl">{seller.kitchenName}</h2>
          <p className="text-muted">{seller.pickupAddress}, {seller.city} {seller.pincode}</p>
          {seller.description && <p className="mt-2">{seller.description}</p>}
          <Button to={`/admin/food?seller=${user.id}`} variant="outline" className="mt-4">See their food</Button>
        </Card>
      )}
      {partner && (
        <Card>
          <h2 className="text-xl">{VEHICLES[partner.vehicleType]} {partner.vehicleNumber ?? 'Bicycle'}</h2>
          <p className="text-muted">Works around {partner.pincode} · {partner.isOnline ? 'Online now' : 'Offline'}</p>
        </Card>
      )}
      {user.role !== 'ADMIN' && (
        <div className="flex flex-wrap gap-2">
          {user.role === 'USER' && <Button variant="outline" to={`/admin/orders?q=${user.phone}`}>Their orders</Button>}
          {user.status === 'BLOCKED'
            ? <Button variant="dark" busy={status.isPending} onClick={() => status.mutate('ACTIVE')}>Unblock</Button>
            : (
              <ConfirmButton busy={status.isPending} confirm={`Tap again to block ${user.fullName}`} onConfirm={() => status.mutate('BLOCKED')}>
                Block this account
              </ConfirmButton>
            )}
        </div>
      )}
    </div>
  );
}

function Review({ user }) {
  const sheet = useSheet('reject');
  const review = useChange((body) => reviewPartner(user.id, body), 'Saved ✅');
  const isNew = user.partner.approvalStatus === 'PENDING';
  return (
    <section className="rounded-3xl bg-gold-100 p-5">
      <h2 className="text-xl">{isNew ? 'New application' : 'This application was refused'}</h2>
      <p className="leading-snug">Call them and check their details before you approve. They can deliver right after that.</p>
      <div className="mt-4 flex gap-2">
        <Button busy={review.isPending} onClick={() => review.mutate({ decision: 'APPROVED' })}>Approve</Button>
        {isNew && <Button variant="quiet" onClick={sheet.open}>Refuse</Button>}
      </div>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="Refuse this application?">
        {sheet.isOpen && (
          <ReasonForm submitLabel="Refuse" hint="The applicant will read this."
            onSubmit={async (reason) => { await review.mutateAsync({ decision: 'REJECTED', reason }); sheet.close(); }} />
        )}
      </Sheet>
    </section>
  );
}
