'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import StoreImage from './StoreImage';

/** Native lazy loading looks far beyond the viewport on fast connections.
 * Observe actual visibility, including the horizontal carousel's clipping. */
export default function ViewportImage(props: ComponentProps<typeof StoreImage>) {
  const root = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!root.current) return;
    if (typeof IntersectionObserver === 'undefined') { setReady(true); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setReady(true);
        observer.disconnect();
      }
    }, { rootMargin: '250px 0px' });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  return <span ref={root} className="absolute inset-0">
    {ready && <StoreImage {...props} loading="eager" fetchPriority="low" />}
    <noscript><StoreImage {...props} loading="lazy" /></noscript>
  </span>;
}
