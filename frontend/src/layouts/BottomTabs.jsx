import { NavLink } from 'react-router';

/** The Android-style tab bar of a phone screen. */
export function BottomTabs({ tabs }) {
  return (
    <nav aria-label="Main" className="keep-bottom-nav safe-bottom fixed inset-x-0 bottom-0 z-40 bg-white shadow-bar">
      <div className="flex h-19 items-center">
        {tabs.map(({ to, label, Icon, end }) => (
          <NavLink key={to} to={to} end={end} viewTransition className="flex flex-1 flex-col items-center gap-1">
            {({ isActive }) => (
              <>
                <span className={`tap grid h-8 w-16 place-items-center rounded-full transition-colors ${isActive ? 'bg-wood-100 text-wood-800' : 'text-muted'}`}>
                  <Icon className="size-6" strokeWidth={isActive ? 2.5 : 2} aria-hidden="true" />
                </span>
                <span className={`text-sm leading-none ${isActive ? 'font-bold text-wood-800' : 'font-medium text-muted'}`}>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
