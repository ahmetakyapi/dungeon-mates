import type { ReactElement } from 'react';
import { ImageResponse } from 'next/og';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { BRAND, COUNTS } from '@/lib/site-meta';

const OG_JPEG_QUALITY = 88;
import {
  Card, Figures, FloorShadow, Hero, LANDING_FIGURES, Lockup, OG_SIZE, TOKENS, art, ogFonts, type HeroId,
} from './card';

const headline = { fontFamily: 'Fraunces', fontWeight: 400, color: BRAND.text, letterSpacing: '-0.02em', lineHeight: 1.02 } as const;

/** The party in two ranks, back rank smaller and higher, on one torch-lit floor. */
async function Party({ ids, cx, floor, gap, s = 1 }: { ids: HeroId[]; cx: number; floor: number; gap: number; s?: number }) {
  const srcs = await Promise.all(ids.map((id) => art(`hero-${id}`)));
  const back = ids.map((id, i) => ({ id, src: srcs[i], i })).filter((h) => h.i % 2 === 1);
  const front = ids.map((id, i) => ({ id, src: srcs[i], i })).filter((h) => h.i % 2 === 0);
  const x0 = cx - ((ids.length - 1) * gap) / 2;
  return (
    <>
      <FloorShadow x={cx} y={floor + 4} w={gap * ids.length + 120} h={110} />
      {back.map((h) => <Hero key={h.id} id={h.id} src={h.src} x={x0 + h.i * gap} floor={floor - 34 * s} s={0.86 * s} />)}
      {front.map((h) => <Hero key={h.id} id={h.id} src={h.src} x={x0 + h.i * gap} floor={floor} s={s} />)}
    </>
  );
}

/** Karanmir in the dark behind the party: dimmed, fading into the floor. */
async function King({ x, y, w, opacity }: { x: number; y: number; w: number; opacity: number }) {
  const t = TOKENS.boss_demon;
  const h = (t.h * w) / t.w;
  // The fade into the floor is baked into the PNG's alpha (satori has no
  // mask on images, and an overlay would hide the torch pool behind him).
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={await art('boss_demon')} width={w} height={h} style={{ position: 'absolute', left: x, top: y, opacity }} />
  );
}

/**
 * satori draws the card and resvg rasterises it to a lossless PNG, which for a
 * card with painted art and a light pool lands at 400-500 KB. WhatsApp drops
 * previews over ~300 KB, so the pixels are re-encoded as a baseline JPEG
 * (opaque card, no alpha needed): about a third of the size, and every crawler
 * reads it.
 */
async function render(node: ReactElement): Promise<Response> {
  const png = Buffer.from(await new ImageResponse(node, { ...OG_SIZE, fonts: await ogFonts() }).arrayBuffer());
  const { data, width, height } = PNG.sync.read(png);
  const jpg = jpeg.encode({ data, width, height }, OG_JPEG_QUALITY).data;
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
}

export async function landingCard() {
  return render(
    <Card
      art={
        <>
          {await King({ x: 742, y: -34, w: 430, opacity: 0.42 })}
          {await Party({ ids: ['archer', 'rogue', 'warrior', 'mage', 'alchemist', 'healer'], cx: 905, floor: 572, gap: 92 })}
        </>
      }
    >
      <Lockup />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
        <div style={{ ...headline, display: 'flex', flexDirection: 'column', fontSize: 80 }}>
          <span>Arkadaşlarınla</span>
          <span>Zindana <span style={{ color: BRAND.ember, fontStyle: 'italic', marginLeft: 18 }}>İn</span></span>
        </div>
        <div style={{ display: 'flex', fontSize: 27, lineHeight: 1.4, color: BRAND.text2, maxWidth: 520 }}>
          {`Tarayıcıda anında başlayan co-op zindan. Solo ya da ${COUNTS.minParty}-${COUNTS.maxParty} kişi, kurulum yok.`}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Figures items={LANDING_FIGURES} />
      </div>
    </Card>,
  );
}

