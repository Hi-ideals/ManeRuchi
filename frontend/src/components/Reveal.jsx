import { useEffect, useRef, useState } from 'react';

const DESKTOP_MOTION = '(min-width: 768px) and (prefers-reduced-motion: no-preference)';

/**
 * Slides its content in when it scrolls into view: up from below when scrolling down, down
 * from above when scrolling back up. Desktop only, and never for people who ask for less motion.
 * Content in view at first is simply shown. `index` staggers items in a row.
 */
export function Reveal({ as: Tag = 'div', index = 0, style, children, ...props }) {
  const ref = useRef(null);
  const [place, setPlace] = useState('shown');

  useEffect(() => {
    const element = ref.current;
    if (!element || !('IntersectionObserver' in window) || !window.matchMedia(DESKTOP_MOTION).matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setPlace('shown');
        else setPlace(entry.boundingClientRect.top < 0 ? 'above' : 'below');
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag ref={ref} data-reveal={place} style={{ ...style, '--reveal-i': index }} {...props}>
      {children}
    </Tag>
  );
}
