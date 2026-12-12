/**
 * Parses a pasted list like:
 *   [  ] Queer as Folk (USA)
 *   [v] The New Normal
 *   [v] ⭐Wedding Wars
 * "[v]" (or x, ✓, ✔, ☑, ✅, or anything else in the box) = finished; an empty box = not started.
 * A star before the title = 5/5, but only for finished titles.
 * A trailing "(1999)" is a year; any other trailing "(…)" is a hint such as a country or "anime".
 * Lines without a box are accepted too and count as not started.
 * A season range at the end — "S3", "S1 - S3", "Season 2", "S1-S3" — means "watched up to that season":
 * the line counts as watched, and the importer adds/marks seasons 1 (or the first number) to that season.
 */
export interface ParsedLine {
  raw: string;
  title: string;
  year?: string;
  hint?: string;
  done: boolean;
  rating: number | null;
  /** Seasons watched, from "S1 - S3" / "S3" (= 1 to 3). */
  seasonFrom?: number;
  seasonTo?: number;
}

const STAR = /^(?:⭐|★|🌟)️?\s*/u;
// " S3", " S1 - S3", " S1-S3", " Season 3", " Seasons 1–3", " S1 to S3" at the end of a title
const SEASONS = /\s+(?:S|Seasons?\s*)(\d{1,2})(?:\s*(?:-|–|—|to)\s*(?:S|Seasons?\s*)?(\d{1,2}))?\s*$/i;

export function parseLine(raw: string): ParsedLine | null {
  let line = raw.replace(/﻿/g, '').trim();
  if (!line) return null;
  line = line.replace(/^(?:[-*•]|\d+[.)])\s+/, ''); // list bullets / numbering

  let done = false;
  const box = /^\[([^\]]*)\]\s*(.*)$/u.exec(line);
  if (box) {
    done = box[1].trim().length > 0;
    line = box[2].trim();
  }

  let star = false;
  if (STAR.test(line)) {
    star = true;
    line = line.replace(STAR, '').trim();
  }

  let year: string | undefined;
  let hint: string | undefined;
  let seasonFrom: number | undefined;
  let seasonTo: number | undefined;
  const takeSeasons = () => {
    const m = SEASONS.exec(line);
    if (!m || m.index === 0 || seasonTo) return;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : undefined;
    if (!a || (b !== undefined && b < a)) return;
    seasonFrom = b !== undefined ? a : 1; // "S3" alone = seasons 1 to 3
    seasonTo = b ?? a;
    line = line.slice(0, m.index).trim();
  };
  const takeParen = () => {
    const paren = /\s*\(([^()]+)\)\s*$/u.exec(line);
    if (!paren || paren.index === 0 || year || hint) return;
    const inner = paren[1].trim();
    if (/^(19|20)\d{2}$/.test(inner)) year = inner;
    else hint = inner;
    line = line.slice(0, paren.index).trim();
  };
  // Either order works: "Title S3 (USA)" or "Title (USA) S3".
  takeSeasons();
  takeParen();
  takeSeasons();

  if (!line) return null;
  if (seasonTo) done = true; // a season range means those seasons were watched
  return { raw: raw.trim(), title: line, year, hint, done, rating: done && star ? 5 : null, seasonFrom, seasonTo };
}

export function parseList(text: string): ParsedLine[] {
  return text
    .split(/\r?\n/)
    .map(parseLine)
    .filter((x): x is ParsedLine => x !== null);
}
