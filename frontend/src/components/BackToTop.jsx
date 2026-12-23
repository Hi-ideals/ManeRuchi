import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Appears on desktop once the page is scrolled down, and glides back to the top. */
export function BackToTop() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const check = () => setShown(window.scrollY > 700);
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, []);
  return (
    <button type="button" aria-label="Back to top" tabIndex={shown ? 0 : -1}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={`fixed bottom-8 right-8 z-30 hidden size-13 place-items-center rounded-full bg-wood-800 text-gold-400 shadow-xl ring-2 ring-gold-400/60 transition-all duration-300 hover:-translate-y-1 hover:bg-wood-700 md:grid
        ${shown ? 'opacity-100' : 'pointer-events-none translate-y-4 opacity-0'}`}>
      <ArrowUp className="size-6" aria-hidden="true" />
    </button>
  );
}
