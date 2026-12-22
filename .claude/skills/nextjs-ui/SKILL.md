---
name: nextjs-ui
description: src/app/ altında sayfa, yerleşim, metadata, API rotası ya da src/components/ altında React bileşeni yazarken kullan (landing, oyun içi menüler, liderlik, profil). App Router sunucu/istemci sınırı, socket ve veri kuralları, stil, hareket ve derleme hataları.
---

# Next.js ve React arayüzü

Yığın: Next.js 16 App Router (Turbopack), React 19, Tailwind 3.4 (`dm-*` renkleri), Framer Motion, Lenis yalnız landing'de.
Landing dili ve kuralları `.claude/rules/landing.md`, oyun içi HUD `.claude/rules/hud.md` (+ skill `add-hud-element`).

## Sunucu / istemci sınırı

- `src/app/**/page.tsx` mümkün olduğunca **sunucu kabuğu**: metadata (`generateMetadata`), OG, statik HTML. Etkileşim ayrı
  `'use client'` bileşende. Örnek: `src/app/game/page.tsx` davet bağlantısının önizlemesini üretir, oyunu `GameClient.tsx` çalıştırır;
  `src/app/page.tsx` yalnız landing kabuğu, kök `components/landing/Landing.tsx`.
- `'use client'` yalnız gereken yaprakta; hook, tarayıcı API'si, Framer Motion, tuval kullanan dosyada şart.
- `next/router` yok, `next/navigation` (`useRouter`, `useSearchParams`, `usePathname`). `useSearchParams` kullanan bileşen
  `<Suspense>` içinde (aksi hâlde derleme statik üretimde kırılır).
- Next 16 (11 Aralık 2026, sahibinin isteğiyle 14'ten geçildi): sayfanın `params` / `searchParams` değeri `Promise`,
  `await` ile okunur (`profile/[id]`, `leaderboard`, `account`, `game`). `revalidateTag` ikinci argüman ister (liderlik
  `{ expire: 0 }`), `NextRequest.ip` yok (adres `x-forwarded-for` / `x-real-ip` başlığından). `@shared` takma adı
  tsconfig `paths` + `next.config.js` `turbopack.resolveAlias`; webpack ayarı yok. next-env.d.ts dosyasını Next üretir, repoda tutulmaz.
  Kurulu sürümün belgeleri `node_modules/next/dist/docs/` içinde: ezberden yazmadan önce ilgili sayfayı oku (`agentRules: false`; derleme yine de güvenlik yükseltmesi hatırlatan küçük bir AGENTS.md yazar, gitignore'da).
- `window`, `localStorage`, `matchMedia` yalnız `useEffect` içinde ya da `typeof window` korumasıyla (hidrasyon farkı olmasın).

## Veri ve durum

- Oyun durumu yalnız `useGameSocket` üzerinden gelir; bileşen socket açmaz, `src/` içinden `server/` import etmez (yalnız `shared/`).
- Ad, sayı, metin `shared/`'dan (landing'de `landing-data.ts` üzerinden); bileşene elle yazılmaz.
- Türetilebilen değer `useState` değil hesap (`useMemo` gerekirse). Effect içinde state zinciri kurma.
- Ağ isteği: liderlik yazımı `/api/runs` (yalnız `{ runId, profileId }`), okumalar sunucu bileşeninde `leaderboard-cache.ts`.
  Yerel kayıtlar `src/lib/*-store.ts` (anahtar sürümlü, eskisini silmez).
- `DATABASE_URL` yalnız sunucu kodunda; istemciye giden env yalnız `NEXT_PUBLIC_*`.

## Stil ve hareket

- Tailwind `dm-*` paleti ve mevcut CSS dosyaları (`globals.css`, `game-ui.css`, `landing.css` `.lp` kapsamı, `records.css`…);
  rastgele hex yazma. Oyun içi küçük etiket `.dm-label`, oyun içi `Button` (`components/game/ui`) büyük harfe çevirmez.
- Hareket transform/opacity ile; kaydırmaya bağlı değer motion value ya da doğrudan DOM yazımı, kaydırmada sayfa state'i yok.
  `prefers-reduced-motion`'da durağan karşılık.
- Bulanıklık/cam kart, özel imleç, eyebrow/kicker yok. Telefon ayrı tasarlanır; 1440 ve 390'da taşma yok.

## Sık hatalar

| Belirti | Neden |
|---|---|
| "useSearchParams() should be wrapped in a suspense boundary" | `<Suspense>` eksik |
| Hidrasyon uyarısı | render'da `Date`, `Math.random`, `window` okundu |
| "You're importing a component that needs useState" | `'use client'` eksik |
| Sunucu kodu istemci paketine girdi | `src/` → `server/` importu ya da `db.ts`'i istemci bileşeni çağırdı |

## Doğrula

```bash
npm run check -- types leaderboard
npm run build            # sunucu/istemci sınırı ve statik üretim hataları burada çıkar
```

Tarayıcıda masaüstü 1440 ve telefon 390 (dikey + yatay) aç, konsolda hata/uyarı kalmasın.
