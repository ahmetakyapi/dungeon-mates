// ==========================================
// Dungeon Mates — Kahraman piksel haritaları
//
// Altı sınıfın başı (saç, şapka, başlık, yüz) ve gövdesi (zırh, cübbe, pelerin,
// atkı, kemer, çanta) elle yerleştirilmiş piksel haritalarıdır: sınıf başına
// ön, yan (sağa bakan) ve arka görünüm. Kimliği baş taşır — chibi oranlarda
// boyun yarısına yakın — ve her sınıfın yüzü ayrıdır: göz biçimi, kaş, ağız.
// Kollar, bacaklar ve silahlar `HeroSprites.ts` / `HeroWeapons.ts` içinde
// parametrik çizilir; kontur ve kenar ışığı pişirme anında eklenir.
//
// Harita karakterleri sınıfın paletinden renge çevrilir ('.' saydam). Tonlar
// dört basamaklıdır ve ton kaydırır: açıklar sarıya/sıcağa, gölgeler mora/soğuğa.
// Tasarımların hepsi özgündür; hiçbir mevcut karakter örnek alınmadı.
// ==========================================

import type { PlayerClass } from '../../../shared/types';

export type HeroView = 'front' | 'side' | 'back';

export type HeadMap = {
  rows: readonly string[];
  /** Çene satırının altına sarkan satır sayısı (uzun saç, omuz pelerini). */
  drop: number;
  /** true: omuzların ÜSTÜNE çizilir (başlık pelerini). false: gövdenin arkasında kalır (uzun saç). */
  over: boolean;
  /** Alttan kaç satır saç/örgü olarak sallanır. */
  sway?: number;
  /** Üstten kaç satır (şapka ucu, tüy, tepe saçı) ters yöne sallanır. */
  swayTop?: number;
  /** Yatay kayma (şapka ucu, tüy başı ortalamayı bozmasın diye). */
  dx?: number;
  /** Göz kırpma: `at` satırından başlayarak bu satırlar yerine geçer. */
  blink?: { at: number; rows: readonly string[] };
};

/** Gövde parçası; (x, y) gövdenin üst-orta noktasına göreli sol üst köşe. */
export type Part = {
  x: number;
  y: number;
  rows: readonly string[];
  /** Alttan kaç satır kumaş olarak sallanır. */
  sway?: number;
};

export type BodyView = {
  /** Gövdenin ve başın arkasında kalanlar (pelerin, atkı ucu, sadak). */
  behind?: readonly Part[];
  torso: Part;
  /** Kolların üstüne binenler (omuzluk, sırt çantası, pelerin sırtı). */
  over?: readonly Part[];
  /** Yalnız kalkanlı silahla çizilir. */
  shield?: Part;
};

export type HeroArt = {
  pal: Readonly<Record<string, string>>;
  head: Readonly<Record<HeroView, HeadMap>>;
  body: Readonly<Record<HeroView, BodyView>>;
};

// Ortak ten ve göz tonları; sınıf paleti üstüne yazar.
const BASE = {
  S: '#fff0dc', s: '#fcd7b2', d: '#eba88a', D: '#c47a6e', b: '#f8a294', m: '#a63c4c',
  E: '#2b1830', w: '#ffffff', W: '#ffffff',
} as const;

// ---------- Savaşçı: kızıl dikenli saç, alın bandı, kalın kaş, geniş sırıtış ----------

