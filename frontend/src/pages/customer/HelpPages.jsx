import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronRight, SendHorizontal } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { complaintQuery, complaintsQuery, replyToComplaint, useRefreshMine } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { LoadMore } from '../../components/LoadMore.jsx';
import { Button, Field, FormError, LoadError, Notice, Pill, Skeleton } from '../../components/ui.jsx';
import { useArea } from '../../context/AuthContext.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { formatMoment } from '../../utils/format.js';

const ORDERS = { CUSTOMER: '/orders', SELLER: '/seller/orders', DELIVERY: '/delivery/orders' };
const StatePill = ({ status }) => (status === 'OPEN' ? <Pill>Open</Pill> : <Pill tone="done">Solved</Pill>);

export function HelpPage() {
  useTitle('Help');
  const area = useArea();
  const query = useInfiniteQuery(complaintsQuery());
  const complaints = allOf(query, 'complaints');
  return (
    <Page title="Help" fallback={`${area}/account`}>
      {query.isPending && <Skeleton className="h-24 rounded-3xl" />}
      {query.isError && !complaints.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !complaints.length && (
        <Notice emoji="🤗" title="No questions so far" action={<Button to={area ? '/delivery/mine' : '/orders'} variant="dark">{area ? 'My deliveries' : 'My orders'}</Button>}>
          Something wrong with an order? Open it and tap “Get help with this order”.
        </Notice>
      )}
      <div className="flex flex-col gap-3">
        {complaints.map((complaint) => (
          <Link key={complaint.id} to={`${area}/help/${complaint.id}`} viewTransition className="tap flex items-center gap-3 rounded-3xl bg-white p-4 shadow-card">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-lg font-bold">{complaint.title}</span>
              <span className="text-sm text-muted">Order {complaint.orderNumber} · {formatMoment(complaint.createdAt)}</span>
            </span>
            <StatePill status={complaint.status} />
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
        ))}
      </div>
      <LoadMore query={query} />
    </Page>
  );
}

export function ComplaintPage() {
  const { id } = useParams();
  const area = useArea();
  const { data: complaint, error, isPending, refetch } = useQuery(complaintQuery(id));
  useTitle('Help');
  return (
    <Page title={complaint ? `Order ${complaint.orderNumber}` : 'Help'} fallback={`${area}/help`}>
      {isPending && <Skeleton className="h-60 rounded-3xl" />}
      {error && !complaint && <LoadError error={error} retry={refetch} />}
      {complaint && (
        <>
          <div className="flex items-center justify-between gap-4">
            <Link className="font-display text-xl font-bold" viewTransition
              to={`${ORDERS[complaint.raisedAs]}/${complaint.orderId}`}>
              {complaint.title}
            </Link>
            <StatePill status={complaint.status} />
          </div>
          <ol className="my-5 flex flex-col gap-3">
            {complaint.messages.map((message) => <Message key={message.id} message={message} isOwn={!message.fromAdmin} />)}
          </ol>
          {complaint.status === 'OPEN'
            ? <Reply id={complaint.id} />
            : <p className="text-center text-muted">This question is closed.</p>}
        </>
      )}
    </Page>
  );
}

export function Message({ message, isOwn, author = 'Mane Ruchi team' }) {
  const side = isOwn
    ? 'self-end rounded-br-md bg-wood-800 text-white'
    : 'self-start rounded-bl-md bg-white shadow-card';
  return (
    <li className={`max-w-[85%] rounded-3xl px-4 py-3 ${side}`}>
      {!isOwn && <p className="text-sm font-bold text-wood-700">{author}</p>}
      <p className="whitespace-pre-line wrap-break-word text-lg leading-snug">{message.body}</p>
      <p className="mt-0.5 text-right text-xs opacity-80">{formatMoment(message.createdAt)}</p>
    </li>
  );
}

function Reply({ id }) {
  const refresh = useRefreshMine();
  const form = useForm({ message: '' }, async ({ message }) => {
    await replyToComplaint(id, message);
    await refresh();
    form.set('message', '');
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3">
      <FormError>{form.message}</FormError>
      <Field label="Your reply" multiline maxLength={2000} {...form.field('message')} />
      <Button type="submit" busy={form.busy} className="self-end"><SendHorizontal className="size-5" aria-hidden="true" /> Send</Button>
    </form>
  );
}
