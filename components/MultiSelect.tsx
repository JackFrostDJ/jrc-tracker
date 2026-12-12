'use client';

import { useEffect, useId, useRef, useState } from 'react';

/** A filter chip that opens a checkbox list. Nothing ticked = "All". */
export default function MultiSelect({
  label,
  options,
  value,
  onChange,
  ownerOnly,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  ownerOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const summary = value.length === 0 ? 'All' : value.length === 1 ? value[0] : `${value[0]} +${value.length - 1}`;
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((v) => v !== o) : [...value, o]);

  return (
    <div className="multi" ref={box}>
      <button
        type="button"
        className={`chip-select${ownerOnly ? ' owner' : ''}${value.length ? ' active' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        {label}
        <span className="chip-value">{summary}</span>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="multi-panel" id={panelId} role="group" aria-label={`${label} options`}>
          <div className="multi-head">
            <span>{value.length ? `${value.length} selected` : 'Showing all'}</span>
            <button type="button" className="more" onClick={() => onChange([])} disabled={!value.length}>
              Clear
            </button>
          </div>
          <div className="multi-list">
            {options.map((o) => (
              <label key={o}>
                <input type="checkbox" checked={value.includes(o)} onChange={() => toggle(o)} />
                {o}
              </label>
            ))}
            {!options.length && <span className="muted">Nothing to filter yet</span>}
          </div>
        </div>
      )}
    </div>
  );
}
