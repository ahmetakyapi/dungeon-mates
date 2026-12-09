'use client';

// [training] 10 Ara 2026, sahibi: "training modu da ekleyelim kuklaya vuralım karakterleri
// tanıyabilelim oradan karakterde değiştirebilelim anlık olarak yetenekleri komboları itemleri
// her şeyi oradan deneyebilelim".
// Yan sütunda kukla sayaçları, sağdan açılan Antrenman Paneli (K ya da düğme). Panel yalnız
// `training:action` gönderir; her değişikliği sunucu yapar (server/TrainingDirector.ts).

import { memo, useEffect, useMemo, useState } from 'react';
import type { GameState, PlayerState, PlayerClass, RelicId, MonsterType, TrainingAction, DummyBehavior, DummyElement } from '../../../../shared/types';
import {
  CLASS_ORDER, CLASS_STATS, WEAPONS, WEAPON_RARITY, RELICS, RELIC_IDS, RELIC_RARITY, decodeRelics,
  MONSTER_NAMES, TRAINING_TUNING, TRAINING_MONSTERS, DUMMY_BEHAVIORS, DUMMY_ELEMENTS,
  DUMMY_BEHAVIOR_INFO, DUMMY_ELEMENT_INFO,
} from '../../../../shared/types';
import { useKeyBindings } from '@/hooks/useKeyBinding';
import { Panel, Button, Icon } from '../ui';
import { useCoarsePointer } from '../useCoarsePointer';

type Send = (a: TrainingAction) => void;

/** Yan sütunda en çok bu kadar kukla satırı (altında hamle göstergesi var). */
const SIDE_ROWS = 5;
/** [arena-phone] Telefonda yalnız vurulan kuklalar, en çok bu kadar, iki sütun (ad · saniyede hasar). */
const PHONE_ROWS = 2;

/** K, oyuncu başka bir eyleme atamadıysa. */
function usePanelKey(onToggle: () => void): boolean {
  const binds = useKeyBindings();
  const free = !Object.values(binds).includes(TRAINING_TUNING.panelKey);
  useEffect(() => {
    if (!free) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== TRAINING_TUNING.panelKey || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      onToggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [free, onToggle]);
  return free;
}

/** Yan sütun: kukla sayaçları ve paneli açan düğme. */
export const TrainingSide = memo(function TrainingSide({ gameState, onOpen, onToggle }: {
  gameState: GameState; onOpen: () => void; onToggle: () => void;
}) {
  const keyFree = usePanelKey(onToggle);
  const touch = useCoarsePointer();
  const tr = gameState.training;
  if (!tr) return null;
  // [arena-phone] Telefonda dört sütunlu tablo üst bandın yarısını kaplıyor, haritayı ortaya itiyordu:
  // yalnız vurulmakta olan kuklalar, ad + saniyede hasar; ayrıntı panelde ve masaüstünde.
  const rows = touch ? tr.dummies.filter((d) => d.dps > 0 || d.combo > 0).slice(0, PHONE_ROWS) : tr.dummies.slice(0, SIDE_ROWS);
  return (
    <div className="gu-tr-side">
      <Button size="sm" variant="ember" className="gu-hud-tap" onClick={onOpen} data-testid="training-open">
        <Icon name="swords" size={16} />Antrenman Paneli{keyFree && !touch && <span className="gu-key">K</span>}
      </Button>
      {rows.length > 0 && (
        <Panel hud className="gu-tr-table" role="table" aria-label="Kukla sayaçları" data-compact={touch ? '' : undefined}>
          <span className="gu-tr-row gu-tr-head" role="row">
            <span>Kukla</span><span>Sn. Hasar</span>{!touch && <><span>Son</span><span>Zincir</span></>}
          </span>
          {rows.map((d) => {
            const i = tr.dummies.indexOf(d);
            return (
              <span key={d.id} className="gu-tr-row" role="row" style={{ ['--c' as string]: DUMMY_ELEMENT_INFO[d.element].color }}
                title={`${DUMMY_BEHAVIOR_INFO[d.behavior].name}${d.armored ? ' · Zırhlı' : ''} · ${DUMMY_ELEMENT_INFO[d.element].name} · En iyi isabet ${d.best} · Zincir toplamı ${d.total}`}>
                <span className="gu-tr-dname">{i + 1} · {DUMMY_BEHAVIOR_INFO[d.behavior].name}{d.armored && !touch ? ' · Zırhlı' : ''}</span>
                <b className="gu-mode-num">{Math.round(d.dps)}</b>
                {!touch && <><b className="gu-mode-num">{d.last}</b><b className="gu-mode-num">{d.combo}</b></>}
              </span>
            );
          })}
          {!touch && tr.dummies.length > SIDE_ROWS && <span className="gu-tr-note">+{tr.dummies.length - SIDE_ROWS} kukla daha</span>}
        </Panel>
      )}
    </div>
  );
});

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="gu-tr-sec">
      <h3 className="gu-tr-h">{title}</h3>
      {children}
    </section>
  );
}