export async function inviteCard(code: string | null) {
  return render(
    <Card
      pool={{ x: 900, y: 470 }}
      art={
        <>
          {await Party({ ids: ['warrior', 'healer', 'mage'], cx: 832, floor: 520, gap: 110, s: 1.04 })}
          {/* The empty place in the party: yours. */}
          <div
            style={{
              position: 'absolute', left: 1018, top: 300, width: 132, height: 214, display: 'flex',
              alignItems: 'center', justifyContent: 'center', borderRadius: 66,
              border: `3px dashed rgba(255,138,61,0.75)`, backgroundColor: 'rgba(255,138,61,0.07)',
            }}
          >
            <span style={{ fontFamily: 'Fraunces', fontStyle: 'italic', fontSize: 40, color: BRAND.ember }}>Sen?</span>
          </div>
          <div style={{ position: 'absolute', left: 998, top: 532, width: 172, display: 'flex', justifyContent: 'center', fontSize: 21, color: BRAND.text2 }}>
            Yerin hazır
          </div>
        </>
      }
    >
      <Lockup />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div style={{ ...headline, display: 'flex', flexDirection: 'column', fontSize: 70 }}>
          <span>Arkadaşın Seni</span>
          <span>Zindana Çağırıyor</span>
        </div>
        {code ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
            <div
              style={{
                display: 'flex', padding: '6px 26px 10px', borderRadius: 18, border: `2px solid rgba(255,138,61,0.55)`,
                backgroundColor: 'rgba(255,138,61,0.08)', fontFamily: 'Plex Mono', fontSize: 72, letterSpacing: '0.12em', color: BRAND.ember,
              }}
            >
              {code}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', fontSize: 24, lineHeight: 1.35, color: BRAND.text2 }}>
              <span style={{ color: BRAND.text }}>Oda kodu</span>
              <span>Dokun, adını yaz, katıl</span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', fontSize: 27, color: BRAND.text2 }}>Dokun, adını yaz, katıl.</div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', fontSize: 23, color: BRAND.text2 }}>
          {`Co-op zindan · ${COUNTS.floors} kat · kurulum yok`}
        </div>
      </div>
    </Card>,
  );
}

export async function creditsCard() {
  const row: (keyof typeof TOKENS)[] = ['mon_slime', 'mon_boss_flame_knight', 'mon_naga', 'mon_minotaur', 'mon_mimic'];
  const srcs = await Promise.all(row.map((k) => art(k)));
  // One bestiary shelf: every token scaled to the same height, back rank first.
  const H = 176;
  const xs = [690, 905, 1110, 795, 1010];
  const floors = [418, 418, 418, 596, 596];
  return render(
    <Card
      pool={{ x: 900, y: 440 }}
      art={
        <>
          <FloorShadow x={900} y={598} w={620} h={80} />
          {row.map((k, i) => {
            const t = TOKENS[k];
            const h = i < 3 ? H * 0.88 : H;
            const w = (t.w * h) / t.h;
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={k} src={srcs[i]} width={w} height={h} style={{ position: 'absolute', left: xs[i] - w / 2, top: floors[i] - h }} />;
          })}
        </>
      }
    >
      <Lockup />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
        <div style={{ ...headline, display: 'flex', fontSize: 84 }}>Görsel Künyesi</div>
        <div style={{ display: 'flex', fontSize: 27, lineHeight: 1.4, color: BRAND.text2, maxWidth: 520 }}>
          Boyama canavarlar, bosslar ve dokular: kaynakları, sanatçıları, lisansları.
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', gap: 12 }}>
          {['CC-BY 4.0', 'CC0', 'Kahramanlar kodla çizildi'].map((t) => (
            <span key={t} style={{ display: 'flex', padding: '6px 16px', borderRadius: 999, border: '1.5px solid rgba(239,230,214,0.18)', fontSize: 20, color: BRAND.text2 }}>{t}</span>
          ))}
        </div>
      </div>
    </Card>,
  );
}
