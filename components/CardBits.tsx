'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { initials } from './bits';

/** Poster with a tidy fallback tile when there's no image or the link is dead. */
export function Poster({ src, title }: { src: string | null; title: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken)
    return (
      <div className="poster blank" role="img" aria-label={`No poster for ${title}`}>
        <span className="display">{initials(title)}</span>
        <small>No poster</small>
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="poster" src={src} alt={`${title} poster`} loading="lazy" onError={() => setBroken(true)} />;
}

/** Cast photo, or the person's initials when there's no photo or it fails to load. */
export function Bubble({ src, name }: { src: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken)
    return (
      <div className="bubble" aria-hidden="true">
        {initials(name)}
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="bubble" src={src} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

/**
 * Shows the first `lines` lines of text with a "More" button when there's more,
 * so cards stay a similar size without hiding anything for good.
 */
export function Clamp({ lines, className, children }: { lines: number; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, children]);
  return (
    <div className={className}>
      <div ref={ref} className={open ? undefined : 'clamp'} style={open ? undefined : { WebkitLineClamp: lines }}>
        {children}
      </div>
      {(overflows || open) && (
        <button type="button" className="more" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Less' : 'More'}
        </button>
      )}
    </div>
  );
}
