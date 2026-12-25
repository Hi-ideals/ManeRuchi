import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Clock, FileWarning, Send } from 'lucide-react';
import { useState } from 'react';
import { applicationQuery, saveApplication, submitApplication, uploadDocument } from '../../api/delivery.js';
import { partnerQuery } from '../../api/mine.js';
import { PhotoButton } from '../../components/PhotoButton.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, Field, FormError, LoadError, Skeleton } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { usePrivateImage } from '../../hooks/usePrivateImage.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';

export const VEHICLE_CHOICES = [
  ['SCOOTER', '🛵', 'Scooter'],
  ['MOTORCYCLE', '🏍️', 'Motorcycle'],
  ['BICYCLE', '🚲', 'Bicycle'],
  ['CAR', '🚗', 'Car'],
];

/** What each document is, and how to take a good photo of it. */
export const DOCUMENTS = {
  PHOTO: { emoji: '🤳', label: 'Your photo', hint: 'A clear photo of your face, without sunglasses.' },
  AADHAAR_FRONT: { emoji: '🪪', label: 'Aadhaar card', hint: 'The front, with your photo. You may cover the first 8 digits.' },
  LICENCE: { emoji: '🚘', label: 'Driving licence', hint: 'The side with your photo and licence number.' },
};

/**
 * A partner who is not approved yet sees this instead of deliveries: the approval form to fill
 * and send, the wait for the admin, or what to fix when it was not approved.
 */
export function ApplicationPage() {
  useTitle('Approval form');
  const { data: application, error, refetch } = useQuery({
    ...applicationQuery(),
    // While the admin checks it, look now and then, so the answer shows without reloading.
    refetchInterval: (query) => (query.state.data?.status === 'PENDING' ? 30_000 : false),
  });
  if (error && !application) return <LoadError error={error} retry={refetch} />;
  if (!application) return <Skeleton className="m-4 h-96 rounded-3xl" />;
  return (
    <TabPage title="Approval form" width="max-w-3xl">
      {application.status === 'PENDING' ? <Waiting application={application} /> : <Form application={application} />}
    </TabPage>
  );
}

function useSaveApplication() {
  const queryClient = useQueryClient();
  return (data) => {
    queryClient.setQueryData(applicationQuery().queryKey, data.application);
    queryClient.invalidateQueries({ queryKey: partnerQuery().queryKey });
  };
}

function Waiting({ application }) {
  return (
    <div className="flex flex-col gap-5">
      <section className="flex items-start gap-4 rounded-3xl bg-gold-100 p-5">
        <Clock className="mt-1 size-8 shrink-0 text-wood-800" aria-hidden="true" />
        <div>
          <h2 className="text-2xl">Your form is with the admin ⏳</h2>
          <p className="mt-1 text-lg leading-snug">
            They check your details and documents, and may call you. You get a notification when it is done,
            and you can go online right after you are approved.
          </p>
        </div>
      </section>
      <Summary application={application} />
    </div>
  );
}

function Summary({ application }) {
  const { details } = application;
  const vehicle = VEHICLE_CHOICES.find(([value]) => value === details.vehicleType);
  return (
    <Card>
      <h2 className="text-xl">What you sent</h2>
      <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <Line label="Address">{details.address}</Line>
        <Line label="Date of birth">{details.dateOfBirth}</Line>
        <Line label="Vehicle">{vehicle ? `${vehicle[1]} ${vehicle[2]}` : '—'} {details.vehicleNumber}</Line>
        {details.licenceNumber && <Line label="Driving licence">{details.licenceNumber}</Line>}
        <Line label="Aadhaar">XXXX XXXX {details.aadhaarLast4}</Line>
        <Line label="Work area">{details.pincode}</Line>
      </dl>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {application.requiredDocuments.map((kind) => (
          <DocumentPreview key={kind} kind={kind} uploadedAt={application.documents[kind]?.uploadedAt} small />
        ))}
      </div>
    </Card>
  );
}

const Line = ({ label, children }) => (
  <div>
    <dt className="text-sm text-muted">{label}</dt>
    <dd className="font-semibold">{children}</dd>
  </div>
);

