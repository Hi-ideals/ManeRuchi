import { useQuery } from '@tanstack/react-query';
import { Ban, ReceiptText, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  deleteUser, partnerApplicationQuery, reviewPartner, reviewSeller, sellerApplicationQuery, setUserStatus, userQuery,
} from '../../api/admin.js';
import { useChange, useRefreshMine } from '../../api/mine.js';
import { showToast } from '../../components/toast.jsx';
import { useForm } from '../../hooks/useForm.js';
import { AdminList, ListTools, ReasonForm, StatTile, Two } from '../../components/admin.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { Button, Card, Field, FormError, LoadError, Pill, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page, TabPage } from '../../layouts/Page.jsx';
import { count, formatMoment, formatPrice } from '../../utils/format.js';
import { VEHICLES } from '../../utils/orders.js';
import { DOCUMENTS, DocumentPreview, VEHICLE_CHOICES } from '../delivery/ApplicationPage.jsx';

const ROLES = { USER: 'Customer', DELIVERY: 'Delivery partner', ADMIN: 'Admin' };
const APPROVAL = {
  NOT_SUBMITTED: <Pill tone="closed">Form not sent</Pill>,
  PENDING: <Pill tone="urgent">To approve</Pill>,
  APPROVED: <Pill tone="done">Approved</Pill>,
  REJECTED: <Pill tone="closed">Not approved</Pill>,
};
const Blocked = ({ status, deletedAt }) => (deletedAt
  ? <Pill tone="closed">Deleted</Pill>
  : status === 'BLOCKED' && <Pill tone="urgent">Blocked</Pill>);

const SHOW = {
  SELLERS: { sellersOnly: true },
  DELIVERY: { role: 'DELIVERY' },
  ADMIN: { role: 'ADMIN' },
  BLOCKED: { status: 'BLOCKED' },
  SELLERS_TO_APPROVE: { sellerStatus: 'PENDING' },
};

