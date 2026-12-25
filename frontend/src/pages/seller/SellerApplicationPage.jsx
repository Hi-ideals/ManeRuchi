import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Clock, FileWarning, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { kitchenQuery, saveSellerApplication, sellerApplicationQuery, submitSellerApplication, uploadSellerDocument } from '../../api/seller.js';
import { PhotoButton } from '../../components/PhotoButton.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, Field, FormError, LoadError, Skeleton } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { DOCUMENTS, DocumentPreview } from '../delivery/ApplicationPage.jsx';

const documentPath = (kind) => `/sellers/me/application/documents/${kind}`;

/**
 * Before anyone sells, an admin checks who they are. Until then Seller Mode shows this: the form
 * to fill and send, the wait for the admin, or what to fix when it was not approved.
 */
export function SellerApplicationPage() {
  useTitle('Become a seller');
  const { data: application, error, refetch } = useQuery({
    ...sellerApplicationQuery(),
    // While the admin checks it, look now and then, so the answer shows without reloading.
    refetchInterval: (query) => (query.state.data?.status === 'PENDING' ? 30_000 : false),
  });
  const queryClient = useQueryClient();
  const status = application?.status;
  // Approval opens the kitchen set-up, which the kitchen query decides.
  useEffect(() => {
    if (status === 'APPROVED') queryClient.invalidateQueries({ queryKey: kitchenQuery().queryKey });
  }, [status, queryClient]);
  if (error && !application) return <LoadError error={error} retry={refetch} />;
  if (!application) return <Skeleton className="m-4 h-96 rounded-3xl" />;
  return (
    <TabPage title="Become a seller" width="max-w-3xl">
      {status === 'PENDING' ? <Waiting application={application} /> : <Form application={application} />}
    </TabPage>
  );
}

function useSaved() {
  const queryClient = useQueryClient();
  return (data) => {
    queryClient.setQueryData(sellerApplicationQuery().queryKey, data.application);
    queryClient.invalidateQueries({ queryKey: kitchenQuery().queryKey });
  };
}

function Waiting({ application }) {
  const { details } = application;
  return (
    <div className="flex flex-col gap-5">
      <section className="flex items-start gap-4 rounded-3xl bg-gold-100 p-5">
        <Clock className="mt-1 size-8 shrink-0 text-wood-800" aria-hidden="true" />
        <div>
          <h2 className="text-2xl">Your form is with the admin ⏳</h2>
          <p className="mt-1 text-lg leading-snug">
            They check your details and may call you. You get a notification when it is done,
            and then you can open your kitchen and start selling.
          </p>
        </div>
      </section>
      <Card>
        <h2 className="text-xl">What you sent</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-3">
          <Line label="Address">{details.address}</Line>
          <Line label="Date of birth">{details.dateOfBirth}</Line>
          <Line label="Aadhaar">XXXX XXXX {details.aadhaarLast4}</Line>
        </dl>
        <div className="mt-4 grid max-w-md grid-cols-2 gap-3">
          {application.requiredDocuments.map((kind) => (
            <DocumentPreview key={kind} kind={kind} uploadedAt={application.documents[kind]?.uploadedAt} path={documentPath(kind)} small />
          ))}
        </div>
      </Card>
    </div>
  );
}

const Line = ({ label, children }) => (
  <div>
    <dt className="text-sm text-muted">{label}</dt>
    <dd className="font-semibold">{children}</dd>
  </div>
);