const WARRIOR: HeroArt = {
  pal: {
    ...BASE,
    i: '#ffbd6e', H: '#e4582c', h: '#ad3329', g: '#6e1f38', k: '#7a2428',
    e: '#3f8ee0', f: '#1f4c9e', j: '#93d8ff',
    T: '#2a3354', t: '#51649a',
    '1': '#f8fbff', '2': '#cbd6e8', '3': '#919fba', '4': '#586482', '5': '#343b5c',
    R: '#f7695a', r: '#d02c3e', q: '#931b3a', Q: '#5c1236',
    G: '#ffdd6e', y: '#f0a92e', o: '#a8641a',
    L: '#9a683c', l: '#633f26', u: '#3d2619',
  },
  head: {
    front: { drop: 0, over: false, swayTop: 2, rows: [
      '.......H.....H......',
      '..H...HHi...HHi..H..',
      '..HH.HHiiH.HHiiHHH..',
      '.HHiHHHiHHHHHiHHHHh.',
      '.HiiiHHHiiHHHHiiHHh.',
      'HHiiHHHiHHHHHiHHHHhh',
      'hTtttTTTTTTTTTTTTTTg',
      'hHHHHHhHHHHHHhHHHHhg',
      'hHHhHHsHHhHHsSHHhHhg',
      '.hHskkkksSSskkkksHg.',
      '.hHsEEEEsSssEEEEsHg.',
      '.hdsEwfEssssEwfEsdg.',
      '.hdsEeeEssssEeeEsdg.',
      '..dsbjjbssdsbjjbsd..',
      '..dssbbssssssbbssd..',
      '...dsssmWWWmsssdd...',
      '....ddssmmmssddd....',
      '......dddddddd......',
    ], blink: { at: 10, rows: [
      '.hHsssssssssssssHg..',
      '.hdsssssssssssssdg..',
      '.hdsEEEEssssEEEEsdg.',
      '..dsbbbbssdsbbbbsd..',
    ] } },
    side: { drop: 0, over: false, swayTop: 2, rows: [
      '......H.....H.......',
      '..H..HHi...HHi.H....',
      '.HHH.HiiH.HHiiHH....',
      '.HHiHHiiHHHHiHHHH...',
      'HHiiHHHHHHHHHHHHHH..',
      'HiiHHHHHHHHHHHHHHHH.',
      'hTTTTTTTTTTTtttTTTT.',
      'hHHHHHHHHHHhHHHHHHH.',
      'ghHHHHHHHHhHHsHHsHH.',
      'ghHHHHHHHHdsskkkks..',
      '.ghHHHHHhHdssEEEEs..',
      '.ghhHHHhhddsssEwfs..',
      '..ghHHhh.ddsssEeesS.',
      '..gghhg..ddssbbjss..',
      '...gg.....dssbbsss..',
      '..........ddsssmWm..',
      '...........ddsssd...',
      '.............ddd....',
    ], blink: { at: 10, rows: [
      '.ghHHHHHhHdssssss...',
      '.ghhHHHhhddssssss...',
      '..ghHHhh.ddssEEEEsS.',
      '..gghhg..ddssbbbss..',
    ] } },
    back: { drop: 0, over: true, swayTop: 2, rows: [
      '......H.....H.......',
      '..H..HHH...HHH..H...',
      '..HH.HHiH.HHiHHHH...',
      '.HHiHHHiHHHHiHHHHh..',
      '.HiiHHHHHHHHHHHHHh..',
      'HHiHHHHHHHHHHHHHHHhh',
      'hTTTTTTTTtTTTTTTTTTg',
      'hHHHHiHHHTTHHHHHHHhg',
      'hHHHiHHHhTtTHHhHHHhg',
      'hHHHHHHhHTHtHhHHHHhg',
      '.hHhHHHhHtHHTHHHhHg.',
      '.hHhHHhHHHHhHTHhhHg.',
      '.ghHhHhHHhHHHhHhhg..',
      '..ghhHhhHhhHhhHhg...',
      '..gghhhghhhghhhgg...',
      '...gg.hg.ddd.gh.g...',
      '.......ddsssd.......',
      '........dddd........',
    ] },
  },
  body: {
    front: {
      behind: [
        { x: -9, y: 3, sway: 5, rows: [
          '.qrr', '.qrr', '.qrr', '.qrr', '.qrr', 'qrrr', 'qrRr', 'qrRr', 'qrRr', 'qrrr', 'Qqrr', 'Qqqr', '.Qqq',
        ] },
        { x: 5, y: 3, sway: 5, rows: [
          'rqQ.', 'rqQ.', 'rqQ.', 'rqQ.', 'rqQ.', 'rrqQ', 'rrqQ', 'rRqQ', 'rrqQ', 'rrqQ', 'rqqQ', 'rqQQ', 'qQQ.',
        ] },
      ],
      torso: { x: -5, y: 0, rows: [
        '.qrRRRRrq.',
        '4qrrRRrrq4',
        '3222222334',
        '3212222334',
        '3222233344',
        '43223y3344',
        '.43333344.',
        'ulLLGyLLlu',
        '4qrr34rrq5',
        '5qrq45rqq5',
      ] },
      over: [
        { x: -9, y: 0, rows: ['.122.', '12223', '42334', '.445.'] },
        { x: 4, y: 0, rows: ['.223.', '22334', '43345', '.455.'] },
      ],
      shield: { x: 3, y: 2, rows: [
        '.22221.',
        '2rRRrq4',
        '2rRyrq4',
        '2ryGyq4',
        '3rRyrq4',
        '3rrrqq5',
        '.3rqq5.',
        '..345..',
      ] },
    },
    side: {
      behind: [
        { x: -10, y: 1, sway: 6, rows: [
          '....rRr',
          '...qrRr',
          '...qrRr',
          '..qrrRr',
          '..qrrRr',
          '..qrRrr',
          '.qrrRrr',
          '.qrrRrq',
          '.qrRrrq',
          'qrrRrrq',
          'qrrRrq.',
          'qrRrrq.',
          'qrRrq..',
          'QqrrQ..',
          '.QqQ...',
        ] },
      ],
      torso: { x: -4, y: 0, rows: [
        '.qrRRr..',
        '.qrrRRr.',
        '.4322221',
        '.4322222',
        '.4332223',
        '.4433233',
        '..43333.',
        '.ulLLyGl',
        '.5q44rrq',
        '.5qq4rq.',
      ] },
      over: [
        { x: -3, y: 0, rows: ['.1222.', '122233', '423334', '.4445.'] },
      ],
      shield: { x: 1, y: 2, rows: [
        '.2221.',
        '2rRrq4',
        '2RyRq4',
        '2yGyq4',
        '3RyRq4',
        '3rrqq5',
        '.3qq5.',
        '..45..',
      ] },
    },
    back: {
      torso: { x: -5, y: 0, rows: [
        '.4333334..',
        '4333333345',
        '4333333345',
        '4333333345',
        '4433333445',
        '4433334445',
        '.44333445.',
        'ulLLLLLLlu',
        '4qrr34rrq5',
        '5qrq45rqq5',
      ] },
      over: [
        { x: -6, y: 1, sway: 6, rows: [
          '.rRRRRRRRRq.',
          'rRRrRRRRqRRq',
          'rRRrRRRRqRrq',
          'rRrrRRRrqRrq',
          'rRrqRRRrqRrq',
          'rRrqRRRrqrrq',
          'rRrqrRRrqrrq',
          'rRrqrRRrqrrq',
          'rRrqrRrrqrrq',
          'rRrqrRrrqrqq',
          'rRrqrRrqqrqQ',
          'rrrqrrrqqrqQ',
          'qrrqqrrqQrqQ',
          'QqrqQqrqQqqQ',
          '.QqQ.QqQ.QQ.',
        ] },
        { x: -9, y: 0, rows: ['.223.', '22334', '43345', '.455.'] },
        { x: 4, y: 0, rows: ['.122.', '12223', '42334', '.445.'] },
      ],
      shield: { x: -10, y: 2, rows: [
        '.33334.',
        '3444445',
        '3445445',
        '3454545',
        '4445445',
        '4444455',
        '.44455.',
        '..455..',
      ] },
    },
  },
};

// ---------- Büyücü: mor cadı şapkası, düz kesim perçem, yarı kapalı uykulu gözler ----------

