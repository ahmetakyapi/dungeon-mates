import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CSSProperties, ReactNode } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { floorTheme } from '../../../shared/types';
import { CREDITS, OG_BASE } from '@/lib/site-meta';
import '../../styles/landing.css';

/*
 * Görsel Künyesi — the attribution the art's licences ask for.
 *
 * The text lives in one place, public/art/CREDITS.md, next to the files it
 * describes. This page reads that file at build time and renders the small
 * subset of Markdown it uses (two heading levels, paragraphs, bullet lists,
 * inline code), so the credits cannot drift from the repository's own record.
 */

export const dynamic = 'force-static';

// The share image comes from ./opengraph-image.tsx and ./twitter-image.tsx.
export const metadata: Metadata = {
  title: 'Görsel Künyesi',
  description: CREDITS.description,
  alternates: { canonical: '/credits' },
  openGraph: { ...OG_BASE, url: '/credits', title: CREDITS.title, description: CREDITS.description },
  twitter: { card: 'summary_large_image', title: CREDITS.title, description: CREDITS.description },
};

const SOURCE = readFileSync(join(process.cwd(), 'public', 'art', 'CREDITS.md'), 'utf8');

type Block =
  | { kind: 'h1' | 'h2' | 'p'; text: string }
  | { kind: 'ul'; items: string[] };

/** A line such as "Kaynak: …" opens its own paragraph even without a blank line before it. */
const LABEL_LINE = /^[^\s:]+: /;

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join(' ') });
    para = [];
  };
  for (const raw of source.split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); list = null; continue; }
    if (line.startsWith('## ')) { flush(); list = null; blocks.push({ kind: 'h2', text: line.slice(3) }); continue; }
    if (line.startsWith('# ')) { flush(); list = null; blocks.push({ kind: 'h1', text: line.slice(2) }); continue; }
    if (line.startsWith('- ')) {
      flush();
      if (!list) { list = []; blocks.push({ kind: 'ul', items: list }); }
      list.push(line.slice(2));
      continue;
    }
    if (list && /^\s+/.test(line)) { list[list.length - 1] += ` ${line.trim()}`; continue; }
    list = null;
    if (LABEL_LINE.test(line)) flush();
    para.push(line.trim());
  }
  flush();
  return blocks;
}

const LICENCES: Record<string, string> = {
  'CC-BY 4.0': 'https://creativecommons.org/licenses/by/4.0/deed.tr',
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/deed.tr',
};
const INLINE = /(`[^`]+`|opengameart\.org[\w/.-]*|CC-BY 4\.0|CC0)/g;

/** Inline code, plus links for the sources and licences the text names. */
function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (!part) return null;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('opengameart.org')) {
      return <a key={i} href={`https://${part}`} rel="noopener noreferrer" target="_blank">{part}</a>;
    }
    const licence = LICENCES[part];
    if (licence) return <a key={i} href={licence} rel="license noopener noreferrer" target="_blank">{part}</a>;
    return part;
  });
}

const theme = floorTheme(1);
const stone = {
  '--bg': theme.mortar, '--stone': theme.wall[1], '--stone-hi': theme.wall[3],
  '--stone-lo': theme.floor[0], '--tone': theme.accent, '--light': theme.light,
} as CSSProperties;

export default function CreditsPage() {
  return (
    <div className="lp" style={stone}>
      <main className="lp-credits">
        <div className="lp-wrap">
          <Link href="/" className="lp-credits-back">← Dungeon Mates</Link>
          {parse(SOURCE).map((block, i) => {
            if (block.kind === 'h1') return <h1 key={i} className="lp-display">{inline(block.text)}</h1>;
            if (block.kind === 'h2') return <h2 key={i} className="lp-display">{inline(block.text)}</h2>;
            if (block.kind === 'ul') return <ul key={i}>{block.items.map((item) => <li key={item}>{inline(item)}</li>)}</ul>;
            return <p key={i}>{inline(block.text)}</p>;
          })}
        </div>
      </main>
    </div>
  );
}
