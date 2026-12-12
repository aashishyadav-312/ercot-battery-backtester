// Loads something on Home only once it is near the screen, so the first paint does not wait for it.
import { useEffect, useState, type RefObject } from 'react';

/** True once the element is within a screen of the viewport (at once where IntersectionObserver does not exist, such as in tests). */
export function useNearScreen(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near, ref]);
  return near;
}
