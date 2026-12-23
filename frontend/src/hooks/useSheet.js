import { useLocation, useNavigate } from 'react-router';

/**
 * Keeps a sheet's open state in the browser history, so that the Android Back
 * button closes the sheet instead of leaving the screen.
 */
export function useSheet(name) {
  const location = useLocation();
  const navigate = useNavigate();
  return {
    isOpen: location.state?.sheet === name,
    open: () =>
      navigate(location.pathname + location.search, {
        state: { ...location.state, sheet: name },
        preventScrollReset: true,
      }),
    close: () => navigate(-1),
    /** Closes first, so the action changes the screen and not the sheet's history entry. */
    closeThen: (action) => {
      window.addEventListener('popstate', () => setTimeout(action), { once: true });
      navigate(-1);
    },
  };
}
