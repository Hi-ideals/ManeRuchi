import { useQuery } from '@tanstack/react-query';
import { Bell, KeyRound, LogOut, MapPin, MessageCircleQuestion } from 'lucide-react';
import { Outlet } from 'react-router';
import { setArea } from '../../api/delivery.js';
import { meQuery, partnerQuery, useRefreshMine } from '../../api/mine.js';
import { MenuList, MenuRow } from '../../components/MenuList.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Field, FormError, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useLogout } from '../../hooks/useLogout.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { VEHICLES } from '../../utils/orders.js';

/** Deliveries are only for approved partners. The others see how their application is going. */
export function PartnerGate() {
  const { data: partner, error, refetch } = useQuery(partnerQuery());
  if (partner?.approvalStatus === 'APPROVED') return <Outlet />;
  if (partner?.approvalStatus === 'PENDING') {
    return <Notice emoji="⏳" title="We got your application">Our team is checking your details. This page opens by itself when you are approved.</Notice>;
  }
  if (partner) {
    return <Notice emoji="📄" title="Application not approved" action={<Button to="/delivery/help" variant="outline">Help</Button>}>{partner.rejectionReason}</Notice>;
  }
  if (error) return <LoadError error={error} retry={refetch} />;
  return <Skeleton className="m-4 h-96 rounded-3xl" />;
}

export function PartnerAccountPage() {
  useTitle('Account');
  const { user } = useAuth();
  const { data: me } = useQuery(meQuery());
  const { data: partner } = useQuery(partnerQuery());
  const sheet = useSheet('area');
  const [logOut, isLeaving] = useLogout();
  return (
    <TabPage title="Account">
      <div className="mb-5 flex items-center gap-4 rounded-3xl bg-wood-800 p-5 text-white">
        <span className="grid size-18 shrink-0 place-items-center rounded-full bg-gold-400 text-4xl" aria-hidden="true">{partner ? VEHICLES[partner.vehicleType] : '🛵'}</span>
        <div className="min-w-0 leading-snug">
          <h2 className="truncate text-2xl">{user.fullName}</h2>
          <p className="truncate text-wood-100">{me ? `${me.phone} · ${me.email}` : '\u00a0'}</p>
          <p className="text-wood-100">{partner?.vehicleNumber ?? '\u00a0'}</p>
        </div>
      </div>
      <MenuList>
        <MenuRow Icon={MapPin} note={partner?.pincode} onClick={sheet.open}>My area</MenuRow>
        <MenuRow to="/delivery/notifications" Icon={Bell}>Notifications</MenuRow>
        <MenuRow to="/delivery/help" Icon={MessageCircleQuestion}>Help</MenuRow>
        <MenuRow to="/delivery/password" Icon={KeyRound}>Change password</MenuRow>
        <MenuRow Icon={LogOut} disabled={isLeaving} onClick={logOut}>Log out</MenuRow>
      </MenuList>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="Where do you deliver? 📍">
        {sheet.isOpen && partner && <AreaForm pincode={partner.pincode} onDone={sheet.close} />}
      </Sheet>
    </TabPage>
  );
}

function AreaForm({ pincode, onDone }) {
  const refresh = useRefreshMine();
  const form = useForm({ pincode }, async (values) => {
    await setArea(values.pincode);
    await refresh();
    showToast('Area changed ✅');
    onDone();
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <Field label="PIN code" inputMode="numeric" maxLength={6} hint="You get requests from kitchens around this PIN code." {...form.field('pincode')} />
      <Button type="submit" busy={form.busy}>Save</Button>
    </form>
  );
}