const MAGE: HeroArt = {
  pal: {
    ...BASE,
    A: '#6d3fc8', l: '#a077f2', a: '#44248e', z: '#2a1560',
    G: '#ffdd6e', y: '#f0a92e', o: '#a8641a', '*': '#fff7b8',
    i: '#f3e4ff', H: '#c9a0f7', h: '#9266d8', g: '#5b3b9f',
    e: '#f2a22e', f: '#b55c1c', j: '#ffd45e', v: '#eba0b0',
  },
  head: {
    front: { drop: 7, over: false, sway: 5, swayTop: 5, rows: [
      '...............aAAa.......',
      '.............aAAlAAa......',
      '............aAAlAzAAa.....',
      '...........aAAlAa.zAa.....',
      '..........aAAllAa..za.....',
      '..........aAAlAAAa..*.....',
      '.........aAAllAAAAa.......',
      '.........aAlAAAAAAa.......',
      '........aAAlAAA*AAAa......',
      '........yGGGyGGyyyyo......',
      '...aaAAAAAAAAAAAAAAAAaa...',
      '.aAAAllAAAAAAAAAAAAAAAaaz.',
      'aAAllAAAAAAAAAAAAAAAAAAaaz',
      '.zzaaaaaaaaaaaaaaaaaaazz..',
      '...ghHHiiHHHHHHHiHHHHhg...',
      '...ghHiHHHHHHHHHHHHHHhg...',
      '...ghHHhHHsHHHHsHHhHHhg...',
      '...ghHsvvvvsSSsvvvvsHhg...',
      '...ghHEEEEEssssEEEEEHhg...',
      '...ghHsEwfEssssEwfEsHhg...',
      '...ghHdsjjssssssjjsdHhg...',
      '...ghHdbbsssddsssbbdHhg...',
      '...ghHHdssssmmsssdHHhg....',
      '...ghHH.ddssssssd.HHhg....',
      '..ghHHh...dddddd..hHHhg...',
      '..ghHH.............HHhg...',
      '..ghHh.............hHhg...',
      '..ghHH.............HHhg...',
      '...ghH.............Hhg....',
      '...ghh.............hhg....',
      '....gh.............hg.....',
    ], blink: { at: 17, rows: [
      '...ghHsvvvvsSSsvvvvsHhg...',
      '...ghHssssssssssssssHhg...',
      '...ghHEEEEEssssEEEEEHhg...',
      '...ghHdssssssssssssdHhg...',
    ] } },
    side: { drop: 7, over: false, sway: 5, swayTop: 5, dx: -1, rows: [
      '......aAAa................',
      '.....aAlAAAa..............',
      '....aAzAAlAAa.............',
      '....az.aAAlAAa............',
      '....a...aAAlAAa...........',
      '...*....aAAAlAAa..........',
      '.......aAAAAllAAa.........',
      '.......aAAAAAlAAa.........',
      '......aAAA*AAAlAAa........',
      '......oyyyGGyGGGGy........',
      '..aaAAAAAAAAAAAAAAAAAAa...',
      'aAAAAAAAAAAAAAAAAllAAAAAa.',
      'zaaAAAAAAAAAAAAAAAAllAAAAa',
      '.zzaaaaaaaaaaaaaaaaaaaaaz.',
      '....ghHHHHHiHHHHHsHHsH....',
      '....ghHHHHiHHHHHsHsssH....',
      '...ghHHHHHHHHHHdssssss....',
      '...ghHHHHHHHhHHdssEEEEs...',
      '...ghHHHHHHhhHddsssfwes...',
      '..ghHHHHHhHhHHddssssjjsS..',
      '..ghHHHHhHHhH.ddssbbsss...',
      '..ghHHHHhHHh...dssssmm....',
      '..ghHHHhHHh.....ddssd.....',
      '..ghHHHhHHh......ddd......',
      '..ghHHhHHHh...............',
      '..ghHHhHHh................',
      '..ghHhHHHh................',
      '...ghHHhHh................',
      '...ghHhHh.................',
      '....ghhh..................',
      '.....gh...................',
    ], blink: { at: 17, rows: [
      '...ghHHHHHHHhHHdssssss....',
      '...ghHHHHHHhhHddsEEEEEs...',
      '..ghHHHHHhHhHHddssvvvssS..',
    ] } },
    back: { drop: 8, over: true, sway: 5, swayTop: 5, rows: [
      '.......aAAa...............',
      '......aAAlAAa.............',
      '.....aAAzAlAAa............',
      '.....aAz.aAlAAa...........',
      '.....az..aAllAAa..........',
      '.....*..aAAAlAAa..........',
      '.......aAAAAllAAa.........',
      '.......aAAAAAAlAa.........',
      '......aAAAAAAAlAAa........',
      '......oyyyyGGyGGGy........',
      '...aaAAAAAAAAAAAAAAAAaa...',
      '.zaaAAAAAAAAAAAAAAllAAAAa.',
      'zaaAAAAAAAAAAAAAAAAAllAAAa',
      '..zzaaaaaaaaaaaaaaaaaaaz..',
      '...ghHHHHHHHHHHHHHHHHhg...',
      '...ghHHHHHHHHHHHHHHHHhg...',
      '...ghHiiiHHiiiiHHiiHHhg...',
      '...ghiiHHhiiHHHhHiiHHhg...',
      '...ghHHHHhHHHHHhHHHHHhg...',
      '...ghHHHHhHHHHHhHHHHHhg...',
      '...ghHHHHhHHHHHhHHHhHhg...',
      '...ghHHHhHHHHHHhHHHhHhg...',
      '...ghHHHhHHHhHHHhHHhHhg...',
      '..ghHHHHhHHHhHHHhHHhHHhg..',
      '..ghHHHHhHHHhHHHhHHHhHhg..',
      '..ghHHHhHHHHhHHHhHHHhHhg..',
      '..ghHHHhHHHHhHHHHhHHhHhg..',
      '..ghHHHhHHHhHHHHHhHHhHhg..',
      '...ghHHhHHHhHHHHhHHHhhg...',
      '...ghhHhHHhHHHHhHHHhhgg...',
      '....gghHhhgHHHhgHhhgg.....',
      '......gg..gghgg.ggg.......',
    ] },
  },
  body: {
    front: {
      torso: { x: -7, y: 0, sway: 4, rows: [
        '..aAAy**yAAa..',
        '.aAlAAyyAAAAa.',
        '.aAlAAAAAAAAa.',
        '.yGyyGyyGyyGo.',
        '..aAlAAAAAAz..',
        '..aAlAAAAAaz..',
        '..oGGyGGyyyo..',
        '..aAlAAAAAaz..',
        '.aAllAAAAAAaz.',
        '.aAlAAAaAAAaz.',
        '.aAlAA*aAAAaz.',
        'aAAlAAAaAAAAaz',
        'aAllAAAaAA*Aaz',
        'aAlAAAAaAAAAaz',
        'aAlAAAAaAAAAaz',
        'aAAAAAaaAAAaaz',
        'yGGyyGGyyGGyyo',
        '.zaazzaazzaaz.',
      ] },
    },
    side: {
      torso: { x: -4, y: 0, sway: 4, rows: [
        '.aAAyAa..',
        'aAAAAyAa.',
        'aAlAAAAa.',
        'oyGyyGyo.',
        '.aAlAAz..',
        '.aAlAAz..',
        '.oGGyyo..',
        '.aAlAAz..',
        'aAAlAAaz.',
        'aAAlAAaz.',
        'aAlAA*az.',
        'aAlAAAAaz',
        'aAlAAAAaz',
        'aAAlAAAaz',
        'aAAlAAAaz',
        'aAAAAAaaz',
        'yGGyyGGyo',
        '.zaazzaz.',
      ] },
    },
    back: {
      torso: { x: -7, y: 0, sway: 4, rows: [
        '..aAAAAAAAAa..',
        '.aAlAAAAAAAAa.',
        '.aAlAAAAAAAAa.',
        '.yGyyGyyGyyGo.',
        '..aAlAAAAAAz..',
        '..aAlAAAAAaz..',
        '..oGGyGGyyyo..',
        '..aAlAAAAAaz..',
        '.aAllAAAAAAaz.',
        '.aAlAAAaAAAaz.',
        '.aAlAAAaAAAaz.',
        'aAAlAAAaAAAAaz',
        'aAllAAAaAAAAaz',
        'aAlAAAAaAAAAaz',
        'aAlAAAAaAAAAaz',
        'aAAAAAaaAAAaaz',
        'yGGyyGGyyGGyyo',
        '.zaazzaazzaaz.',
      ] },
    },
  },
};

