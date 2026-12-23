import { useQuery } from '@tanstack/react-query';
import { meQuery, saveAddress, useRefreshMine } from '../api/mine.js';
import { useForm } from '../hooks/useForm.js';
import { useDeliveryPin } from './DeliverTo.jsx';
import { Button, Chip, Field, FormError, Skeleton } from './ui.jsx';

const LABELS = [['Home', '🏠'], ['Work', '💼'], ['Other', '📍']];

/** Adds or edits an address. A new one starts with the customer's own name and number. */
export function AddressForm({ address, onSaved }) {
  const { data: me, isPending } = useQuery(meQuery());
  const pin = useDeliveryPin();
  if (!address && isPending) return <Skeleton className="h-96" />;
  const start = address ?? {
    label: 'Home', recipientName: me?.fullName ?? '', phone: me?.phone ?? '', line1: '', landmark: '', city: '', pincode: pin ?? '',
  };
  return <Form address={address} start={start} onSaved={onSaved} />;
}

function Form({ address, start, onSaved }) {
  const refresh = useRefreshMine();
  const form = useForm(start, async ({ id, isDefault, ...values }) => {
    const saved = await saveAddress(address?.id, values);
    await refresh();
    onSaved(saved);
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <div className="flex gap-2" role="group" aria-label="Kind of address">
        {LABELS.map(([label, emoji]) => (
          <Chip key={label} selected={form.values.label === label} onClick={() => form.set('label', label)}>
            <span aria-hidden="true">{emoji}</span> {label}
          </Chip>
        ))}
      </div>
      <Field label="House, street and area" multiline autoComplete="street-address" placeholder="12, 3rd Cross, Jayanagar 4th Block" {...form.field('line1')} />
      <Field label="Landmark (optional)" placeholder="Near the post office" {...form.field('landmark')} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="City" autoComplete="address-level2" {...form.field('city')} />
        <Field label="PIN code" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...form.field('pincode')} />
      </div>
      <Field label="Who will receive the food?" autoComplete="name" {...form.field('recipientName')} />
      <Field label="Their mobile number" type="tel" inputMode="tel" autoComplete="tel-national" {...form.field('phone')} />
      <Button type="submit" busy={form.busy}>Save address</Button>
    </form>
  );
}
