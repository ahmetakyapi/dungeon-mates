import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { CREDITS, OG_BASE } from '@/lib/site-meta';
import { RecordsFrame } from '@/components/records/RecordsFrame';

/*
 * Görsel Künyesi — the attribution the art's licences ask for.
 *
 * The text lives in one place, public/art/CREDITS.md, next to the files it
 * describes. This page reads that file at build time and renders the small
 * subset of Markdown it uses (two heading levels, paragraphs, bullet lists,
 * tables, bold, inline code), so the credits cannot drift from the repository's
 * own record. A section names its folder in its heading (`tokens/`): the rows of
 * its table show the painting itself next to its source.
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
  | { kind: 'ul'; items: string[] }
  | { kind: 'table'; rows: string[][] };
type Section = { title: string; folder: string; blocks: Block[] };

/** A line such as "Kaynak: …" opens its own paragraph even without a blank line before it. */
const LABEL_LINE = /^[^\s:]+: /;
const TABLE_RULE = /^\|[\s|:-]+\|$/;

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: string[] | null = null;
  let table: string[][] | null = null;
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join(' ') });
    para = [];
  };
  for (const raw of source.split('\n')) {
    const line = raw.trimEnd();
    if (line.startsWith('|')) {
      flush(); list = null;
      if (TABLE_RULE.test(line)) continue;
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      // The first row is the header; the cards carry their own labels.
      if (table) table.push(cells);
      else { table = []; blocks.push({ kind: 'table', rows: table }); }
      continue;
    }
    table = null;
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

function sections(blocks: Block[]): { title: string; lede: Block[]; rest: Section[] } {
  let title = '';
  const lede: Block[] = [];
  const rest: Section[] = [];
  for (const b of blocks) {
    if (b.kind === 'h1') title = b.text;
    else if (b.kind === 'h2') {
      const folder = /\(`(\w+)\/`\)/.exec(b.text);
      rest.push({ title: b.text.replace(/\s*\(`\w+\/`\)/, ''), folder: folder ? folder[1] : '', blocks: [] });
    } else (rest.length ? rest[rest.length - 1].blocks : lede).push(b);
  }
  return { title, lede, rest };
}

const LICENCES: Record<string, string> = {
  'CC-BY 4.0': 'https://creativecommons.org/licenses/by/4.0/deed.tr',
  'CC-BY 3.0': 'https://creativecommons.org/licenses/by/3.0/deed.tr',
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/deed.tr',
};
const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|opengameart\.org[\w/.-]*|CC-BY [34]\.0|CC0)/g;

/** Inline code and bold, plus links for the sources and licences the text names. */
function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (!part) return null;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('opengameart.org')) {
      const url = part.replace(/\.$/, '');
      return <a key={i} href={`https://${url}`} rel="noopener noreferrer" target="_blank">{part}</a>;
    }
    const licence = LICENCES[part];
    if (licence) return <a key={i} href={licence} rel="license noopener noreferrer" target="_blank">{part}</a>;
    return part;
  });
}

function ArtTable({ rows, folder }: { rows: string[][]; folder: string }) {
  return (
    <ul className="cr-art" data-wide={rows[0]?.[0].startsWith('`bg_') ? '' : undefined}>
      {rows.map((cells) => {
        const file = /`([^`]+\.webp)`/.exec(cells[0]);
        return (
          <li key={cells[0]}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {file && <img src={`/art/${folder}/${file[1]}`} alt="" width={72} height={72} loading="lazy" decoding="async" />}
            <span className="cr-art-text">
              <strong>{inline(cells[1])}</strong>
              {inline(cells[0])}
              {cells[2] && <span>{inline(cells[2])}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function render(block: Block, key: number, folder = ''): ReactNode {
  if (block.kind === 'ul') return <ul key={key}>{block.items.map((item) => <li key={item}>{inline(item)}</li>)}</ul>;
  if (block.kind === 'table') return <ArtTable key={key} rows={block.rows} folder={folder} />;
  return <p key={key}>{inline(block.text)}</p>;
}

export default function CreditsPage() {
  const doc = sections(parse(SOURCE));
  return (
    <RecordsFrame>
      <article className="cr">
        <header className="rec-head cr-lede">
          <h1 className="gu-title">{doc.title}</h1>
          {doc.lede.map((b, i) => render(b, i))}
        </header>
        {doc.rest.map((s) => (
          <section key={s.title} className="gu-panel cr-section">
            <h2 className="gu-title gu-title--sm">{s.title}</h2>
            {s.blocks.map((b, i) => render(b, i, s.folder))}
          </section>
        ))}
      </article>
    </RecordsFrame>
  );
}
