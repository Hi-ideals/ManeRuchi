import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';

/** A list of links and actions, like the settings of a phone. */
export const MenuList = ({ children }) => (
  <div className="divide-y divide-line overflow-hidden rounded-3xl bg-white shadow-card">{children}</div>
);

export function MenuRow({ to, Icon, note, children, ...props }) {
  const style = 'tap flex min-h-15 w-full items-center gap-4 px-5 text-left text-lg font-medium disabled:opacity-60';
  const content = (
    <>
      <Icon className="size-5 shrink-0 text-wood-700" aria-hidden="true" />
      <span className="flex-1">{children}</span>
      {note && <span className="text-base text-muted">{note}</span>}
      {to && <ChevronRight className="size-5 text-muted" aria-hidden="true" />}
    </>
  );
  return to
    ? <Link to={to} viewTransition className={style}>{content}</Link>
    : <button type="button" className={style} {...props}>{content}</button>;
}