export function UsersPage() {
  useTitle('People');
  const [{ q, show }, change] = useFilters('q', 'show');
  return (
    <TabPage title="People" width="max-w-6xl">
      <ListTools search={q} onSearch={(next) => change({ q: next })} placeholder="Name, phone, email or kitchen"
        options={[['', 'Everyone'], ['SELLERS_TO_APPROVE', 'Sellers to approve'], ['SELLERS', 'Sellers'], ['DELIVERY', 'Delivery partners'], ['ADMIN', 'Admins'], ['BLOCKED', 'Blocked']]}
        value={show} onChoose={(next) => change({ show: next })} />
      <AdminList name="users" params={{ q, ...SHOW[show] }} to={(user) => `/admin/users/${user.id}`} columns={[
        { label: 'Name', width: 'minmax(0,1.3fr)', render: (user) => <>{user.fullName} <Blocked status={user.status} deletedAt={user.deletedAt} /></> },
        { label: 'Contact', width: 'minmax(0,1.4fr)', render: (user) => (user.deletedAt ? '—' : <Two top={user.phone} bottom={user.email} />) },
        { label: 'Kind', render: (user) => {
          if (user.kitchenName) return <Two top="Seller" bottom={user.kitchenName} />;
          if (user.sellerStatus === 'PENDING') return <Pill tone="urgent">Wants to sell</Pill>;
          return ROLES[user.role];
        } },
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
        options={[['', 'All'], ['PENDING', 'To approve'], ['NOT_SUBMITTED', 'Form not sent'], ['APPROVED', 'Approved'], ['ONLINE', 'Online now'], ['REJECTED', 'Not approved']]}
        value={status} onChoose={(next) => change({ status: next })} />
      <AdminList name="delivery-partners" items="partners" params={{ q, ...params }} to={(partner) => `/admin/users/${partner.id}`} columns={[
        { label: 'Name', width: 'minmax(0,1.3fr)', render: (partner) => <>{partner.fullName} <Blocked status={partner.status} /></> },
        { label: 'Phone', render: (partner) => partner.phone },
        { label: 'Vehicle', render: (partner) => (partner.vehicleType ? `${VEHICLES[partner.vehicleType]} ${partner.vehicleNumber ?? ''}` : '—') },
        { label: 'PIN code', width: '80px', render: (partner) => partner.pincode ?? '—' },
        { label: 'Deliveries now', width: '110px', render: (partner) => partner.activeDeliveries },
        { label: 'State', render: (partner) => <>{APPROVAL[partner.applicationStatus]} {partner.isOnline && <Pill tone="done">Online</Pill>}</> },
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
      {partner && <Application user={user} />}
      {user.sellerStatus && <SellerApplication user={user} />}
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <Pill>{ROLES[user.role]}</Pill>
          <Blocked status={user.status} deletedAt={user.deletedAt} />
          {partner && APPROVAL[partner.applicationStatus]}
        </div>
        {user.deletedAt
          ? <p className="mt-3 text-lg text-muted">Contact details erased</p>
          : (
            <>
              <p className="mt-3 text-lg"><a href={`tel:+91${user.phone}`} className="font-semibold underline underline-offset-4">{user.phone}</a></p>
              <p className="wrap-break-word text-lg">{user.email}</p>
            </>
          )}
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
      {partner && partner.vehicleType && (
        <Card>
          <h2 className="text-xl">{VEHICLES[partner.vehicleType]} {partner.vehicleNumber ?? 'Bicycle'}</h2>
          <p className="text-muted">Works around {partner.pincode} · {partner.isOnline ? 'Online now' : 'Offline'}</p>
        </Card>
      )}
      {user.deletedAt && (
        <p className="rounded-2xl bg-wood-50 p-4 text-muted">
          This account was deleted {formatMoment(user.deletedAt)}. Their personal details are gone; their past orders and payments are kept.
        </p>
      )}
      {user.role !== 'ADMIN' && !user.deletedAt && (
        <div className="flex flex-wrap gap-2">
          {user.role === 'USER' && (
            <Button variant="outline" to={`/admin/orders?q=${user.phone}`}><ReceiptText className="size-5" aria-hidden="true" /> Their orders</Button>
          )}
          {user.status === 'BLOCKED'
            ? (
              <Button variant="outline" busy={status.isPending} onClick={() => status.mutate('ACTIVE')}>
                {!status.isPending && <ShieldCheck className="size-5" aria-hidden="true" />} Unblock
              </Button>
            )
            : <BlockButton name={user.fullName} busy={status.isPending} onConfirm={() => status.mutate('BLOCKED')} />}
          <DeletePerson user={user} />
        </div>
      )}
    </div>
  );
}

/**
 * A delivery partner's approval form: what they sent, their documents, and the admin's answer.
 * Only a sent form can be answered; a form that was not approved comes back once it is fixed.
 */
function Application({ user }) {
  const { data: application } = useQuery(partnerApplicationQuery(user.id));
  const sheet = useSheet('reject');
  const review = useChange((body) => reviewPartner(user.id, body), 'Saved ✅');
  if (!application) return <Skeleton className="h-60 rounded-3xl" />;
  const { status, details } = application;
  if (status === 'NOT_SUBMITTED') {
    return (
      <section className="rounded-3xl bg-wood-50 p-5">
        <h2 className="text-xl">Approval form not sent yet 📝</h2>
        <p className="leading-snug text-muted">They made an account but have not sent their details and documents. Nothing to check yet.</p>
      </section>
    );
  }
  const vehicle = VEHICLE_CHOICES.find(([value]) => value === details.vehicleType);
  const toAnswer = status === 'PENDING';
  return (
    <section className={`rounded-3xl p-5 ${toAnswer ? 'bg-gold-100' : 'bg-white shadow-card'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl">{toAnswer ? 'Approval form to check' : 'Approval form'}</h2>
        {APPROVAL[status]}
      </div>
      {application.submittedAt && <p className="text-sm text-muted">Sent {formatMoment(application.submittedAt)}</p>}
      {status === 'REJECTED' && <p className="mt-2 font-semibold text-clay-700">Not approved: {application.rejectionReason}. They can fix it and send it again.</p>}
      <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <Detail label="Home address">{details.address}</Detail>
        <Detail label="Date of birth">{details.dateOfBirth}</Detail>
        <Detail label="Vehicle">{vehicle ? `${vehicle[1]} ${vehicle[2]}` : '—'} {details.vehicleNumber}</Detail>
        <Detail label="Driving licence">{details.licenceNumber ?? 'Not needed for a bicycle'}</Detail>
        <Detail label="Aadhaar">XXXX XXXX {details.aadhaarLast4}</Detail>
        <Detail label="Works around">{details.pincode}</Detail>
      </dl>
      <h3 className="mt-5 font-display text-lg font-bold">Documents</h3>
      <p className="text-sm text-muted">Tap one to open it large. Check the name and photo match the person.</p>
      <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {application.requiredDocuments.map((kind) => (
          <figure key={kind} className="flex flex-col gap-1">
            <DocumentPreview kind={kind} uploadedAt={application.documents[kind]?.uploadedAt}
              path={`/admin/delivery-partners/${user.id}/documents/${kind}`} small />
            <figcaption className="text-sm font-semibold">{DOCUMENTS[kind].label}</figcaption>
          </figure>
        ))}
      </div>
      {toAnswer && (
        <>
          <p className="mt-5 leading-snug">Call them and check their documents before you approve. They can deliver right after that.</p>
          <div className="mt-3 flex gap-2">
            <Button busy={review.isPending} onClick={() => review.mutate({ decision: 'APPROVED' })}>Approve</Button>
            <Button variant="quiet" onClick={sheet.open}>Refuse</Button>
          </div>
        </>
      )}
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="Refuse this form?">
        {sheet.isOpen && (
          <ReasonForm submitLabel="Refuse" hint="They read this, so say what to fix, like “The licence photo is blurry”."
            onSubmit={async (reason) => { await review.mutateAsync({ decision: 'REJECTED', reason }); sheet.close(); }} />
        )}
      </Sheet>
    </section>
  );
}

const Detail = ({ label, children }) => (
  <div>
    <dt className="text-sm text-muted">{label}</dt>
    <dd className="font-semibold">{children}</dd>
  </div>
);

const CONFIRM_WORD = 'DELETE';

/**
 * Deletes a person after the admin types DELETE. With no orders or money history they leave the
 * database completely; otherwise their details are erased and their records stay.
 */
function DeletePerson({ user }) {
  const sheet = useSheet('delete-person');
  const navigate = useNavigate();
  const refresh = useRefreshMine();
  const form = useForm({ word: '' }, async () => {
    const { result } = await deleteUser(user.id);
    showToast(result.kind === 'DELETED' ? `${user.fullName} was deleted completely` : `${user.fullName}'s details were erased`);
    sheet.closeThen(() => navigate('/admin/users', { replace: true }));
    refresh();
  });
  const ready = form.values.word.trim().toUpperCase() === CONFIRM_WORD;
  return (
    <>
      <Button className="bg-clay-600! text-white! hover:bg-clay-700!" onClick={sheet.open}>
        <Trash2 className="size-5" aria-hidden="true" /> Delete this person
      </Button>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title={`Delete ${user.fullName}?`}>
        <form {...form.formProps} className="flex flex-col gap-4">
          <div className="rounded-2xl bg-clay-50 p-4 leading-snug text-clay-700">
            <p className="font-semibold">This cannot be undone.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>They are logged out at once and can never log in again.</li>
              <li>With no orders or payments: everything about them is removed.</li>
              <li>With past orders or payments: their name, phone, email, addresses, bank details, documents and food photos are erased. The orders and money records stay, as “Deleted user”.</li>
            </ul>
          </div>
          <FormError>{form.message}</FormError>
          <Field label={`Type ${CONFIRM_WORD} to confirm`} autoComplete="off" autoCapitalize="characters" {...form.field('word')} />
          <Button type="submit" busy={form.busy} disabled={!ready || form.busy} className="bg-clay-600! text-white! hover:bg-clay-700!">
            <Trash2 className="size-5" aria-hidden="true" /> Delete for good
          </Button>
        </form>
      </Sheet>
    </>
  );
}

/** Blocking asks twice: the first tap asks, the second one blocks. */
function BlockButton({ name, busy, onConfirm }) {
  const [sure, setSure] = useState(false);
  return (
    <Button variant="outline" busy={busy} onBlur={() => setSure(false)} onClick={() => (sure ? onConfirm() : setSure(true))}>
      {!busy && <Ban className="size-5" aria-hidden="true" />} {sure ? `Tap again to block ${name}` : 'Block this account'}
    </Button>
  );
}

/** Someone's seller approval form: their details, photo and Aadhaar card, and the admin's answer. */
function SellerApplication({ user }) {
  const { data: application } = useQuery(sellerApplicationQuery(user.id));
  const sheet = useSheet('reject-seller');
  const review = useChange((body) => reviewSeller(user.id, body), 'Saved ✅');
  if (!application) return <Skeleton className="h-60 rounded-3xl" />;
  const { status, details } = application;
  const toAnswer = status === 'PENDING';
  // Kitchens from before the form have no details to show.
  if (status === 'APPROVED' && !details.address) return null;
  return (
    <section className={`rounded-3xl p-5 ${toAnswer ? 'bg-gold-100' : 'bg-white shadow-card'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl">{toAnswer ? 'Seller form to check 👩‍🍳' : 'Seller form'}</h2>
        {APPROVAL[status]}
      </div>
      {application.submittedAt && <p className="text-sm text-muted">Sent {formatMoment(application.submittedAt)}</p>}
      {status === 'REJECTED' && <p className="mt-2 font-semibold text-clay-700">Not approved: {application.rejectionReason}. They can fix it and send it again.</p>}
      <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-3">
        <Detail label="Home address">{details.address}</Detail>
        <Detail label="Date of birth">{details.dateOfBirth}</Detail>
        <Detail label="Aadhaar">XXXX XXXX {details.aadhaarLast4}</Detail>
      </dl>
      <h3 className="mt-5 font-display text-lg font-bold">Photos</h3>
      <p className="text-sm text-muted">Tap one to open it large. Check the name and face match the person.</p>
      <div className="mt-2 grid max-w-lg grid-cols-2 gap-3">
        {application.requiredDocuments.map((kind) => (
          <figure key={kind} className="flex flex-col gap-1">
            <DocumentPreview kind={kind} uploadedAt={application.documents[kind]?.uploadedAt}
              path={`/admin/sellers/${user.id}/documents/${kind}`} small />
            <figcaption className="text-sm font-semibold">{DOCUMENTS[kind].label}</figcaption>
          </figure>
        ))}
      </div>
      {toAnswer && (
        <>
          <p className="mt-5 leading-snug">Call them and check their photos before you approve. They can open a kitchen and sell right after that.</p>
          <div className="mt-3 flex gap-2">
            <Button busy={review.isPending} onClick={() => review.mutate({ decision: 'APPROVED' })}>Approve</Button>
            <Button variant="quiet" onClick={sheet.open}>Refuse</Button>
          </div>
        </>
      )}
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="Refuse this seller form?">
        {sheet.isOpen && (
          <ReasonForm submitLabel="Refuse" hint="They read this, so say what to fix, like “Your photo is too dark”."
            onSubmit={async (reason) => { await review.mutateAsync({ decision: 'REJECTED', reason }); sheet.close(); }} />
        )}
      </Sheet>
    </section>
  );
}