function Form({ application }) {
  const saved = useSaved();
  const { details, documents, requiredDocuments } = application;
  const detailsDone = Boolean(details.address && details.dateOfBirth && details.aadhaarLast4);
  const missing = requiredDocuments.filter((kind) => !documents[kind]);
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      saved(await submitSellerApplication());
      showToast('Form sent. We tell you when it is checked 🙌');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      showToast(error.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {application.status === 'REJECTED' ? (
        <section className="flex items-start gap-4 rounded-3xl bg-clay-50 p-5 text-clay-700">
          <FileWarning className="mt-1 size-8 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-2xl">Your form was not approved</h2>
            <p className="mt-1 text-lg font-semibold leading-snug">{application.rejectionReason}</p>
            <p className="mt-1 leading-snug">Fix what is asked below, then send the form again.</p>
          </div>
        </section>
      ) : (
        <section className="rounded-3xl bg-wood-800 p-5 text-white">
          <h2 className="text-2xl">Sell your home-cooked food 👩‍🍳</h2>
          <p className="mt-1 text-lg leading-snug text-wood-100">
            To keep everyone safe, we first check who you are. Fill in a few details and add two photos.
            Once an admin approves them, you can open your kitchen.
          </p>
          <ol className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
            <Step done={detailsDone} number={1}>Your details</Step>
            <Step done={!missing.length} number={2}>Photos</Step>
            <Step done={false} number={3}>Send</Step>
          </ol>
        </section>
      )}

      <DetailsForm key={application.status} details={details} onSaved={saved} done={detailsDone} />

      <Card>
        <h2 className="text-xl">2. Your photos</h2>
        <p className="mt-1 text-muted">Clear photos where everything can be read. Only the admin sees them.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {requiredDocuments.map((kind) => (
            <DocumentTile key={kind} kind={kind} uploadedAt={documents[kind]?.uploadedAt} onSaved={saved} />
          ))}
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-xl">3. Send for approval</h2>
        <p className="text-muted">
          {!detailsDone || missing.length
            ? `Still needed: ${[...(detailsDone ? [] : ['your details']), ...missing.map((kind) => DOCUMENTS[kind].label.toLowerCase())].join(', ')}.`
            : 'Everything is ready. Check it once more, then send.'}
        </p>
        <Button busy={sending} disabled={!detailsDone || missing.length > 0} onClick={send} className="min-h-14 text-xl shadow-lg shadow-gold-400/40">
          {!sending && <Send className="size-5" aria-hidden="true" />} Send for approval
        </Button>
      </Card>
    </div>
  );
}

const Step = ({ done, number, children }) => (
  <li className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${done ? 'bg-leaf-50 text-leaf-700' : 'bg-white/10 text-white'}`}>
    {done ? <CircleCheck className="size-4" aria-hidden="true" /> : <span aria-hidden="true">{number}.</span>} {children}
  </li>
);

const latestBirthday = () => {
  const day = new Date();
  day.setFullYear(day.getFullYear() - 18);
  return day.toISOString().slice(0, 10);
};

function DetailsForm({ details, onSaved, done }) {
  const form = useForm(
    { address: details.address ?? '', dateOfBirth: details.dateOfBirth ?? '', aadhaarLast4: details.aadhaarLast4 ?? '' },
    async (values) => {
      onSaved(await saveSellerApplication(values));
      showToast('Details saved ✅');
    },
  );
  return (
    <Card>
      <form {...form.formProps} className="flex flex-col gap-4">
        <h2 className="flex items-center gap-2 text-xl">1. Your details {done && <CircleCheck className="size-5 text-leaf-700" aria-label="Saved" />}</h2>
        <FormError>{form.message}</FormError>
        <Field label="Home address" multiline rows={3} placeholder="House number, street, area, city" {...form.field('address')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date of birth" type="date" max={latestBirthday()} {...form.field('dateOfBirth')} />
          <Field label="Aadhaar, last 4 digits" inputMode="numeric" maxLength={4} placeholder="1234"
            hint="Only the last 4. We never ask for the full number." {...form.field('aadhaarLast4')}
            onChange={(event) => form.set('aadhaarLast4', event.target.value.replace(/\D/g, ''))} />
        </div>
        <Button type="submit" variant="dark" busy={form.busy} className="sm:self-start">Save details</Button>
      </form>
    </Card>
  );
}

function DocumentTile({ kind, uploadedAt, onSaved }) {
  const [busy, setBusy] = useState(false);
  const { label, hint } = DOCUMENTS[kind];
  const upload = async (file) => {
    setBusy(true);
    try {
      onSaved(await uploadSellerDocument(kind, file));
      showToast(`${label} added ✅`);
    } catch (error) {
      showToast(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-2xl border-2 border-wood-100 p-3">
      <DocumentPreview kind={kind} uploadedAt={uploadedAt} path={documentPath(kind)} />
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 leading-tight">
          <p className="flex items-center gap-1.5 font-semibold">{label} {uploadedAt && <CircleCheck className="size-4 text-leaf-700" aria-label="Added" />}</p>
          <p className="text-sm text-muted">{hint}</p>
        </div>
        <PhotoButton variant="outline" busy={busy} onPick={upload} className="min-h-11! shrink-0 px-3! text-base!">
          {uploadedAt ? 'Change' : 'Add'}
        </PhotoButton>
      </div>
    </div>
  );
}