// ---------- Okçu: yeşil kukuleta, tüy, yana taranmış sarı perçem, çekik keskin gözler ----------

const ARCHER: HeroArt = {
  pal: {
    ...BASE,
    q: '#86e094', K: '#3fa868', k: '#237a55', z: '#165043',
    F: '#fbf6ea', f: '#e8483f', c: '#c9c2b0',
    i: '#fff6b8', H: '#f7d568', h: '#d19a34', g: '#96602a',
    R: '#e03f4a', e: '#2fa96c', n: '#17603f', j: '#9df5b8',
    L: '#cfa069', l: '#98693b', u: '#603e22', U: '#3b2519',
    G: '#ffdd6e', y: '#f0a92e', o: '#a8641a',
    P: '#d9c7a0',
  },
  head: {
    front: { drop: 5, over: true, sway: 3, swayTop: 3, rows: [
      '.................f.....',
      '................fF.....',
      '.......kKKKKKq..fFc....',
      '.....kKKKKKKKqqFFc.....',
      '....kKKKKKKKKKKqFck....',
      '...kKKKKKKKKKKKKqKKk...',
      '..kKKKKkzzzzzzzzkKqKk..',
      '.kKKKkzhHHiiHHHHhzkKKk.',
      '.kKKzhHHiiHHHHHHHhzKKk.',
      'kKKzhHHiHHHHHHHsHHhzKKk',
      'kKKzhHHHsHHHHssSsHHhzKk',
      'kKKzhEHssssSSsssssEhzKk',
      'kKKzhsEEEEssssEEEEshzKk',
      'kKKzhsEwnEssssEwnEshzKk',
      'kKKzhdEejEssssEejEdhzKk',
      'kKKkzdbjjsssdssjjbdzkKk',
      '.kKKzdsssssmmsssssdzKKk',
      '.kKKkzddssssssssddzkHhk',
      '..kKKkzzddddddddzzkKhHk',
      '..kKKKKkzzzzzzzzkKKKHhk',
      '...kkKKKKKKKKKKKKKkkhH.',
      '.....kkkkkkkkkkkkk..Hh.',
      '....................hR.',
    ], blink: { at: 11, rows: [
      'kKKzhsHssssSSsssssshzKk',
      'kKKzhsssssssssssssshzKk',
      'kKKzhsssssssssssssshzKk',
      'kKKzhdEEEEssssEEEEdhzKk',
      'kKKkzdbbsssdssssbbdzkKk',
    ] } },
    side: { drop: 5, over: true, sway: 3, swayTop: 3, rows: [
      '..........f.........',
      '.........fF.........',
      '.....kKKKFFc........',
      '...kKKKKKKFcq.......',
      '..kKKKKKKKKcqK......',
      '.kKKKKKKKKKKKqKK....',
      'kKKKKKKKKKKKKKqKK...',
      'kKKKKKKKKkzzzzkKK...',
      'kKKKKKKKkzHHiHHzK...',
      'kkKKKKKKzHHiHHsHz...',
      '.kKKKKKKzHHHsssss...',
      '.kKKKKKKzhHdsssEs...',
      '..kKKKKKzhdsssEEEE..',
      '..kKKKKKzhdssswnEs..',
      '..kKKKKKzddsssjeEsS.',
      '..kKKKKKKzdssbbsss..',
      '...kKKKKKzddssssm...',
      '...kKKKKKKzddssd....',
      '...kKKKKKKKzHhd.....',
      '....kkKKKKKkhH......',
      '.....kkkkkk.Hh......',
      '............hH......',
      '............R.......',
    ], blink: { at: 11, rows: [
      '.kKKKKKKzhHdsssss...',
      '..kKKKKKzhdssssss...',
      '..kKKKKKzhdssEEEEs..',
      '..kKKKKKzddssbbbssS.',
    ] } },
    back: { drop: 6, over: true, sway: 3, swayTop: 3, rows: [
      '....f...............',
      '....Ff..............',
      '....cFf..KKKKq......',
      '....cFFqKKKKKKKq....',
      '....kcFKKKKKKKKKqk..',
      '...kKKqKKKKKKKKKKqk.',
      '..kKKqKKKKKKKKKKKKqk',
      '.kKqKKKKKKKKKKKKKzKk',
      '.kKqKKKKKKkKKKKKKzKk',
      'kKqKKKKKKkKKKKKKKKzk',
      'kKqKKKKKKkKKKKKKKKzk',
      'kKqKKKKKkKKKKKKKKKzk',
      'kKqKKKKKkKKKKKKKKzzk',
      'kKKqKKKKkKKKKKKKKzzk',
      '.kKqKKKKKkKKKKKKKzk.',
      '.kKKqKKKKkKKKKKKzzk.',
      '..kKKqKKKKkKKKKzzk..',
      '..kzKKKKKKkKKKKKzk..',
      '...kzzKKKKKKKKzzk...',
      '....kkzzKKKKzzkk....',
      '......kkzzzzkk......',
      '........kkkk........',
      '.........zk.........',
      '..........z.........',
    ] },
  },
  body: {
    front: {
      behind: [
        // Omzun üstünden görünen ok tüyleri
        { x: 5, y: -6, rows: ['.f.F', 'fF.c', '.PfP', '.P.P', '.P.P'] },
      ],
      torso: { x: -5, y: 0, rows: [
        '.kKKqKKKk.',
        'lkKKKKKKku',
        'lLULlllluu',
        'lLlULllluu',
        'lLLlULlluu',
        'lLLllULluu',
        '.lLlllUlu.',
        'UuuyGyuuUU',
        'kKqKKkKKkz',
        'kKqKkkKKkz',
        '.kKk..kKz.',
      ] },
      over: [
        // Kemerde kese
        { x: 2, y: 7, rows: ['Lll', 'LyU', 'luU'] },
      ],
    },
    side: {
      behind: [
        // Sırtta sadak ve oklar
        { x: -8, y: -6, rows: [
          '.f..F..',
          'fF.fc..',
          '.P..P.f',
          '.P..P.F',
          '..P.P.P',
          '..LllP.',
          '..LlluP',
          '..yGyy.',
          '...Lllu',
          '...LllU',
          '...Lllu',
          '....llU',
          '....luU',
          '.....U.',
        ] },
      ],
      torso: { x: -4, y: 0, rows: [
        '.kKKqKk.',
        '.ukKKKKk',
        '.ulLULLl',
        '.ullULLL',
        '.ulllULL',
        '.uullUlL',
        '..ullll.',
        '.UuuyGyu',
        '.zkKqKKk',
        '.zkKKqKk',
        '..zk.Kk.',
      ] },
      over: [
        { x: -2, y: 7, rows: ['Lll', 'LyU', 'luU'] },
      ],
    },
    back: {
      torso: { x: -5, y: 0, rows: [
        '.kKKKKKKk.',
        'lkKKKKKKku',
        'lLlllllluu',
        'lLlllllluu',
        'lLLlllluuu',
        'lLLlllluuu',
        '.lLllluuu.',
        'UuuuuuuuUU',
        'kKKKkKKKkz',
        'kKKKkkKKkz',
        '.kKk..kKz.',
      ] },
      over: [
        // Çapraz sadak
        { x: -2, y: -5, rows: [
          '..f..F.',
          '.fF.fc.',
          '..P..P.',
          '..P.P..',
          '.LllP..',
          '.LlluP.',
          '.yGyyo.',
          '..Lllu.',
          '..LllU.',
          '...Lllu',
          '...LllU',
          '....luU',
          '.....U.',
        ] },
      ],
    },
  },
};

