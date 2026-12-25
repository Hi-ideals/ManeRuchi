import { Bell, KeyRound, LogOut } from 'lucide-react';
import { MenuList, MenuRow } from '../../components/MenuList.jsx';
import { PushRow } from '../../components/PushAlerts.jsx';
import { useLogout } from '../../hooks/useLogout.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { ADMIN_SECTIONS } from '../../utils/admin-sections.js';

/** Every section, for phones. On desktop only the password is not in the side menu. */
export function MenuPage() {
  useTitle('Menu');
  const [logOut, isLeaving] = useLogout();
  return (
    <TabPage title="More">
      <div className="flex flex-col gap-5">
        <MenuList>
          {ADMIN_SECTIONS.map(({ to, label, Icon }) => <MenuRow key={to} to={to} Icon={Icon}>{label}</MenuRow>)}
        </MenuList>
        <MenuList>
          <MenuRow to="/admin/notifications" Icon={Bell}>Notifications</MenuRow>
          <PushRow />
          <MenuRow to="/admin/password" Icon={KeyRound}>Change password</MenuRow>
          <MenuRow Icon={LogOut} disabled={isLeaving} onClick={logOut}>Log out</MenuRow>
        </MenuList>
      </div>
    </TabPage>
  );
}
