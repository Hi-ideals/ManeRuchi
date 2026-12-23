import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { useParams } from 'react-router';
import { answerComplaint, complaintQuery } from '../../api/admin.js';
import { useRefreshMine } from '../../api/mine.js';
import { AdminList, ListTools, Two } from '../../components/admin.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Field, FormError, LoadError, Pill, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page, TabPage } from '../../layouts/Page.jsx';
import { formatMoment } from '../../utils/format.js';
import { Message } from '../customer/HelpPages.jsx';

const FROM = { CUSTOMER: 'Customer', SELLER: 'Seller', DELIVERY: 'Delivery partner' };
const StatePill = ({ status }) => (status === 'OPEN' ? <Pill tone="urgent">Open</Pill> : <Pill tone="done">Solved</Pill>);

export function ComplaintsPage() {
  useTitle('Complaints');
  const [{ show }, change] = useFilters('show');
  return (
    <TabPage title="Complaints" width="max-w-6xl">
      <ListTools options={[['', 'Open'], ['RESOLVED', 'Solved']]} value={show} onChoose={(next) => change({ show: next })} />
      <AdminList name="complaints" params={{ status: show || 'OPEN' }} empty="No complaints" to={(complaint) => `/admin/complaints/${complaint.id}`} columns={[
        { label: 'From', render: (complaint) => <Two top={complaint.raisedBy} bottom={FROM[complaint.raisedAs]} /> },
        { label: 'About', width: 'minmax(0,1.5fr)', render: (complaint) => <Two top={complaint.title} bottom={complaint.orderNumber} /> },
        { label: 'When', render: (complaint) => formatMoment(complaint.createdAt) },
        { label: 'State', width: '100px', render: (complaint) => <StatePill status={complaint.status} /> },
      ]} />
    </TabPage>
  );
}

export function AdminComplaintPage() {
  const { id } = useParams();
  const { data: complaint, error, isPending, refetch } = useQuery(complaintQuery(id));
  useTitle('Complaint');
  return (
    <Page title={complaint ? complaint.raisedBy : 'Complaint'} fallback="/admin/complaints">
      {isPending && <Skeleton className="h-60 rounded-3xl" />}
      {error && !complaint && <LoadError error={error} retry={refetch} />}
      {complaint && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-lg leading-tight"><Two top={complaint.title} bottom={`${FROM[complaint.raisedAs]} · ${complaint.orderNumber}`} /></p>
            <div className="flex items-center gap-2">
              <StatePill status={complaint.status} />
              <Button to={`/admin/orders/${complaint.orderId}`} variant="outline" className="min-h-11! text-base!">Open the order</Button>
            </div>
          </div>
          <ol className="my-5 flex flex-col gap-3">
            {complaint.messages.map((message) => (
              <Message key={message.id} message={message} isOwn={message.fromAdmin} author={complaint.raisedBy} />
            ))}
          </ol>
          {complaint.status === 'OPEN'
            ? <Answer id={complaint.id} />
            : <p className="text-center text-muted">Solved on {formatMoment(complaint.resolvedAt)}.</p>}
        </>
      )}
    </Page>
  );
}

function Answer({ id }) {
  const refresh = useRefreshMine();
  const isSolved = useRef(false);
  const form = useForm({ message: '' }, async ({ message }) => {
    await answerComplaint(id, message, isSolved.current);
    await refresh();
    form.set('message', '');
    if (isSolved.current) showToast('Solved 🤝');
  });
  const submitAs = (solved) => ({ type: 'submit', onClick: () => { isSolved.current = solved; } });
  return (
    <form {...form.formProps} className="flex flex-col gap-3">
      <FormError>{form.message}</FormError>
      <Field label="Your answer" multiline maxLength={2000} hint="To give money back, open the order and refund it there." {...form.field('message')} />
      <div className="flex flex-wrap gap-2">
        <Button {...submitAs(false)} busy={form.busy}>Send</Button>
        <Button {...submitAs(true)} variant="outline" disabled={form.busy}>Send and mark as solved</Button>
      </div>
    </form>
  );
}