/** Sağdan açılan panel: oyun sürer, panel hareketi kesmez. */
export function TrainingPanel({ open, onClose, gameState, player, send }: {
  open: boolean; onClose: () => void; gameState: GameState; player: PlayerState; send: Send;
}) {
  const [behavior, setBehavior] = useState<DummyBehavior>('still');
  const [element, setElement] = useState<DummyElement>('none');
  const [armored, setArmored] = useState(false);
  const [monster, setMonster] = useState<MonsterType>(TRAINING_MONSTERS[0]);
  const [relicQuery, setRelicQuery] = useState('');
  const owned = useMemo(() => {
    const m = new Map<RelicId, number>();
    for (const r of decodeRelics(player.relics)) m.set(r.id, r.rank);
    return m;
  }, [player.relics]);
  const relicList = useMemo(() => {
    const q = relicQuery.trim().toLocaleLowerCase('tr');
    return RELIC_IDS.filter((id) => !q || RELICS[id].name.toLocaleLowerCase('tr').includes(q));
  }, [relicQuery]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;
  const god = gameState.training?.god.includes(player.id) ?? false;
  const cls = player.class;
  return (
    <aside className="gu gu-tr-panel" aria-label="Antrenman Paneli" data-testid="training-panel"
      // Düğmeler fareyle odak almaz: Boşluk (saldırı) son tıklanan düğmeye basmasın.
      onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('input, select')) e.preventDefault(); }}>
      <Panel className="gu-tr-card">
        <header className="gu-tr-top">
          <h2 className="gu-tr-title">Antrenman Paneli</h2>
          <Button size="sm" variant="quiet" iconOnly aria-label="Kapat" onClick={onClose}>✕</Button>
        </header>
        <div className="gu-tr-body">
          <Section title="Sınıf ve Seviye">
            <div className="gu-tr-grid3">
              {CLASS_ORDER.map((c: PlayerClass) => (
                <button key={c} type="button" className="gu-tr-opt" data-on={c === cls ? '' : undefined}
                  style={{ ['--c' as string]: CLASS_STATS[c].color }} onClick={() => send({ t: 'class', cls: c })}>
                  {CLASS_STATS[c].label}
                </button>
              ))}
            </div>
            <div className="gu-tr-line">
              <span>Seviye</span>
              <button type="button" className="gu-curse-btn" aria-label="Seviye azalt" disabled={player.level <= TRAINING_TUNING.minLevel}
                onClick={() => send({ t: 'level', level: player.level - 1 })}>−</button>
              <b className="gu-mode-num">{player.level}</b>
              <button type="button" className="gu-curse-btn" aria-label="Seviye artır" disabled={player.level >= TRAINING_TUNING.maxLevel}
                onClick={() => send({ t: 'level', level: player.level + 1 })}>+</button>
            </div>
          </Section>

          <Section title="Can, Mana ve Bekleme">
            <div className="gu-tr-wrap">
              <Button size="sm" onClick={() => send({ t: 'refill' })}>Canı ve Manayı Doldur</Button>
              <Button size="sm" onClick={() => send({ t: 'cooldowns' })}>Beklemeleri Sıfırla</Button>
              <Button size="sm" variant={god ? 'ember' : 'stone'} aria-pressed={god} onClick={() => send({ t: 'god', on: !god })}>
                Ölümsüzlük {god ? 'Açık' : 'Kapalı'}
              </Button>
            </div>
          </Section>

          <Section title="Kuklalar">
            <div className="gu-tr-wrap">
              {DUMMY_BEHAVIORS.map((b) => (
                <button key={b} type="button" className="gu-tr-opt" data-on={b === behavior ? '' : undefined} title={DUMMY_BEHAVIOR_INFO[b].hint}
                  onClick={() => setBehavior(b)}>{DUMMY_BEHAVIOR_INFO[b].name}</button>
              ))}
            </div>
            <div className="gu-tr-wrap">
              {DUMMY_ELEMENTS.map((el) => (
                <button key={el} type="button" className="gu-tr-opt" data-on={el === element ? '' : undefined}
                  style={{ ['--c' as string]: DUMMY_ELEMENT_INFO[el].color }} onClick={() => setElement(el)}>{DUMMY_ELEMENT_INFO[el].name}</button>
              ))}
              <button type="button" className="gu-tr-opt" data-on={armored ? '' : undefined} aria-pressed={armored}
                onClick={() => setArmored(!armored)}>Zırhlı</button>
            </div>
            <div className="gu-tr-wrap">
              <Button size="sm" variant="ember" onClick={() => send({ t: 'dummy', behavior, element, armored })}>Kukla Ekle</Button>
              <Button size="sm" onClick={() => send({ t: 'dummy_mode', behavior })}>Hepsi {DUMMY_BEHAVIOR_INFO[behavior].name}</Button>
              <Button size="sm" onClick={() => send({ t: 'reset_stats' })}>Sayaçları Sıfırla</Button>
            </div>
          </Section>

          <Section title="Canavar Çağır">
            <div className="gu-tr-line">
              <select className="gu-tr-select" value={monster} aria-label="Canavar türü"
                onChange={(e) => setMonster(e.target.value as MonsterType)}>
                {TRAINING_MONSTERS.map((m) => <option key={m} value={m}>{MONSTER_NAMES[m].name}</option>)}
              </select>
              <Button size="sm" variant="ember" onClick={() => send({ t: 'monster', type: monster })}>Çağır</Button>
            </div>
            <div className="gu-tr-wrap">
              <Button size="sm" variant="danger" onClick={() => send({ t: 'clear' })}>Alanı Temizle</Button>
              {(gameState.training?.monsters ?? 0) > 0 && <span className="gu-tr-note">{gameState.training?.monsters} canavar ayakta</span>}
            </div>
          </Section>

          <Section title="Silahlar">
            <p className="gu-tr-note">Başka sınıfın silahı o sınıfa geçirir</p>
            {CLASS_ORDER.map((c) => (
              <div key={c} className="gu-tr-wgroup">
                <span className="gu-tr-wclass" style={{ color: CLASS_STATS[c].color }}>{CLASS_STATS[c].label}</span>
                <div className="gu-tr-wrap">
                  {WEAPONS.filter((w) => w.class === c).map((w) => (
                    <button key={w.id} type="button" className="gu-tr-opt" title={w.description}
                      data-on={player.weapon === w.id ? '' : undefined}
                      style={{ ['--c' as string]: WEAPON_RARITY[w.rarity].color }}
                      onClick={() => send({ t: 'weapon', id: w.id })}>{w.name}</button>
                  ))}
                </div>
              </div>
            ))}
          </Section>

          <Section title="Tılsımlar">
            <div className="gu-tr-line">
              <input className="gu-tr-select" placeholder="Tılsım ara" value={relicQuery} aria-label="Tılsım ara"
                onChange={(e) => setRelicQuery(e.target.value)} />
              <Button size="sm" variant="danger" onClick={() => send({ t: 'clear_relics' })}>Hepsini Kaldır</Button>
            </div>
            <ul className="gu-tr-relics">
              {relicList.map((id) => {
                const def = RELICS[id];
                const rank = owned.get(id) ?? 0;
                return (
                  <li key={id} className="gu-tr-relic" data-on={rank > 0 ? '' : undefined} style={{ ['--c' as string]: RELIC_RARITY[def.rarity].color }}>
                    <span className="gu-tr-rname" title={def.describe(Math.max(1, rank))}>
                      {def.name}{rank > 0 ? ` · ${rank}` : ''}
                      <small>{def.describe(Math.max(1, rank))}</small>
                    </span>
                    <span className="gu-tr-rbtns">
                      <button type="button" className="gu-curse-btn" aria-label={`${def.name} kaldır`} disabled={rank === 0}
                        onClick={() => send({ t: 'relic', id, add: false })}>−</button>
                      <button type="button" className="gu-curse-btn" aria-label={`${def.name} ekle`}
                        onClick={() => send({ t: 'relic', id, add: true })}>+</button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>
      </Panel>
    </aside>
  );
}
