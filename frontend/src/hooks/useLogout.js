import { useState } from 'react';
import { showToast } from '../components/toast.jsx';
import { useAuth } from '../context/AuthContext.jsx';

/** Returns `[logOut, isLeaving]`. A failure, for example without a connection, is shown. */
export function useLogout() {
  const { logout } = useAuth();
  const [isLeaving, setLeaving] = useState(false);
  const logOut = async () => {
    setLeaving(true);
    try {
      await logout();
      showToast('You are logged out. See you soon 👋');
    } catch (error) {
      showToast(error.message);
    } finally {
      setLeaving(false);
    }
  };
  return [logOut, isLeaving];
}
