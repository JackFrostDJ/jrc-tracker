import type { Title } from '@/lib/types';

export function Logo() {
  return (
    <svg width="46" height="46" viewBox="0 0 44 44" role="img" aria-label="JRC logo">
      <rect width="44" height="44" rx="12" style={{ fill: 'var(--ac)' }} />
      <path d="M10 19V10h9M34 25v9h-9" style={{ fill: 'none', stroke: 'var(--acfg)', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' }} />
      <text x="22" y="26.5" textAnchor="middle" className="display" style={{ fontWeight: 700, fontSize: 12.5, fill: 'var(--acfg)' }}>
        JRC
      </text>
    </svg>
  );
}

export function Stars({ value, color }: { value: number; color: string }) {
  return (
    <span className="stars" aria-hidden="true">
      ★★★★★
      <span style={{ width: `${(Math.max(0, Math.min(5, value)) / 5) * 100}%`, color }}>★★★★★</span>
    </span>
  );
}

export const SearchIcon = ({ size = 18, stroke = '#8A93A3' }: { size?: number; stroke?: string }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

export const SunIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const MoonIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
);

export const SyncIcon = () => (
  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
    <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
    <path d="M21 3v5h-5M3 21v-5h5" />
  </svg>
);

export const EyeOffIcon = () => (
  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 12s3.5-7 10-7c2.1 0 3.9.7 5.3 1.7M22 12s-3.5 7-10 7c-2.1 0-3.9-.7-5.3-1.7" />
    <path d="M3 3l18 18" />
  </svg>
);

export const initials = (s: string) =>
  s
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';

export const fmt1 = (n: number) => n.toFixed(1);

/** "5 seasons · 62 episodes", "Film · 2h 49m", "200 chapters"… plus the small per-season chips. */
export function countsOf(t: Title): { line: string; chips: string[] } {
  const m = t.meta;
  if (t.tab === 'movies') {
    const r = m.runtimeMin;
    return { line: r ? `Film · ${Math.floor(r / 60) ? `${Math.floor(r / 60)}h ` : ''}${r % 60}m` : 'Film', chips: [] };
  }
  if (t.tab === 'webtoons') {
    const chips = m.volumes ? [`${m.volumes} volumes`] : [];
    if (m.chapters) return { line: `${m.chapters} chapters`, chips };
    if (m.latestChapter) return { line: `Ongoing · up to Ch. ${m.latestChapter}`, chips };
    return { line: m.status === 'TBA' ? 'Not released yet' : 'Ongoing', chips };
  }
  const latest = m.status === 'Releasing' && m.latestEpisode ? [`Latest: S${m.latestEpisode.season} · E${m.latestEpisode.episode}`] : [];
  if (m.seasons.length) {
    const total = m.totalEpisodes ?? m.seasons.reduce((n, s) => n + s.episodes, 0);
    const n = m.seasons.length;
    return {
      line: `${n} season${n > 1 ? 's' : ''} · ${total} episodes`,
      chips: [...latest, ...(n > 1 ? m.seasons.map((s) => `S${s.number} · ${s.episodes} eps`) : [])],
    };
  }
  if (m.totalEpisodes) return { line: `${m.totalEpisodes} episodes`, chips: [] };
  return { line: m.status === 'Releasing' ? 'Ongoing · episode count not final' : 'Episode count TBA', chips: [] };
}

const DAY = 24 * 60 * 60 * 1000;
export const within24h = (iso: string | null) => !!iso && Date.now() - Date.parse(iso) < DAY;

export function ago(iso: string | null): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
