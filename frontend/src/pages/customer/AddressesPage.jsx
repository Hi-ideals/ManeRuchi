import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { addressesQuery, deleteAddress, saveAddress, useChange } from '../../api/mine.js';
import { Address, addressEmoji } from '../../components/Address.jsx';
import { AddressForm } from '../../components/AddressForm.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { Button, Card, ConfirmButton, LoadError, Notice, Pill, Skeleton } from '../../components/ui.jsx';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';

const SMALL = 'min-h-11! px-3! text-base!';

export function AddressesPage() {
  useTitle('My addresses');
  const { data: addresses, error, isPending, refetch } = useQuery(addressesQuery());
  const sheet = useSheet('address');
  const [editing, setEditing] = useState(null);
  const remove = useChange(deleteAddress, 'Address deleted');
  const preferred = useChange(
    ({ id, ...address }) => saveAddress(id, { ...address, isDefault: true }),
    'This address is now used first',
  );
  const open = (address) => { setEditing(address); sheet.open(); };
  return (
    <Page title="My addresses" fallback="/account">
      {isPending && <Skeleton className="h-40 rounded-3xl" />}
      {error && !addresses && <LoadError error={error} retry={refetch} />}
      {addresses?.length === 0 && <Notice emoji="🏡" title="No address yet">Save the places where you like to eat.</Notice>}
      <div className="flex flex-col gap-4">
        {addresses?.map((address) => (
          <Card key={address.id}>
            <div className="flex items-center gap-2">
              <span className="text-2xl" aria-hidden="true">{addressEmoji(address.label)}</span>
              <h2 className="text-xl">{address.label}</h2>
              {address.isDefault && <Pill>Used first</Pill>}
            </div>
            <div className="mt-2"><Address address={address} /></div>
            <div className="-mx-3 -mb-2 mt-2 flex flex-wrap">
              <Button variant="quiet" className={SMALL} onClick={() => open(address)}>Edit</Button>
              {!address.isDefault && (
                <Button variant="quiet" className={SMALL} disabled={preferred.isPending} onClick={() => preferred.mutate(address)}>Use first</Button>
              )}
              <ConfirmButton className={SMALL} disabled={remove.isPending} confirm="Tap again to delete"
                onConfirm={() => remove.mutate(address.id)}>Delete</ConfirmButton>
            </div>
          </Card>
        ))}
        {addresses && <Button onClick={() => open(null)}><Plus className="size-5" aria-hidden="true" /> Add address</Button>}
      </div>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title={editing ? 'Edit address' : 'New address 📍'}>
        {sheet.isOpen && <AddressForm address={editing} onSaved={sheet.close} />}
      </Sheet>
    </Page>
  );
}
