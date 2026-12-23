import { Link } from 'react-router';

export const Logo = ({ className = 'h-16' }) => (
  <Link to="/" viewTransition className="inline-block shrink-0">
    <img src="/logo.webp" alt="Mane Ruchi, home" width="720" height="476" className={`w-auto ${className}`} />
  </Link>
);