// ---------- Şifacı: uzun sarı saç, taç, iri yumuşak gözler, tatlı gülümseme ----------

const HEALER: HeroArt = {
  pal: {
    ...BASE,
    i: '#fffbe0', H: '#fbe28f', h: '#dcae56', g: '#a9773f',
    G: '#ffdd6e', y: '#f0a92e', o: '#a8641a',
    J: '#4fd6c8', K: '#e6fffb', x: '#1f8f88',
    e: '#35b9b2', f: '#17736f', j: '#a8f6ec',
    P: '#ffffff', p: '#eeecf8', c: '#c6c1e2', C: '#9892c0',
  },
  head: {
    front: { drop: 8, over: false, sway: 5, swayTop: 2, rows: [
      '..........i.........',
      '.........ih.........',
      '.....HHHHiHHHHH.....',
      '...HHHiiiHHHHHHHh...',
      '..HHiiiHHHHHHHHHHh..',
      '.hHiiHHHHHHHHHHHHHh.',
      '.hyGGyyGyJKyGyyGGoh.',
      'hHHHHHHHHxJHHHHHHHhg',
      'hHHHHsHHHHHHHsHHHHhg',
      'hHHsssssSSSsssssHHhg',
      'hHHsEEEEsSssEEEEsHhg',
      'hHdEwffEssssEwffEdhg',
      'hHdEffeEssssEffeEdhg',
      'hHdEejwEssssEejwEdhg',
      'hHdsjjssssssssjjsdhg',
      'hHHdbbbssmmssbbbdHhg',
      'hHH.dssssssssssd.HHg',
      'hHh..ddssssssdd..hHg',
      'hHH....dddddd....HHg',
      'hHh..............hHg',
      'hHH..............HHg',
      '.hH..............Hh.',
      '.hHh............hHg.',
      '.hHH............HHg.',
      '..hH............Hg..',
      '..hh............hg..',
    ], blink: { at: 10, rows: [
      'hHHsssssSSsssssssHhg',
      'hHdssssssssssssssdhg',
      'hHdEsssEssssEsssEdhg',
      'hHdsEEEssssssEEEsdhg',
      'hHdsbbbssssssbbbsdhg',
    ] } },
    side: { drop: 8, over: false, sway: 5, swayTop: 2, rows: [
      '.........i..........',
      '........ih..........',
      '.....HHHHiHHH.......',
      '...HHHiiiHHHHHH.....',
      '..HHiiiHHHHHHHHH....',
      '.hHiiHHHHHHHHHHHH...',
      '.hoyGyyGyyGGyyGJK...',
      'ghHHHHHHHHHHHHHxJH..',
      'ghHHHHHHHHHHHsHHHH..',
      'ghHHHHHHHHHdsssssS..',
      'ghHHHHHHHHHdssEEEEs.',
      'ghHHHHHHHhHdssEwffs.',
      'ghHHHHHHhhHddsEffes.',
      'ghHHHHHhHhH.dsEejwsS',
      '.ghHHHHhHh..dssjjss.',
      '.ghHHHHhHh..dsbbbsm.',
      '.ghHHHhHHh...dsssss.',
      '.ghHHHhHh.....ddsd..',
      '.ghHHhHHh......dd...',
      '.ghHHhHh............',
      '..ghHhHh............',
      '..ghHHh.............',
      '..ghHhh.............',
      '...ghh..............',
      '...gh...............',
      '....g...............',
    ], blink: { at: 10, rows: [
      'ghHHHHHHHHHdssssss..',
      'ghHHHHHHHhHdssssss..',
      'ghHHHHHHhhHddsEsssE.',
      'ghHHHHHhHhH.dssEEEsS',
      '.ghHHHHhHh..dsbbbss.',
    ] } },
    back: { drop: 9, over: true, sway: 5, swayTop: 2, rows: [
      '.........i..........',
      '.........hi.........',
      '.....HHHHHiHHHH.....',
      '...hHHHHHiiiHHHHH...',
      '..hHHHHHHHiiiHHHHH..',
      '.hHHHHHHHHHHiiHHHHh.',
      '.hoGGyyGyyGyyGyyGyh.',
      'ghHHHHHHHHHHHHHHHHhg',
      'ghHiiiHHiiiiHHiiHHhg',
      'ghiiHHhiiHHHhHiHHHhg',
      'ghHHHHhHHHHHhHHHHHhg',
      'ghHHHHhHHHHHhHHHhHhg',
      'ghHHHhHHHHHHhHHHhHhg',
      'ghHHHhHHHhHHHhHHhHhg',
      'ghHHHhHHHhHHHhHHhHhg',
      'ghHHHhHHHhHHHhHHHhhg',
      'ghHHhHHHHhHHHhHHHhhg',
      'ghHHhHHHHhHHHHhHHhhg',
      'ghHHhHHHhHHHHHhHHhhg',
      '.ghHhHHHhHHHHhHHHhg.',
      '.ghHhHHHhHHHHhHHhhg.',
      '.ghHHhHHhHHHhHHHhhg.',
      '..ghHhHHHhHHhHHhhg..',
      '..gghHhHHhHHhHhhgg..',
      '...gghhHhhHhhHhgg...',
      '.....gghggghgghg....',
      '.......g...g..g.....',
    ] },
  },
  body: {
    front: {
      torso: { x: -7, y: 0, sway: 4, rows: [
        '..cpPyJKyPpc..',
        '.cpPPPyyPPPpc.',
        '.cpPPPPPPPPpc.',
        '.oyGyyGGyyGyo.',
        '..cpPPyGPppC..',
        '..cpPPyGPppC..',
        '..xJJKJJJJxx..',
        '..cpPPyGPpcC..',
        '.cpPPPyGPPpcC.',
        '.cpPPPyGPPpcC.',
        '.cpPPpyJppPcC.',
        'cpPPPpyGpPPpcC',
        'cpPPPpyGpPPpcC',
        'cpPPPpoypPPpcC',
        'cpPPPpPpcPPpcC',
        'cppPPppccPPccC',
        'yGGyyGGyyGGyyo',
        '.CccCCccCCccC.',
      ] },
    },
    side: {
      torso: { x: -4, y: 0, sway: 4, rows: [
        '.cPPyJc..',
        'cpPPPyPc.',
        'cpPPPPPc.',
        'oyGyyGyo.',
        '.cpPPyC..',
        '.cpPPyC..',
        '.xJKJJx..',
        '.cpPPyC..',
        'cpPPPGcC.',
        'cpPPPycC.',
        'cpPPpJcC.',
        'cpPPPpGcC',
        'cpPPPpycC',
        'cpPPPPpcC',
        'cppPPPpcC',
        'cppPPpccC',
        'yGGyyGGyo',
        '.CccCCcC.',
      ] },
    },
    back: {
      torso: { x: -7, y: 0, sway: 4, rows: [
        '..cpPPPPPPpc..',
        '.cpPPPPPPPPpc.',
        '.cpPPPPPPPPpc.',
        '.oyGyyGGyyGyo.',
        '..cpPPPPPppC..',
        '..cpPPPPPppC..',
        '..xJJJJJJJxx..',
        '..cpPPPPPpcC..',
        '.cpPPPPpPPpcC.',
        '.cpPPPPpPPpcC.',
        '.cpPPpPpPpPcC.',
        'cpPPPpPPpPPpcC',
        'cpPPPpPPpPPpcC',
        'cpPPPpPPpPPpcC',
        'cpPPPpPpcPPpcC',
        'cppPPppccPPccC',
        'yGGyyGGyyGGyyo',
        '.CccCCccCCccC.',
      ] },
    },
  },
};

