import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, setAccessToken, setSignedOutHandler } from '../api/client.js';
import { dropPushDevice, forgetPushDevice } from '../api/push.js';
import { areaOf } from '../utils/areas.js';
import { storage } from '../utils/store.js';

const AuthContext = createContext(null);
const KEY = 'lf-user';
// Enough to greet the user at once. Email and phone are never stored on the device.
const summary = ({ id, fullName, role }) => ({ id, fullName, role });

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(() => storage.read(KEY));

  const remember = useCallback((next) => {
    storage.write(KEY, next && summary(next));
    setUser(next && summary(next));
  }, []);

  const forget = useCallback(() => {
    // Order news must not reach a phone that nobody is signed in on.
    dropPushDevice();
    setAccessToken(null);
    remember(null);
    queryClient.removeQueries({ queryKey: ['mine'] });
  }, [queryClient, remember]);

  // Started while rendering, before any page asks for data, so that those requests wait for it.
  const [restoring] = useState(() => (storage.read(KEY) ? refreshSession() : null));

  useEffect(() => {
    setSignedOutHandler(forget);
    if (!restoring) return;
    restoring
      .then((session) => remember(session.user))
      // Without a connection the user stays signed in and the next request tries again.
      .catch((error) => { if (error.status === 401) forget(); });
  }, [forget, remember, restoring]);

  const value = useMemo(() => {
    const start = (path) => async (body) => {
      const session = await api(path, { method: 'POST', body });
      if (session.user.id !== storage.read(KEY)?.id) queryClient.removeQueries({ queryKey: ['mine'] });
      setAccessToken(session.accessToken);
      remember(session.user);
      return session.user;
    };
    return {
      user,
      login: start('/auth/login'),
      register: start('/auth/register'),
      registerPartner: start('/auth/delivery/register'),
      changePassword: start('/auth/change-password'),
      async logout() {
        await forgetPushDevice();
        await api('/auth/logout', { method: 'POST' });
        forget();
      },
    };
  }, [user, remember, forget, queryClient]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

export const useAuth = () => useContext(AuthContext);

/** The start of every address in this person's area: '', '/delivery' or '/admin'. */
export const useArea = () => areaOf(useAuth().user?.role);
