'use client';

import { useEffect, useState, type RefObject } from 'react';

/** No background scrolling/image changes outside the viewport or a hidden tab. */
export function useVisibleAutoplay(root: RefObject<HTMLElement | null>) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    if (!root.current) return;
    let visible = false;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setAllowed(visible && !document.hidden && !motion.matches);
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    if (observer) observer.observe(root.current);
    else { visible = true; update(); }
    document.addEventListener('visibilitychange', update);
    motion.addEventListener('change', update);
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', update); motion.removeEventListener('change', update); };
  }, [root]);
  return allowed;
}