// ---------- Haydut: sivri kara kukuleta, kırmızı maske, kedi gözleri, beyaz perçem ----------

const ROGUE: HeroArt = {
  pal: {
    ...BASE,
    C: '#2f3b50', c: '#171d2c', x: '#586d8a', X: '#8ea8c8',
    V: '#f4f7fc', v: '#b7c4da',
    R: '#e83b4b', r: '#ac1d38', q: '#6d1232', Q: '#450d2c', Y: '#ff8078',
    e: '#58e0f0', j: '#c4faff', p: '#0f5a78', k: '#1d2433',
    d: '#d99a7c',
    T: '#27586a', t: '#183a48', u: '#0e2029', I: '#3f8ea0',
    L: '#8a5c34', l: '#4d311d', y: '#f0a92e', G: '#ffdd6e',
  },
  head: {
    front: { drop: 2, over: true, rows: [
      '.........cCx........',
      '.......cCCCxx.......',
      '.....ccCCCCCxxC.....',
      '....cCCCCCCCCxXCc...',
      '...cCCCCCCCCCCxXCc..',
      '..cCCCCccccccCCxCCc.',
      '.cCCCccVVVVvsccCCCc.',
      '.cCCcVVVvVVsssdcCCc.',
      'cCCCcVvVsvsssssdCCCc',
      'cCCcsEEEEssEEEEsdCCc',
      'cCCcsewpessewpesdCCc',
      'cCCcdjepjssjepjddCCc',
      'cCCcrRYYRRRRRRRrqCCc',
      'cCCcrRRRRRRRRRRrqCCc',
      '.cCCqrRRRRRRRRrqCCc.',
      '.cCCcqrrRRRRrrqcCCc.',
      '..cCCcqqrrrrqqcCCc..',
      '..ccCCCcqqqqcCCCcc..',
      '....ccCCCCCCCCcc....',
    ], blink: { at: 9, rows: [
      'cCCcsssssssssssssCCc',
      'cCCcsEEEEssEEEEsdCCc',
      'cCCcdsssssssssdddCCc',
    ] } },
    side: { drop: 2, over: true, rows: [
      '........cCx.........',
      '......cCCCxx........',
      '....ccCCCCCxxC......',
      '...cCCCCCCCCxXCc....',
      '..cCCCCCCCCCCxXCc...',
      '.cCCCCCCCCCCCCxCc...',
      'cCCCCCCCCCcccccCc...',
      'cCCCCCCCCcVVVvscc...',
      'cCCCCCCCcVvVssss....',
      'cCCCCCCCcdssEEEEs...',
      '.cCCCCCCcdssewpes...',
      '.cCCCCCCcddsjepjs...',
      '.cCCCCCCcrRRRYYRRr..',
      '..cCCCCCcrRRRRRRRr..',
      '..cCCCCCCqrRRRRRr...',
      '..cCCCCCCcqrrRRr....',
      '...cCCCCCCcqqrr.....',
      '...ccCCCCCCcqq......',
      '.....ccCCCCc........',
    ], blink: { at: 9, rows: [
      'cCCCCCCCcdsssssss...',
      '.cCCCCCCcdssEEEEs...',
      '.cCCCCCCcddssssss...',
    ] } },
    back: { drop: 2, over: true, rows: [
      '.........cCx........',
      '.......cCCCxx.......',
      '.....ccCCCCCxxC.....',
      '....cCCCCCCCCxXCc...',
      '...cCCCCCCCCCCxXCc..',
      '..cCCCCCCCCCCCCxCCc.',
      '.cCCCCCCCcCCCCCCxCc.',
      '.cCCCCCCCcCCCCCCCCc.',
      'cCCCCCCCcCCCCCCCCCCc',
      'cCCCCCCCcCCCCCCCCCCc',
      'cCCCCCCCcCCCCCCCCCCc',
      'cCCCCCCCCcCCCCCCCCCc',
      'cCCCCCCCCcCCCCCCCCCc',
      '.cCCCCCCCcCCCCCCCCc.',
      '.cCCCCCCCCcCCCCCCCc.',
      '..cCCCqrRRRRRrqCCc..',
      '..ccCCCqrrRRrqCCcc..',
      '....ccCCCCCCCCcc....',
      '......cccccccc......',
    ] },
  },
  body: {
    front: {
      behind: [
        // Rüzgârda uçuşan atkı ucu
        { x: 5, y: -1, sway: 4, rows: [
          'rRRr...',
          'qrRRRr.',
          '.qrRRRr',
          '..qrrRr',
          '...qrrR',
          '...qqrr',
          '....qrr',
          '....Qqr',
          '.....Qq',
        ] },
      ],
      torso: { x: -5, y: 0, rows: [
        'qrRRRRRrrq',
        '.qrrRRrrq.',
        'tTLTTTTLtu',
        'tITLTTLTtu',
        'tITTLLTTtu',
        'tTTLTTLTtu',
        '.tLTTTTLu.',
        'lLLLyeLLll',
        'tTtlLltTtu',
        'ut......uu',
      ] },
      over: [
        { x: -6, y: 7, rows: ['Lll', 'Lyl', 'lll'] },
      ],
    },
    side: {
      behind: [
        { x: -13, y: -1, sway: 9, rows: [
          '.......rRRr',
          '.....rRRRrq',
          '...rRRRrrq.',
          '..rRRrrqq..',
          '.rRrrqq....',
          'rRrqq......',
          'rrq........',
          'qq.........',
        ] },
      ],
      torso: { x: -4, y: 0, rows: [
        '.qrRRRr.',
        '..qrrRr.',
        '.utTLTTI',
        '.utTTLTT',
        '.utTTTLT',
        '.uttTTTL',
        '..utTTT.',
        '.lLLLyel',
        '.utlLltT',
        '.uu...t.',
      ] },
      over: [
        { x: -3, y: 7, rows: ['Lll', 'Lyl', 'lll'] },
      ],
    },
    back: {
      torso: { x: -5, y: 0, rows: [
        'qrRRRRRrrq',
        '.tTTTTTTu.',
        'tTLTTTTLtu',
        'tTTLTTLTtu',
        'tTTTLLTTtu',
        'tTTLTTLTtu',
        '.tLTTTTLu.',
        'lLLLLLLLll',
        'tTtlLltTtu',
        'ut......uu',
      ] },
      over: [
        // Sırtta düğüm ve iki uç
        { x: -3, y: -1, sway: 6, rows: [
          '.rRRr.',
          'qrRRrq',
          '.rr.Rr',
          '.Rr.rR',
          'rRr.rr',
          'rr..qr',
          'qr..qr',
          'q...Qq',
          'Q....Q',
        ] },
      ],
    },
  },
};

