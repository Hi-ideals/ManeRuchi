import { useQuery } from '@tanstack/react-query';
import { saveSettings, settingsQuery } from '../../api/admin.js';
import { useRefreshMine } from '../../api/mine.js';
import { onlyRupees, toPaise } from '../../components/admin.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, Field, FormError, LoadError, Skeleton, Switch } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';

export function SettingsPage() {
  useTitle('Settings');
  const { data: settings, error, isPending, refetch } = useQuery(settingsQuery());
  return (
    <TabPage title="Settings" width="max-w-xl">
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !settings && <LoadError error={error} retry={refetch} />}
      {settings && <SettingsForm settings={settings} />}
      <Button to="/admin/password" variant="quiet" className="mt-4 w-full">Change my password</Button>
    </TabPage>
  );
}

function SettingsForm({ settings }) {
  const refresh = useRefreshMine();
  const form = useForm(
    {
      charge: String(settings.deliveryChargePaise / 100),
      commission: String(settings.commissionBps / 100),
      reservationMinutes: String(settings.reservationMinutes),
      samePinAreaOnly: settings.samePinAreaOnly,
    },
    async (values) => {
      await saveSettings({
        deliveryChargePaise: toPaise(values.charge),
        commissionBps: Math.round(Number(values.commission) * 100),
        reservationMinutes: Number(values.reservationMinutes),
        samePinAreaOnly: values.samePinAreaOnly,
      });
      await refresh();
      showToast('Settings saved ✅');
    },
  );
  const number = (name, errorName = name) => ({
    ...form.field(name),
    inputMode: 'decimal',
    error: form.error(errorName),
    onChange: (event) => form.set(name, onlyRupees(event.target.value), errorName),
  });
  return (
    <Card>
      <form {...form.formProps} className="flex flex-col gap-5">
        <p className="rounded-2xl bg-gold-100 px-4 py-3 leading-snug">Changes count for new orders only. Orders that were already placed keep their prices.</p>
        <FormError>{form.message}</FormError>
        <Field label="Delivery charge per order (₹)" hint="The delivery partner gets all of it." {...number('charge', 'deliveryChargePaise')} />
        <Field label="Your commission (% of the food price)" hint="Taken from the seller’s part. At most 50%." {...number('commission', 'commissionBps')} />
        <Field label="Minutes to pay" hint="How long food stays reserved for an unpaid order, from 5 to 120 minutes." {...number('reservationMinutes')} />
        <div className="flex items-center gap-4">
          <div className="flex-1 leading-snug">
            <p className="font-semibold">Only deliver nearby</p>
            <p className="text-sm text-muted">The kitchen and the customer must share the first 3 digits of their PIN code.</p>
          </div>
          <Switch label="Only deliver nearby" checked={form.values.samePinAreaOnly} onChange={(next) => form.set('samePinAreaOnly', next)} />
        </div>
        <Button type="submit" busy={form.busy}>Save settings</Button>
      </form>
    </Card>
  );
}
