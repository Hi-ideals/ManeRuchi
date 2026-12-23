import { ArrowLeft } from 'lucide-react';
import { MealPicture } from '../components/MealPicture.jsx';
import { Logo } from './Logo.jsx';
import { useGoBack } from './ScreenBar.jsx';

export const AUTH_LINK = 'font-semibold text-wood-700 underline underline-offset-4';

/** The form on a white panel, next to the meal on desktop and below the logo on phones. */
export function AuthLayout({ title, subtitle, children, footer }) {
  const goBack = useGoBack('/');
  return (
    <main className="flex min-h-dvh flex-col bg-wood-800 md:grid md:grid-cols-2">
      <div className="safe-top relative flex shrink-0 flex-col overflow-hidden text-white md:p-10">
        <div className="absolute inset-x-0 top-3 text-center md:relative md:top-0 md:text-left"><Logo className="h-28 md:h-36" /></div>
        <button type="button" onClick={goBack} aria-label="Back"
          className="tap z-10 m-1.5 mb-18 grid size-12 place-items-center rounded-full md:hidden">
          <ArrowLeft aria-hidden="true" />
        </button>
        <div className="my-auto hidden md:block">
          <MealPicture photoClass="mx-auto w-full max-w-sm" drawingClass="mx-auto w-full max-w-xl" />
        </div>
        <p className="hidden max-w-md font-display text-3xl font-semibold leading-tight md:block">
          Order now. Homemade meals, made with love.
        </p>
      </div>
      <div className="safe-bottom flex flex-1 flex-col rounded-t-4xl bg-white px-6 pt-8 md:justify-center md:rounded-none md:px-12">
        <div className="mx-auto w-full max-w-md pb-8">
          <h1 className="text-3xl md:text-4xl">{title}</h1>
          <p className="mt-1 text-lg text-muted">{subtitle}</p>
          <div className="mt-6">{children}</div>
          <div className="mt-6 text-center text-lg">{footer}</div>
        </div>
      </div>
    </main>
  );
}