// ---------- Simyacı: dağınık yeşil saç, alında gözlük, yuvarlak meraklı gözler, çil, kedi ağzı ----------

const ALCHEMIST: HeroArt = {
  pal: {
    ...BASE,
    i: '#e6f58c', H: '#a6c44c', h: '#6f9238', g: '#3f6a3c', k: '#55772f',
    B: '#f0c058', n: '#9a6a22', N: '#5c3a1c', X: '#62e8d2', Y: '#f0fffb', x: '#2a9e98', p: '#5a3a22',
    e: '#c97c28', f: '#7d451a', j: '#ffd27a',
    O: '#f4bc4e', o: '#cc882c', a: '#8f5622', A: '#5c3520', U: '#ffe394',
    V: '#51392c', v: '#35241d',
    L: '#9a683c', l: '#633f26', y: '#f0a92e', G: '#ffdd6e',
    '1': '#8fe83a', '2': '#62e8d2', '3': '#ff7ab8', '4': '#e9ffb0', '5': '#3f8f1c', '6': '#d7f5e6',
    F: '#c98e6c',
  },
  head: {
    front: { drop: 0, over: false, swayTop: 2, rows: [
      '....H...H.....H.....',
      '..H.HH.HHi...HH..H..',
      '..HHHHHHiiH.HHHHHH..',
      '.HHHiHHiiHHHHHHHHHH.',
      'HHHiiHHHHHHHHHHHHhHH',
      '.HpnBBBBnppnBBBBnpH.',
      'HHpBXYYXBNNBXYYXBpHh',
      '.HpnBXXBnppnBXXBnpHh',
      'hHHnnBBnHHHHnBBnnHHh',
      'hHHsHsssHHsHsssHsHhg',
      '.hHssEEssSSssEEssHg.',
      '.hdsEwfEssssEwfEsdg.',
      '.hdsEfjEssssEfwEsdg.',
      '..dssjjsssdssjjssd..',
      '..dFbFbssssssbFbFd..',
      '...dssssmssmssssd...',
      '....ddsssmmsssdd....',
      '......dddddddd......',
    ], blink: { at: 10, rows: [
      '.hHssssssSSssssssHg.',
      '.hdssEEssssssEEssdg.',
      '.hdsEssEssssEssEsdg.',
      '..dssssssssssssssd..',
    ] } },
    side: { drop: 0, over: false, swayTop: 2, rows: [
      '...H...H.....H......',
      '..HHH.HHi...HHH.H...',
      '.HHHHHHiiH.HHHHHH...',
      '.HHHiHHiiHHHHHHHHH..',
      'HHHiiHHHHHHHHHHHHHH.',
      '.HHHHpppppppnBBBBn..',
      'HHHHHHHHHHHHBXYYXB..',
      '.HHHHHHHHHHHnBXXBn..',
      'hHHHHHHHHHHHHnBBnH..',
      'hHHHHHHHHHdsHsssHs..',
      '.hHHHHHHhHdssssEEs..',
      '.ghHHHHhhddsssEwfs..',
      '.ghhHHhh.ddsssEfjsS.',
      '..gghhg..ddssssjjs..',
      '...gg.....dsFbFsss..',
      '..........ddssssmm..',
      '...........ddsssd...',
      '.............ddd....',
    ], blink: { at: 10, rows: [
      '.hHHHHHHhHdsssssss..',
      '.ghHHHHhhddsssEEss..',
      '.ghhHHhh.ddssEssEsS.',
      '..gghhg..ddssssssss.',
    ] } },
    back: { drop: 0, over: true, swayTop: 2, rows: [
      '....H...H.....H.....',
      '..H.HH.HHH...HH..H..',
      '..HHHHHHHiH.HHHHHH..',
      '.HHHHHHHiiHHHHHHHHH.',
      'HHHHHHHHiHHHHHHHHhHH',
      '.HpppppppppppppppH..',
      'HHpppppppnBnpppppHHh',
      '.HHHHiHHHHHHHHHHHHHh',
      'hHHHiHHHHhHHHHhHHHHh',
      'hHHHHHHhHHHHHhHHHHhg',
      '.hHhHHHhHHHhHHHHhHg.',
      '.hHhHHhHHHHhHHHhhHg.',
      '.ghHhHhHHhHHHhHhhg..',
      '..ghhHhhHhhHhhHhg...',
      '..gghhhghhhghhhgg...',
      '...gg.hg.ddd.gh.g...',
      '.......ddsssd.......',
      '........dddd........',
    ] },
  },
  body: {
    front: {
      torso: { x: -6, y: 0, sway: 3, rows: [
        '.UOOvVVvOOo.',
        '.OOUvVVvoOo.',
        '.OOoLVVvoOa.',
        '.OOovLVvoOa.',
        '.OOo41LvoOa.',
        '.OOov42LoOa.',
        '.OOovV43Loa.',
        '.lLLLyGLLll.',
        'OOOo.vv.oOOa',
        'OOo......oOa',
        'OOo......oOa',
        'oOo......ooa',
        '.aa......aA.',
      ] },
    },
    side: {
      behind: [
        // Sırt çantası ve içinden taşan büyük şişe
        { x: -9, y: -6, rows: [
          '..N...',
          '..6...',
          '..6...',
          '.6166.',
          '.4115.',
          '.1115.',
          '.1155.',
          'LLLLl.',
          'LLlll.',
          'LyGll.',
          'Lllll.',
          'LllllA',
          'lllAA.',
        ] },
      ],
      torso: { x: -4, y: 0, sway: 3, rows: [
        '.aOOUOv.',
        '.aoOOUV.',
        '.aoOOLV.',
        '.aoOOvL.',
        '.aoOO1vL',
        '.aoOOv2V',
        '.aoOOOv.',
        '.llLLyGl',
        'aoOOOo..',
        'aoOOo...',
        'aooOo...',
        'AaoOo...',
        '.Aaa....',
      ] },
    },
    back: {
      torso: { x: -6, y: 0, sway: 3, rows: [
        '.oOOOOOOOOo.',
        '.OOUOOOOOoa.',
        '.OOOOOOOOoa.',
        '.OOOOoOOOoa.',
        '.OOOOoOOOoa.',
        '.OOOOoOOOoa.',
        '.OOOooOOooa.',
        '.lLLLLLLLll.',
        'OOOOoaOOOooa',
        'OOOooaOOOooa',
        'OOOooAoOOooa',
        'oOooaAooOoaa',
        '.aaa..AaaaA.',
      ] },
      over: [
        // Sırt çantası, kayışlar ve taşan şişe
        { x: -5, y: -5, rows: [
          '......N...',
          '......6...',
          '.....6166.',
          '.....4115.',
          '.....1115.',
          '.....1155.',
          'lLLLLLLLLl',
          'LLLLLlLLll',
          'LLyGLlLlll',
          'LLLLLlLlll',
          'LLLlllllll',
          'lLllllllAl',
          '.lllAAAAl.',
        ] },
      ],
    },
  },
};

