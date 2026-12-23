import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';

/** Goes back inside the app, or to `fallback` when the page was opened directly. */
export function useGoBack(fallback = '/') {
  const navigate = useNavigate();
  const { key } = useLocation();
  return () => (key === 'default' ? navigate(fallback, { replace: true }) : navigate(-1));
}

/** The top bar of a phone screen. Desktop pages use the site header instead. */
export function ScreenBar({ title, fallback, action }) {
  const goBack = useGoBack(fallback);
  return (
    <header className="safe-top sticky top-0 z-30 bg-wood-800 text-white md:hidden">
      <div className="flex h-15 items-center gap-1 px-1.5">
        <button type="button" onClick={goBack} aria-label="Back" className="tap grid size-12 place-items-center rounded-full">
          <ArrowLeft aria-hidden="true" />
        </button>
        <h1 className="flex-1 truncate text-xl">{title}</h1>
        {action}
      </div>
    </header>
  );
}
