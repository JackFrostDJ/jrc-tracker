/**
 * Parses a pasted list like:
 *   [  ] Queer as Folk (USA)
 *   [v] The New Normal
 *   [v] ⭐Wedding Wars
 * "[v]" (or x, ✓, ✔, ☑, ✅, or anything else in the box) = finished; an empty box = not started.
 * A star before the title = 5/5, but only for finished titles.
 * A trailing "(1999)" is a year; any other trailing "(…)" is a hint such as a country or "anime".
 * Lines without a box are accepted too and count as not started.
 */
export interface ParsedLine {
  raw: string;
  title: string;
  year?: string;
  hint?: string;
  done: boolean;
  rating: number | null;
}

const STAR = /^(?:⭐|★|🌟)️?\s*/u;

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
  const paren = /\s*\(([^()]+)\)\s*$/u.exec(line);
  if (paren && paren.index > 0) {
    const inner = paren[1].trim();
    if (/^(19|20)\d{2}$/.test(inner)) year = inner;
    else hint = inner;
    line = line.slice(0, paren.index).trim();
  }

  if (!line) return null;
  return { raw: raw.trim(), title: line, year, hint, done, rating: done && star ? 5 : null };
}

export function parseList(text: string): ParsedLine[] {
  return text
    .split(/\r?\n/)
    .map(parseLine)
    .filter((x): x is ParsedLine => x !== null);
}