export const HERO_ART: Readonly<Record<PlayerClass, HeroArt>> = {
  warrior: WARRIOR, mage: MAGE, archer: ARCHER, healer: HEALER, rogue: ROGUE, alchemist: ALCHEMIST,
};

const VIEWS = ['front', 'side', 'back'] as const;

function checkRows(problems: string[], tag: string, rows: readonly string[], pal: Readonly<Record<string, string>>, width = rows[0].length): void {
  rows.forEach((row, i) => {
    if (row.length !== width) problems.push(`${tag} satır ${i}: ${row.length} ≠ ${width}`);
    for (const ch of row) {
      if (ch !== '.' && !(ch in pal)) problems.push(`${tag} satır ${i}: palette yok '${ch}'`);
    }
  });
}

/** Geliştirme denetimi: her haritanın satırları eşit uzunlukta mı, her karakter palette var mı. */
export function validateHeroArt(): string[] {
  const problems: string[] = [];
  for (const cls in HERO_ART) {
    const art = HERO_ART[cls as PlayerClass];
    for (const view of VIEWS) {
      const head = art.head[view];
      checkRows(problems, `${cls}.head.${view}`, head.rows, art.pal);
      if (head.blink) checkRows(problems, `${cls}.head.${view}.blink`, head.blink.rows, art.pal, head.rows[0].length);
      const body = art.body[view];
      checkRows(problems, `${cls}.body.${view}.torso`, body.torso.rows, art.pal);
      body.behind?.forEach((p, i) => checkRows(problems, `${cls}.body.${view}.behind${i}`, p.rows, art.pal));
      body.over?.forEach((p, i) => checkRows(problems, `${cls}.body.${view}.over${i}`, p.rows, art.pal));
      if (body.shield) checkRows(problems, `${cls}.body.${view}.shield`, body.shield.rows, art.pal);
    }
  }
  return problems;
}
