import { useQuery } from '@tanstack/react-query';
import { Bell, Bike, Download, KeyRound, LogOut, MapPin, MessageCircleQuestion } from 'lucide-react';
import { meQuery } from '../api/mine.js';
import { MenuList, MenuRow } from '../components/MenuList.jsx';
import { PushRow } from '../components/PushAlerts.jsx';
import { MealPicture } from '../components/MealPicture.jsx';
import { Button } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useInstall } from '../hooks/device.js';
import { useLogout } from '../hooks/useLogout.js';
import { useTitle } from '../hooks/useTitle.js';

export function AccountPage() {
  useTitle('Account');
  const { user } = useAuth();
  return (
    <div className="md:mx-auto md:max-w-2xl md:px-6 md:pt-10">
      {user ? <Profile /> : <Welcome />}
      <Menu />
    </div>
  );
}

function Profile() {
  const { user } = useAuth();
  const { data: me } = useQuery(meQuery());
  return (
    <header className="safe-top rounded-b-4xl bg-wood-800 px-5 pb-7 text-white md:rounded-4xl">
      <div className="flex items-center gap-4 pt-7">
        <span className="grid size-18 shrink-0 place-items-center rounded-full bg-gold-400 font-display text-4xl font-bold text-wood-900" aria-hidden="true">
          {user.fullName[0].toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-2xl">{user.fullName}</h1>
          <p className="truncate text-wood-100">{me ? me.email : '\u00a0'}</p>
          <p className="text-wood-100">{me ? me.phone : '\u00a0'}</p>
        </div>
      </div>
    </header>
  );
}

const Welcome = () => (
  <header className="safe-top relative overflow-hidden rounded-b-4xl bg-wood-800 px-5 pb-7 text-white md:rounded-4xl">
    <MealPicture photoClass="absolute -right-12 -top-4 w-44" drawingClass="absolute -right-16 -top-2 w-52" />
    <div className="relative pt-10">
      <h1 className="max-w-52 text-3xl">Good food needs a name 😋</h1>
      <p className="mt-2 text-lg text-wood-100">Log in to order ahead.</p>
      <div className="mt-5 flex gap-3">
        <Button to="/login" className="flex-1">Log in</Button>
        <Button to="/register" variant="outline" className="flex-1">Sign up</Button>
      </div>
    </div>
  </header>
);

function Menu() {
  const { user } = useAuth();
  const { mode, install } = useInstall();
  const [logOut, isLeaving] = useLogout();
  return (
    <div className="m-4 md:mx-0">
      <MenuList>
        {user && <MenuRow to="/account/addresses" Icon={MapPin}>My addresses</MenuRow>}
        {user && <MenuRow to="/notifications" Icon={Bell}>Notifications</MenuRow>}
        {user && <PushRow />}
        {user && <MenuRow to="/help" Icon={MessageCircleQuestion}>Help</MenuRow>}
        {user && <MenuRow to="/account/password" Icon={KeyRound}>Change password</MenuRow>}
        {mode === 'prompt' && <MenuRow Icon={Download} onClick={install}>Install the app</MenuRow>}
        {!user && <MenuRow to="/register?as=delivery" Icon={Bike}>Deliver with us</MenuRow>}
        {user && <MenuRow Icon={LogOut} onClick={logOut} disabled={isLeaving}>Log out</MenuRow>}
      </MenuList>
    </div>
  );
}
