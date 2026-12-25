import { useQuery } from '@tanstack/react-query';
import { Outlet, useNavigate } from 'react-router';
import { useRefreshMine } from '../../api/mine.js';
import { kitchenQuery, saveKitchen } from '../../api/seller.js';
import { showToast } from '../../components/toast.jsx';
import { Button, Field, FormError, LoadError, Skeleton } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { SellerApplicationPage } from './SellerApplicationPage.jsx';
import { Page, TabPage } from '../../layouts/Page.jsx';

/** Every seller page waits here until the seller is approved and the kitchen is set up. */
export function KitchenGate() {
  const { data, error, refetch } = useQuery(kitchenQuery());
  // Selling starts with the approval form; the kitchen opens once an admin approves it.
  if (data && data.approvalStatus !== 'APPROVED') return <SellerApplicationPage />;
  if (data?.profile) return <Outlet />;
  if (data) return <OpenKitchen commissionBps={data.commissionBps} />;
  if (error) return <LoadError error={error} retry={refetch} />;
  return <Skeleton className="m-4 h-96 rounded-3xl" />;
}

function OpenKitchen({ commissionBps }) {
  useTitle('Open your kitchen');
  return (
    <TabPage title="Open your kitchen" width="max-w-xl">
      <div className="mb-6 rounded-3xl bg-gold-100 p-5">
        <p className="text-5xl" aria-hidden="true">👩‍🍳</p>
        <h2 className="mt-2 text-2xl">Cook what you love, and sell it nearby</h2>
        <ul className="mt-2 flex flex-col gap-1 text-lg leading-snug">
          <li>📸 Add a photo, a price and a day.</li>
          <li>🧾 Orders are paid before you cook.</li>
          <li>🛵 We send someone to pick the food up.</li>
          <li>💰 You keep {100 - commissionBps / 100}% of the food price.</li>
        </ul>
      </div>
      <KitchenForm submitLabel="Open my kitchen" />
    </TabPage>
  );
}

export function KitchenProfilePage() {
  useTitle('My kitchen');
  const { user } = useAuth();
  const { data } = useQuery(kitchenQuery());
  const navigate = useNavigate();
  return (
    <Page title="Kitchen details" fallback="/seller" width="max-w-xl">
      <KitchenForm profile={data.profile} submitLabel="Save" onSaved={() => navigate('/seller', { replace: true })} />
      <Button variant="quiet" className="mt-2 w-full" to={`/kitchen/${user.id}`}>See my kitchen as a customer</Button>
    </Page>
  );
}

const EMPTY = { kitchenName: '', description: '', pickupAddress: '', city: '', pincode: '' };

function KitchenForm({ profile = EMPTY, submitLabel, onSaved }) {
  const refresh = useRefreshMine();
  const form = useForm(profile, async (values) => {
    await saveKitchen(values);
    showToast('Kitchen saved ✨');
    onSaved?.();
    await refresh();
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <Field label="Name of your kitchen" maxLength={80} placeholder="Asha's Kitchen" autoCapitalize="words" {...form.field('kitchenName')} />
      <Field label="About you and your food (optional)" multiline maxLength={1000} {...form.field('description')} />
      <Field label="Pickup address" multiline maxLength={300} autoComplete="street-address"
        hint="Only the delivery partner who picks up the food sees this." {...form.field('pickupAddress')} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="City" autoComplete="address-level2" {...form.field('city')} />
        <Field label="PIN code" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...form.field('pincode')} />
      </div>
      <Button type="submit" busy={form.busy}>{submitLabel}</Button>
    </form>
  );
}
