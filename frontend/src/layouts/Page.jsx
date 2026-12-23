import { ScreenBar } from './ScreenBar.jsx';

/** The usual page: a top bar with Back on phones, and a large heading on desktop. */
export function Page({ title, fallback, width = 'max-w-3xl', children }) {
  return (
    <>
      <ScreenBar title={title} fallback={fallback} />
      <div className={`mx-auto px-4 pb-8 pt-5 md:px-6 md:pt-10 ${width}`}>
        <h1 className="mb-6 hidden text-4xl md:block">{title}</h1>
        {children}
      </div>
    </>
  );
}

/** A page with its own tab in the navigation, so it needs no Back button. */
export function TabPage({ title, action, width = 'max-w-3xl', children }) {
  return (
    <>
      <header className="safe-top sticky top-0 z-30 bg-wood-800 text-white md:static md:bg-transparent md:text-ink">
        <div className={`mx-auto flex min-h-15 items-center justify-between gap-4 px-5 md:px-6 md:pt-10 ${width}`}>
          <h1 className="truncate text-2xl md:text-4xl">{title}</h1>
          {action}
        </div>
      </header>
      <div className={`mx-auto px-4 pt-5 md:px-6 ${width}`}>{children}</div>
    </>
  );
}