function Form({ application }) {
  const saved = useSaveApplication();
  const { details, documents, requiredDocuments } = application;
  const detailsDone = Boolean(details.address && details.dateOfBirth && details.vehicleType && details.aadhaarLast4 && details.pincode);
  const missingDocuments = requiredDocuments.filter((kind) => !documents[kind]);
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    try {
      saved(await submitApplication());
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
          <h2 className="text-2xl">One last step before you deliver 🛵</h2>
          <p className="mt-1 text-lg leading-snug text-wood-100">
            Fill in your details and add photos of your documents. An admin checks them, then you can go online.
          </p>
          <ol className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
            <Step done={detailsDone} number={1}>Your details</Step>
            <Step done={!missingDocuments.length} number={2}>Documents</Step>
            <Step done={false} number={3}>Send</Step>
          </ol>
        </section>
      )}

      <DetailsForm key={application.status} details={details} onSaved={saved} done={detailsDone} />
      <Documents application={application} onSaved={saved} />

      <Card className="flex flex-col gap-3">
        <h2 className="text-xl">3. Send for approval</h2>
        {!detailsDone || missingDocuments.length ? (
          <p className="text-muted">
            Still needed: {[...(detailsDone ? [] : ['your details']), ...missingDocuments.map((kind) => DOCUMENTS[kind].label.toLowerCase())].join(', ')}.
          </p>
        ) : <p className="text-muted">Everything is ready. Check it once more, then send.</p>}
        <Button busy={sending} disabled={!detailsDone || missingDocuments.length > 0} onClick={send}
          className="min-h-14 text-xl shadow-lg shadow-gold-400/40">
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
    {
      address: details.address ?? '',
      dateOfBirth: details.dateOfBirth ?? '',
      vehicleType: details.vehicleType ?? 'SCOOTER',
      vehicleNumber: details.vehicleNumber ?? '',
      licenceNumber: details.licenceNumber ?? '',
      aadhaarLast4: details.aadhaarLast4 ?? '',
      pincode: details.pincode ?? '',
    },
    async ({ vehicleNumber, licenceNumber, ...values }) => {
      const cyclist = values.vehicleType === 'BICYCLE';
      onSaved(await saveApplication({ ...values, ...(!cyclist && { vehicleNumber, licenceNumber }) }));
      showToast('Details saved ✅');
    },
  );
  const cyclist = form.values.vehicleType === 'BICYCLE';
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
        <fieldset>
          <legend className="mb-1.5 font-semibold">Your vehicle</legend>
          <div className="grid grid-cols-4 gap-2">
            {VEHICLE_CHOICES.map(([value, emoji, label]) => (
              <label key={value} className="tap flex cursor-pointer flex-col items-center rounded-2xl border-2 border-line py-2.5 has-checked:border-wood-700 has-checked:bg-wood-50 has-focus-visible:outline-3 has-focus-visible:outline-gold-500">
                <input type="radio" name="vehicleType" value={value} className="sr-only"
                  checked={form.values.vehicleType === value} onChange={() => form.set('vehicleType', value)} />
                <span className="text-3xl" aria-hidden="true">{emoji}</span>
                <span className="text-sm font-semibold">{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {!cyclist && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle number" autoCapitalize="characters" placeholder="KA 38 AB 1234" {...form.field('vehicleNumber')} />
            <Field label="Driving licence number" autoCapitalize="characters" placeholder="KA38 20190001234" {...form.field('licenceNumber')} />
          </div>
        )}
        <Field label="PIN code where you work" inputMode="numeric" maxLength={6} placeholder="585401"
          hint="You get requests from kitchens around this area." {...form.field('pincode')} />
        <Button type="submit" variant="dark" busy={form.busy} className="sm:self-start">Save details</Button>
      </form>
    </Card>
  );
}

function Documents({ application, onSaved }) {
  return (
    <Card>
      <h2 className="text-xl">2. Your documents</h2>
      <p className="mt-1 text-muted">Clear photos where every word can be read. Only the admin sees them.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {application.requiredDocuments.map((kind) => (
          <DocumentTile key={kind} kind={kind} uploadedAt={application.documents[kind]?.uploadedAt} onSaved={onSaved} />
        ))}
      </div>
    </Card>
  );
}

function DocumentTile({ kind, uploadedAt, onSaved }) {
  const [busy, setBusy] = useState(false);
  const { label, hint } = DOCUMENTS[kind];
  const upload = async (file) => {
    setBusy(true);
    try {
      onSaved(await uploadDocument(kind, file));
      showToast(`${label} added ✅`);
    } catch (error) {
      showToast(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-2xl border-2 border-wood-100 p-3">
      <DocumentPreview kind={kind} uploadedAt={uploadedAt} />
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

/** A document photo, fetched with the login because it is private. `path` is the admin's or the partner's. */
export function DocumentPreview({ kind, uploadedAt, path = `/delivery/application/documents/${kind}`, small = false }) {
  const { url, isPending, isError } = usePrivateImage(uploadedAt ? path : null, uploadedAt);
  const { emoji, label } = DOCUMENTS[kind];
  const box = `grid w-full place-items-center overflow-hidden rounded-xl bg-wood-50 ${small ? 'aspect-[4/3]' : 'aspect-[16/10]'}`;
  if (!uploadedAt) return <div className={`${box} text-4xl`} aria-label={`${label}: not added yet`}><span aria-hidden="true">{emoji}</span></div>;
  if (isPending) return <Skeleton className={box} />;
  if (isError || !url) return <div className={`${box} text-sm text-muted`}>Could not open</div>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className={box} title={`Open ${label}`}>
      <img src={url} alt={label} className="size-full object-cover" />
    </a>
  );
}
