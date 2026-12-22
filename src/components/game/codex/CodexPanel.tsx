'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import {
  ACTS, FLOOR_LORE, FLOOR_MEMORIES, MEMORY_CAST, CODEX_MONSTERS, CODEX_SECTION_LABEL, CODEX_WEAPONS, LORE_PAGES, MONSTER_FAMILIES, MONSTER_NAMES, RELICS, RELIC_IDS,
  RELIC_RARITY, WEAPON_BY_ID, WEAPON_RARITY, bossLore, codexProgress, familyOf, isBossMonster,
  type CodexSection, type CodexState, type MonsterType,
} from '../../../../shared/types';
import { refreshCodex, useCodex } from '@/lib/codex-store';
import { Bar, Button, Icon, Modal, Panel, CLASS_ICON, type IconName } from '../ui';

const SECTIONS: readonly CodexSection[] = ['monsters', 'relics', 'weapons', 'pages', 'memories'];
const num = (n: number): string => Math.round(n).toLocaleString('tr-TR');

function MonsterGrid({ state }: { state: CodexState }) {
  const [open, setOpen] = useState<MonsterType | null>(null);
  const lore = open ? bossLore(open) : undefined;
  return (
    <>
      <ul className="cx-grid" aria-label="Canavarlar">
        {CODEX_MONSTERS.map((t) => {
          const seen = state.seen.includes(t);
          const kills = state.kills[t] ?? 0;
          const boss = isBossMonster(t);
          const fam = familyOf(t);
          return (
            <li key={t}>
              <button
                type="button"
                className="cx-card"
                data-seen={seen ? '' : undefined}
                data-boss={boss ? '' : undefined}
                data-open={open === t ? '' : undefined}
                disabled={!seen}
                onClick={() => setOpen(open === t ? null : t)}
                aria-label={seen ? MONSTER_NAMES[t].name : 'Henüz görülmedi'}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="cx-art" src={`/art/tokens/mon_${t}.webp`} alt="" loading="lazy" draggable={false} />
                <span className="cx-name">{seen ? MONSTER_NAMES[t].name : '???'}</span>
                <span className="cx-meta">
                  {seen ? (boss ? (kills > 0 ? `${num(kills)} kez yenildi` : 'Görüldü') : `${num(kills)} öldürme`) : (boss ? 'Derinlerde' : fam ? MONSTER_FAMILIES[fam].name : '')}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open && lore && (
        <Panel tone="gold" flat className="cx-lore" data-codex-lore>
          <p className="gu-label">{lore.title}</p>
          <h4 className="gu-title gu-title--xs">{lore.name}</h4>
          {lore.note && <p className="gu-text mt-1.5">{lore.note}</p>}
          {(state.kills[open] ?? 0) > 0
            ? <p className="cx-quote">&ldquo;{lore.fall}&rdquo;</p>
            : <p className="gu-label mt-2">Onu yen: son sözleri burada yazılır.</p>}
        </Panel>
      )}
    </>
  );
}

function RelicGrid({ state }: { state: CodexState }) {
  return (
    <ul className="cx-list" aria-label="Tılsımlar">
      {RELIC_IDS.map((id) => {
        const r = RELICS[id];
        const found = state.relics.includes(id);
        const tier = RELIC_RARITY[r.rarity];
        return (
          <li key={id} className="cx-row" data-seen={found ? '' : undefined} style={{ ['--c' as string]: found ? tier.color : 'var(--gu-stone-hi)' } as CSSProperties}>
            <span className="gu-avatar" style={{ ['--c' as string]: found ? tier.color : 'var(--gu-stone-hi)', width: 36, height: 36 } as CSSProperties}>
              <Icon name={found ? r.icon as IconName : 'lock'} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="cx-row-name">{found ? r.name : '???'}</span>
              <span className="cx-row-meta" style={{ color: found ? tier.color : undefined }}>{found ? `${tier.label} · ${r.describe(1)}` : tier.label}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function WeaponGrid({ state }: { state: CodexState }) {
  return (
    <ul className="cx-list" aria-label="Silahlar">
      {CODEX_WEAPONS.map((id) => {
        const w = WEAPON_BY_ID[id];
        const found = state.weapons.includes(id);
        const tier = WEAPON_RARITY[w.rarity];
        return (
          <li key={id} className="cx-row" data-seen={found ? '' : undefined} style={{ ['--c' as string]: found ? tier.color : 'var(--gu-stone-hi)' } as CSSProperties}>
            <span className="gu-avatar" style={{ ['--c' as string]: found ? tier.color : 'var(--gu-stone-hi)', width: 36, height: 36 } as CSSProperties}>
              <Icon name={found ? CLASS_ICON[w.class] : 'lock'} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="cx-row-name">{found ? w.name : '???'}</span>
              <span className="cx-row-meta" style={{ color: found ? tier.color : undefined }}>{found ? `${tier.label} · ${w.effect}` : tier.label}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Pages({ state }: { state: CodexState }) {
  return (
    <div className="grid gap-5">
      {ACTS.map((act) => {
        const pages = LORE_PAGES.filter((p) => p.act === act.id);
        const found = pages.filter((p) => state.pages.includes(p.id)).length;
        return (
          <section key={act.id} aria-labelledby={`cx-act-${act.id}`}>
            <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
              <h4 id={`cx-act-${act.id}`} className="gu-h">{act.roman} · {act.name}</h4>
              <p className="gu-label">{act.question} · {found}/{pages.length}</p>
            </div>
            <ul className="grid gap-2.5">
              {pages.map((p) => {
                const has = state.pages.includes(p.id);
                return (
                  <li key={p.id} className="cx-page" data-seen={has ? '' : undefined}>
                    <p className="cx-page-title">{has ? p.title : 'Kayıp Sayfa'}</p>
                    <p className="cx-page-text">{has ? p.text : 'Bu perdenin katlarında, bir duvarın ardında ya da bir lahitte.'}</p>
                    {has && <p className="cx-page-source">{p.source}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** [memory] Dinlenen Köz Anıları, kat sırasıyla; konuşma baştan okunur. */
function Memories({ state }: { state: CodexState }) {
  return (
    <ul className="grid gap-2.5">
      {Object.entries(FLOOR_MEMORIES).map(([key, mem]) => {
        const floor = Number(key);
        const has = state.memories.includes(floor);
        return (
          <li key={key} className="cx-page" data-seen={has ? '' : undefined}>
            <p className="cx-page-title">{has ? mem.title : 'Sönmemiş Bir Köz'}</p>
            {has ? (
              <dl className="cx-talk">
                {mem.lines.map((l, i) => (
                  <div key={i} data-hero={l.who === 'hero' ? '' : undefined}>
                    <dt>{l.who === 'hero' ? 'Sen' : MEMORY_CAST[l.who].name}</dt>
                    <dd>{l.text}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="cx-page-text">Katta yanan közü bul, yanında dur ve dinle.</p>}
            <p className="cx-page-source">Kat {floor} · {FLOOR_LORE[floor].name}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** Keşif Defteri (kod adı Kodeks): görülen canavarlar (boss anlatısıyla), tılsımlar, silahlar, Kayıp Sayfalar, Köz Anıları. */
export function CodexPanel({ onClose }: { onClose: () => void }) {
  const state = useCodex();
  const [tab, setTab] = useState<CodexSection>('monsters');
  useEffect(() => { refreshCodex(); }, []);
  if (!state) return null;
  const p = codexProgress(state);
  return (
    <Modal open onClose={onClose} labelledBy="cx-title" width={980} z={80}>
      <Panel size="lg" className="cx-root flex max-h-[calc(100dvh-32px)] flex-col" data-codex>
        <header className="flex flex-none flex-wrap items-center gap-x-4 gap-y-3 p-4 pb-3 sm:p-6 sm:pb-4">
          <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-gold)', width: 52, height: 52 } as CSSProperties}>
            <Icon name="book" size={28} />
          </span>
          <div className="min-w-0 flex-1 basis-[220px]">
            <h2 id="cx-title" className="gu-title gu-title--md">Keşif Defteri</h2>
            <p className="gu-text mt-1">Zindanda gördüğün, bulduğun ve okuduğun her şey. Takımının buldukları da sana yazılır.</p>
          </div>
          <div className="flex min-w-[180px] flex-col items-end gap-1.5">
            <span className="gu-num text-[22px] font-semibold text-[color:var(--gu-gold)]">%{Math.floor(p.pct * 100)}</span>
            <Bar className="w-[180px]" value={p.pct * 100} max={100} height={8} color="var(--gu-gold)" label="Keşif Defteri tamamlanma" />
          </div>
          <Button variant="quiet" onClick={onClose} aria-label="Keşif Defterini kapat">Kapat</Button>
        </header>
        <div className="cx-tabs flex-none px-4 sm:px-6" role="tablist" aria-label="Keşif Defteri bölümleri">
          {SECTIONS.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={tab === s} className="cx-tab" data-active={tab === s ? '' : undefined} onClick={() => setTab(s)}>
              {CODEX_SECTION_LABEL[s]}
              <span className="cx-tab-count">{p[s].found}/{p[s].total}</span>
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 pt-4 sm:px-6" role="tabpanel">
          {tab === 'monsters' && <MonsterGrid state={state} />}
          {tab === 'relics' && <RelicGrid state={state} />}
          {tab === 'weapons' && <WeaponGrid state={state} />}
          {tab === 'pages' && <Pages state={state} />}
          {tab === 'memories' && <Memories state={state} />}
        </div>
      </Panel>
    </Modal>
  );
}
