// ==========================================
// Dungeon Mates — Zephara Anlatısı
//
// Hikâye dokuz ayrı dosyaya dağılmıştı: prolog kendi metnini, kat geçişi kendi
// metnini, dükkân kendi diyaloğunu taşıyordu ve hiçbiri diğerini bilmiyordu.
// İki isim çoktan ayrılmıştı bile — anlatı boyunca kral "Karanmir"ken can
// çubuğunda "Kral Mor'Khan" yazıyordu. Tek kaynak burası.
//
// Anlatının şekli
//
// Oyuncuya söylenen şey: aşağıda lanetli bir kral var, onu öldür.
// Aşağıda bulduğu şey: kral başarısız olmadı. Başardı.
//
// Kanca: altı yüz yıl sonra Ateş yeniden çağırıyor ve sürgüler açık. Biri
// onları senin için çekmiş (Kayıp Sayfalar'ın gizemi; cevabı epilogda: tüccar
// Arin, sürgüleri altı yüz yıl önce çeken kapı bekçisi).
// Bedel: taşıyıcısı tükenen ateş ya söner ya da yukarı taşar.
// Her boss krala ve Ateş'e bağlı bir insan: zinciri döken usta (Dorvan), kapıları
// mühürleyen kraliçe (Selvira), kaçanları taşa çeviren bahçıvan (Miran),
// ateşi babasından almaya kalkan oğul (Kael). Kralın reddettiği tek şey
// yükü paylaşmaktı; takımın yaptığı da tam olarak bu (epilog).
//
// Ateş-i Kadim sönüyordu; Karanmir onu kendine bağladı ve hâlâ yanıyor olmasının
// bedeli şehir oldu. Yani zindanın dibindeki şey bir canavar değil, altı yüz
// yıldır sönmeyi reddeden bir adam. Onu öldürmek Ateş'i söndürür — biri yerine
// geçmezse. Oyuncunun indiği şey bir infaz değil, bir devir teslim.
//
// Her katın kendi açığa çıkışı var (`reveal`), böylece inmek yalnızca zorlaşmak
// değil, öğrenmek de oluyor.
// ==========================================

import { themeFloorOf, loopOf } from './modes';
import type { PlayerClass } from './classes';

export type ActId = 1 | 2 | 3;

export type Act = {
  id: ActId;
  roman: string;
  name: string;
  /** Perdenin sorusu — oyuncunun o üç-dört katta peşinde olduğu şey. */
  question: string;
  /** Perdeye girerken perde kartında görünen tek satır (perdenin dönemeci). */
  opening: string;
  floors: number[];
};

export const ACTS: readonly Act[] = [
  {
    id: 1, roman: 'Perde I', name: 'Yüzey',
    question: 'Bu şehre ne oldu?',
    opening: 'Kapılar içeriden sürgülenmiş. Kimse girmesin diye değil, kimse çıkmasın diye.',
    floors: [1, 2, 3, 4],
  },
  {
    id: 2, roman: 'Perde II', name: 'Derinlikler',
    question: 'Neden hâlâ kimse çıkmadı?',
    opening: 'Selvira\'nın yedi kapısı. Ağlar canavarları değil, aşağıdaki ateşi tutuyor.',
    floors: [5, 6, 7],
  },
  {
    id: 3, roman: 'Perde III', name: 'Ateşin Kalbi',
    question: 'Kral canavar mı, yoksa kilit mi?',
    opening: 'Lav yukarıdan, taht salonundan akıyor. Ateş hâlâ yanıyor ve taşıyanı da yakıyor.',
    floors: [8, 9, 10],
  },
];

export type FloorLore = {
  name: string;
  /** Kata girerken görünen kısa tarif. */
  lore: string;
  /**
   * Kat temizlenince açığa çıkan şey. Sırayla okunduğunda kralın laneti değil,
   * seçimi anlatan bir zincir kuruyor.
   */
  reveal: string;
  icon: string;
};

export const FLOOR_LORE: Readonly<Record<number, FloorLore>> = {
  1: {
    name: 'Yıkık Kapılar',
    lore: 'Zephara\'nın kapıları içeriden sürgülenmiş. Kimse girmesin diye değil, kimse çıkmasın diye.',
    reveal: 'Sürgüler içeriden çekilmiş. Bunu yapan biri, kendini de içeride bıraktığını biliyordu.',
    icon: '🚪',
  },
  2: {
    name: 'Sessiz Sokaklar',
    lore: 'Evler boş, sofralar kurulu. İskeletler hâlâ nöbet yerlerinde duruyor.',
    reveal: 'Nöbetçiler kaçmamış. Altı yüz yıldır aynı köşeleri tutuyorlar, çünkü kimse onlara "bitti" demedi.',
    icon: '🏚️',
  },
  3: {
    name: 'Demircinin Ocağı',
    lore: 'Dökümhaneler soğumuş. Çekiç sesleri kesileli çok olmuş, ama ocak hâlâ sıcak.',
    reveal: 'Son döküm bir silah değildi. Bir zincirdi ve kralın kendi bileğine göre ölçülmüştü. Dorvan onu kimse kırmasın diye hâlâ bekliyor.',
    icon: '🔨',
  },
  4: {
    name: 'Terk Edilmiş Pazar',
    lore: 'Tezgâhlar devrilmiş, altınlar yerde. Kimse eğilip almamış.',
    reveal: 'Altına kimsenin dokunmaması tesadüf değil. Burada para değerini yitirmeden önce insanlar kendini yitirdi.',
    icon: '⚖️',
  },
  5: {
    name: 'Dokuyucunun Evi',
    lore: 'Selvira\'nın karantina hattı. Ağlar duvar değil, mühür. Bir fısıltı: "Geçmeyin."',
    reveal: 'Selvira düşman değildi. Aşağıyı yukarıdan ayırmakla görevliydi ve görevini hâlâ bırakmadı. Onu ikna etmenin yolu yoktu; geçmek için yenmek gerekiyordu.',
    icon: '🕸️',
  },
  6: {
    name: 'Yıkık Kütüphane',
    lore: 'Zephara\'nın bütün bilgisi buradaydı. Şimdi sayfaları yalnızca hayaletler ve raflara kök salmış bir kâtip çeviriyor.',
    reveal: 'Bağlama ayini yarım kalmamış. Sonuna kadar okunmuş. Son satırın kenarına biri titrek bir elle not düşmüş: "Bedeli ben ödeyeceğim."',
    icon: '📚',
  },
  7: {
    name: 'Taş Bahçeler',
    lore: 'Bir zamanlar burada çiçek açardı. Şimdi her şey taş; heykeller kaçarken donup kalmış.',
    reveal: 'Heykeller aşağı bakmıyor. Hepsi yukarı, kapıya doğru koşuyordu. Taş kesilmeleri lanet değil, merhametti: yayılmadan durduruldular.',
    icon: '🗿',
  },
  8: {
    name: 'Lav Nehirleri',
    lore: 'Sıcaklık dayanılmaz. Magmanın arasından tek bir yol geçiyor; ucunda boş bir zırh nöbet tutuyor.',
    reveal: 'Prens ateşi babasından almaya kalkmış; ateş onu içinden yakmış. Kral o günden sonra yükü kimseye uzatmadı.',
    icon: '🌋',
  },
  9: {
    name: 'Ruhlar Tapınağı',
    lore: 'Dualar lanete dönmüş. Rahiplerin ruhları huzur arıyor ve bulamıyor.',
    reveal: 'Rahipler krala dua etmiyordu. Yükü onunla bölüşmeye gönüllü olmuşlardı ve reddedildiler. Karanmir ateşi kimseyle paylaşmadı.',
    icon: '⛩️',
  },
  10: {
    name: 'Taht Salonu',
    lore: 'Karanmir burada bekliyor. Altı yüz yıldır, her saniyeyi hatırlayarak.',
    reveal: 'Ateş sende. Karanmir\'in bıraktığı yerden yanıyor. Şimdi soru şu: onu tek başına mı taşıyacaksın, yoksa bölüşecek misin?',
    icon: '👑',
  },
};

export type BossLore = {
  /** Can çubuğunda ve anlatıda kullanılan tek isim. */
  name: string;
  title: string;
  floor: number;
  /** Dövüş başlarken. */
  intro: string[];
  /** Yenildiğinde. */
  fall: string;
  /** Bestiary ve Bekçi duyurusu için tek satır. */
  note?: string;
};

export const BOSS_LORE: Readonly<Record<string, BossLore>> = {
  boss_forge_guardian: {
    name: 'Dorvan', title: 'Zinciri Döken Usta', floor: 3,
    intro: [
      'Soğumuş ocak bir kez daha kızarıyor. Örsün başında dev bir gölge doğruluyor.',
      '"Kralımın zincirini ben döktüm. Kırmaya gelen, önce beni kırar."',
    ],
    fall: 'Çekiç yere düşüyor. "Zincir... hâlâ sağlam mı?" Altı yüz yıl sonra ocakta ilk sessizlik.',
    note: 'Ateş-i Kadim\'i krala bağlayan zinciri döken usta. Kimse bir anahtar dökmesin diye ocağın başından ayrılmadı.',
  },
  boss_spider_queen: {
    name: 'Selvira', title: 'Kraliçe, Yedi Kapının Dokuyucusu', floor: 5,
    intro: [
      'Ağlar geriliyor. Karanlıkta sekiz göz birden açılıyor.',
      '"Geri dönün. Bu ağlar sizi tutmak için değil, aşağıdakini tutmak için."',
    ],
    fall: '"Kapıyı arkanızdan kapatın. Ve ona söyleyin: ben bekledim." Ağlar gevşiyor, karantina bozuluyor.',
    note: 'Karanmir\'in eşi, şehrin baş mimarı. Ateş yayılınca yedi kapıyı içeriden mühürledi ve kimse kalmadığı hâlde hâlâ açmıyor.',
  },
  boss_stone_warden: {
    name: 'Miran', title: 'Taş Bahçenin Muhafızı', floor: 7,
    intro: [
      'Heykellerden biri başını çeviriyor. Bahçe nefes alıyor.',
      '"Kaçanları taşa ben çevirdim, ateş onlarla yukarı çıkmasın diye. Sen de kaçacak mısın?"',
    ],
    fall: 'Taş kabuk dökülüyor. Altından çıkan yüz bir canavarın değil, yorgun bir bahçıvanın.',
    note: 'Saray bahçelerinin bekçisi. Ateşi taşıyarak kaçanları merhametle taşa çevirdi; o günden beri bahçeden ayrılmadı.',
  },
  boss_flame_knight: {
    name: 'Kael', title: 'Kralın Oğlu, Boş Zırh', floor: 8,
    intro: [
      'Lav yarılıyor. İçinden kızıl bir zırh yükseliyor; miğferin ardında yüz yok.',
      '"Ateşi babamdan ben alacaktım. Aldım da. Bak, benden geriye ne kaldı."',
    ],
    fall: 'Zırh soğuyor ve parçalarına ayrılıyor. İçi yıllardır boş. Miğferden son bir fısıltı: "Babama iyi bak."',
    note: 'Karanmir\'in oğlu. Babasını kurtarmak için ateşi kendine çekmeye kalktı; ateş onu içinden yaktı, geriye zırhı kaldı.',
  },
  boss_demon: {
    name: 'Karanmir', title: 'Zephara\'nın Son Kralı', floor: 10,
    intro: [
      'Taht salonu ısınıyor. Işık tahttan değil, üzerinde oturandan geliyor.',
      '"Sürgüleri açan sen misin? İyi. Biri gelmeliydi."',
      '"Ateş sönüyordu. Onu kendime bağladım. Şehir bedeli oldu ve ben bunu her gün hatırladım."',
      '"Şimdi göster bana: onu benden daha iyi taşıyabilir misin?"',
    ],
    fall: 'Karanmir dizlerinin üstüne çöküyor. Ateş göğsünden sıyrılıp size doğru akıyor.\n"Ağırdır. Tek başına taşıma."',
    note: 'Ateş-i Kadim\'i sönmesin diye kendi canına bağlayan kral. Altı yüz yıldır yanıyor ve yükü kimseyle bölüşmedi.',
  },
};

/**
 * Bekçiler: boss'suz katlarda yolu tutan dört ara boss. Hikâye boss'ları gibi
 * onlar da kötü değil, görevde: her biri şehrin bir parçasını altı yüz yıldır
 * bırakmıyor. Aynı tablo (`bossLore`) Sonsuz Derinlik ve Boss Koşusu'nda kat
 * boss'u olarak çıktıklarında da kullanılır.
 */
export const MINI_BOSS_LORE: Readonly<Record<string, BossLore>> = {
  boss_goblin_king: {
    name: 'Gorbak Reis', title: 'Sessiz Sokakların Haraççısı', floor: 2,
    intro: [
      'Boş sokakta bir ıslık. Sonra onlarca ayak sesi.',
      '"Zephara\'da geçiş bedava değil. Altı yüz yıldır değil."',
    ],
    fall: 'Taç yuvarlanıyor. İçine kazınmış bir mühür: şehrin eski vergi memurluğu.',
    note: 'Şehir düştüğünde vergi memuruydu. Hâlâ topluyor, artık kimden topladığını bilmeden.',
  },
  boss_hag: {
    name: 'Morvena', title: 'Pazarın Son Falcısı', floor: 4,
    intro: [
      'Devrik tezgâhların arasında tek bir kazan hâlâ kaynıyor.',
      '"Ateşin söneceğini krala ben söyledim. Sana da söyleyeyim mi, aşağıda ne göreceğini?"',
    ],
    fall: '"Bu sefer... yanılmış olayım." Kazan soğuyor.',
    note: 'Ateş-i Kadim\'in söneceğini ilk o gördü ve krala söyledi. Kral ona inandı; felaket de oradan başladı.',
  },
  boss_spriggan: {
    name: 'Veylin', title: 'Sayfaları Saran Kök', floor: 6,
    intro: [
      'Raflar kıpırdıyor. Kitapların arasından yeşil bir alev sızıyor.',
      '"Kral bir kitap ödünç aldı ve geri getirmedi. O gelene kadar kimse bir sayfa daha almayacak."',
    ],
    fall: 'Kökler gevşiyor. Altlarından el değmemiş tek bir defter çıkıyor; kenarında aynı not: "Ödünç süresi: sonsuz."',
    note: 'Kütüphanenin kâtibiydi; ateşin sızıntısında iç bahçenin fidanıyla birleşti. Kralın götürdüğü kitabı hâlâ bekliyor.',
  },
  boss_cinder_dragon: {
    name: 'Vorag', title: 'Kül Ejderi', floor: 9,
    intro: [
      'Tapınağın kubbesi çatlıyor. Küllerin içinde bir çift göz yanıyor.',
      '"Rahipler ateşi paylaşmak için yalvardı. Kral duymadı. Ben duydum."',
    ],
    fall: 'Vorag\'ın nefesi sönüyor. Külleri altı yüz yıllık duaların üstüne yağıyor.',
    note: 'Ateşi kralla bölüşmek isteyen yedi rahibin reddedilen duasından doğdu. Tapınağı yakan o değil, onu ayakta tutan o.',
  },
};

/** Herhangi bir boss'un anlatısı: hikâye boss'u ya da Bekçi. */
export function bossLore(type: string): BossLore | undefined {
  return BOSS_LORE[type] ?? MINI_BOSS_LORE[type];
}

/** Açılış anlatısının kısa hâli (önsözü görmüş oyuncuya hatırlatma). Her satır kendi sahnesi. */
export const PROLOGUE: readonly string[] = [
  'Ateş-i Kadim altı yüz yıl Zephara\'yı ısıttı.',
  'Sonra sönmeye başladı.',
  'Kral Karanmir sönmesine izin vermedi. Ateşi kendi canına bağladı.',
  'Ateş yanmaya devam etti. Bedelini şehir ödedi.',
  'Kapılar içeriden sürgülendi. Altı yüz yıl kimse inmedi.',
  'Şimdi Ateş yeniden çağırıyor. Ve sürgüler açık.',
];

// ── Ara sahneler (önsöz ve sonsöz filmleri) ────────────────────────────────
// Kısa film: her plan bir arka plan, bir renk tonu, sahnedeki karakterler ve
// sırayla konuşulan satırlar. Görüntü ve ses istemcide (CinematicPlayer);
// kim ne diyor burada.

/** Filmde görünen ve konuşan karakterler (kahramanlar sınıf adıyla). */
export type CinemaActorId = 'karanmir' | 'morvena' | 'selvira' | 'priest' | 'arin' | 'gatekeeper' | PlayerClass;
/** Satırı kim söylüyor: bir karakter, anlatıcı ya da oyuncunun kahramanı (`lead`). */
export type CinemaSpeaker = CinemaActorId | 'narrator' | 'lead';
/** Sahne yerleşimi: bir karakter, oyuncunun kahramanı ya da seferin bütün kahramanları (`party`). */
export type CinemaCastSlot = CinemaActorId | 'lead' | 'party';
export type CinemaBackdrop = 'cave' | 'hall' | 'ritual' | 'night' | 'stair';
export type CinemaGrade = 'ember' | 'warm' | 'blood' | 'teal' | 'night' | 'dawn';
export type CinemaAmbience = 'embers' | 'dust' | 'orb' | 'fire' | 'ash' | 'stars';

export type CinemaLine = {
  who: CinemaSpeaker;
  text: string;
  /** Satırla gelen vuruş: beyaz parlama ya da sarsıntı. */
  beat?: 'flash' | 'shake';
};

export type CinemaShot = {
  id: string;
  /** Yer/zaman etiketi (sol üst). */
  label: string;
  backdrop: CinemaBackdrop;
  grade: CinemaGrade;
  ambience: CinemaAmbience;
  /** Soldan sağa sahnedekiler. */
  cast: readonly CinemaCastSlot[];
  /** İlk satırına kadar sahneye çıkmayanlar (gizem: Kapı Bekçisi). */
  late?: readonly CinemaActorId[];
  /** Geçmişten bir yankı olarak görünenler (bugün başka bir biçimdeler: Selvira artık örümcek kraliçe). */
  echoes?: readonly CinemaActorId[];
  lines: readonly CinemaLine[];
};

export type CinemaFilm = {
  title: string;
  subtitle: string;
  shots: readonly CinemaShot[];
};

/** Ad levhası: ad ve altındaki unvan. Kahramanların unvanı soy adıdır (CLASS_LORE). */
export const CINEMA_ACTORS: Readonly<Record<Exclude<CinemaActorId, PlayerClass>, { name: string; title: string }>> = {
  karanmir: { name: 'Karanmir', title: 'Zephara Kralı' },
  morvena: { name: 'Morvena', title: 'Pazarın Falcısı' },
  selvira: { name: 'Selvira', title: 'Kraliçe, Yedi Kapının Dokuyucusu' },
  priest: { name: 'Başrahip', title: 'Ruhlar Tapınağı' },
  arin: { name: 'Arin', title: 'Merdivenin Tüccarı' },
  gatekeeper: { name: 'Kapı Bekçisi', title: 'Yedinci Kapı' },
};

/** Önsöz filminin açılış başlık kartı (film başında, ilk planın üstünde). */
export const PROLOGUE_TITLE = {
  title: 'Zephara',
  subtitle: 'Ateş-i Kadim\'in Son Nefesi',
} as const;

export const PROLOGUE_FILM: CinemaFilm = {
  ...PROLOGUE_TITLE,
  shots: [
    {
      id: 'origin', label: 'Altı Yüz Yıl Önce', backdrop: 'cave', grade: 'ember', ambience: 'orb', cast: [],
      lines: [
        { who: 'narrator', text: 'Altı yüz yıl önce yerin altında bir şehir vardı: Zephara.' },
        { who: 'narrator', text: 'Güneşi gökte değil, ayaklarının altındaydı: Ateş-i Kadim. Ve sönüyordu.' },
      ],
    },
    {
      id: 'omen', label: 'Taht Salonu · Zephara', backdrop: 'hall', grade: 'warm', ambience: 'dust', cast: ['morvena', 'karanmir'],
      lines: [
        { who: 'morvena', text: 'Kralım, kartları üç kez açtım. Üçünde de aynı şey çıktı: Ateş sönüyor.' },
        { who: 'karanmir', text: 'Ne kadar zamanımız var, Morvena?' },
        { who: 'morvena', text: 'İki yüz yıl. Sonra bu şehirde ne ışık kalacak ne sıcak.' },
      ],
    },
    {
      id: 'council', label: 'Konsey Gecesi', backdrop: 'hall', grade: 'warm', ambience: 'dust', cast: ['selvira', 'karanmir', 'priest'],
      lines: [
        { who: 'selvira', text: 'Kapıları kapatalım. Yedisini de ben çizdim; hiçbir şey geçemez.' },
        { who: 'priest', text: 'Yükü bölüşelim, kralım. Biz yedi rahip, ateşi birlikte taşırız.' },
        { who: 'karanmir', text: 'Hayır. Bölünen ateş, bölünen şehir demektir. Bedeli ben ödeyeceğim.' },
        { who: 'selvira', text: 'Karanmir... Ateş yalnız yakmayı bilir.' },
        { who: 'karanmir', text: 'O hâlde beni yaksın.' },
      ],
    },
    {
      id: 'ritual', label: 'Ateş-i Kadim\'in Çekirdeği', backdrop: 'ritual', grade: 'ember', ambience: 'orb', cast: ['karanmir'],
      lines: [
        { who: 'karanmir', text: 'Zincir bileğime oturdu. Ateş beni tanıyor.' },
        { who: 'karanmir', text: 'Yanıyor... Yeniden yanıyor!', beat: 'flash' },
      ],
    },
    {
      id: 'catastrophe', label: 'Bağlanma Gecesi', backdrop: 'ritual', grade: 'blood', ambience: 'fire', cast: ['karanmir', 'gatekeeper'], late: ['gatekeeper'],
      lines: [
        { who: 'narrator', text: 'Ama ateş taşıyanla yetinmedi. Duvarlardan, kanallardan, sofralardan halka yayıldı.', beat: 'shake' },
        { who: 'karanmir', text: 'Kapatın kapıları! Kimse çıkmasın!' },
        { who: 'gatekeeper', text: 'Emredersiniz, kralım. Sürgüler içeriden çekildi.' },
      ],
    },
    {
      id: 'seal', label: 'Sabah', backdrop: 'cave', grade: 'teal', ambience: 'ash', cast: ['selvira'],
      lines: [
        { who: 'narrator', text: 'Zephara uyandığında halkı artık insan değildi.' },
        { who: 'selvira', text: 'Yedi kapı, yedi mühür. Ağlar canavarları değil, ateşi tutacak.' },
        { who: 'selvira', text: 'Ona söyleyin... Ben burada bekleyeceğim.' },
        { who: 'narrator', text: 'Kral tahtında kaldı: ne diri ne ölü, yanmaya devam ederek.' },
      ],
    },
    {
      id: 'present', label: 'Bugün · Yedinci Kapının Önü', backdrop: 'night', grade: 'night', ambience: 'stars',
      cast: ['warrior', 'archer', 'mage', 'healer', 'rogue', 'alchemist'],
      lines: [
        { who: 'narrator', text: 'Altı yüz yıl kimse inmedi.' },
        { who: 'archer', text: 'Siz de gördünüz mü? Aynı rüya. Yerin altında bir nabız.' },
        { who: 'warrior', text: 'Kapıları mühürleyenlerin torunlarıyız. Hepimiz aynı sesi duyduk.' },
        { who: 'healer', text: 'Ateş tükeniyor. Taşıyıcısı düşerse ya sönecek ya yukarı taşacak.' },
        { who: 'rogue', text: 'Sürgüler açık. Biri onları bizim için çekmiş.' },
        { who: 'mage', text: 'Kim olduğunu aşağıda öğreniriz.' },
        { who: 'alchemist', text: 'O hâlde inelim.' },
      ],
    },
  ],
};

/** Hikâye zaferinden sonra, sonuç ekranından önce: takım ateşi bölüşür. */
export const EPILOGUE_FILM: CinemaFilm = {
  title: 'Yük Bölündüğünde',
  subtitle: 'Zephara · Sonsöz',
  shots: [
    {
      id: 'throne', label: 'Ateşin Kalbi · Taht', backdrop: 'ritual', grade: 'ember', ambience: 'embers', cast: ['party', 'karanmir'],
      lines: [
        { who: 'karanmir', text: 'Demek... sonunda taşıyabilecek biri geldi.' },
        { who: 'karanmir', text: 'Altı yüz yıl tek başıma taşıdım. Ağırdır. Siz bölüşün.' },
        { who: 'narrator', text: 'Ateş kralın göğsünden sıyrıldı ve aranızda bölündü: her birinize bir kor.', beat: 'flash' },
        { who: 'lead', text: 'Yakmıyor... Isıtıyor.' },
      ],
    },
    {
      id: 'stairs', label: 'Merdivenin Başı', backdrop: 'stair', grade: 'warm', ambience: 'dust', cast: ['lead', 'arin'],
      lines: [
        { who: 'arin', text: 'Sürgüleri altı yüz yıl önce ben çektim. Geçen hafta da ben açtım.' },
        { who: 'lead', text: 'Kapı bekçisi... Sendin.' },
        { who: 'arin', text: 'Ateş-demirine dokunan yaşlanmıyor. Beklemek zor değildi; umut etmek zordu.' },
        { who: 'arin', text: 'Ama anahtar ben değildim. Sizdiniz.' },
      ],
    },
    {
      id: 'dawn', label: 'Altı Yüz Yıl Sonra', backdrop: 'night', grade: 'dawn', ambience: 'stars', cast: ['party'],
      lines: [
        { who: 'narrator', text: 'Kralın altı yüz yıl reddettiğini siz yaptınız. Yük bölününce ateş yakmıyor, ısıtıyor.' },
        { who: 'narrator', text: 'Zephara\'nın tavanında, altı yüz yıl sonra ilk kez bir yıldız yanıyor.' },
      ],
    },
  ],
};

/** Tek kişilik zafer: ateş tek taşıyıcıya geçer. */
export const EPILOGUE_FILM_SOLO: CinemaFilm = {
  title: 'Tek Başına Taşıma',
  subtitle: 'Zephara · Sonsöz',
  shots: [
    {
      id: 'throne', label: 'Ateşin Kalbi · Taht', backdrop: 'ritual', grade: 'ember', ambience: 'embers', cast: ['lead', 'karanmir'],
      lines: [
        { who: 'karanmir', text: 'Demek... taşıyabilecek biri geldi. Hem de tek başına.' },
        { who: 'karanmir', text: 'Ağırdır. Tek başına taşıma. Benim yaptığımı yapma.' },
        { who: 'narrator', text: 'Ateş kralın göğsünden sıyrılıp sana geçti: sıcak, ağır ve sabırsız.', beat: 'flash' },
        { who: 'lead', text: 'Ağır... Ama taşıyabilirim.' },
      ],
    },
    {
      id: 'stairs', label: 'Merdivenin Başı', backdrop: 'stair', grade: 'warm', ambience: 'dust', cast: ['lead', 'arin'],
      lines: [
        { who: 'arin', text: 'Sürgüleri altı yüz yıl önce ben çektim. Geçen hafta da ben açtım.' },
        { who: 'lead', text: 'Kapı bekçisi... Sendin.' },
        { who: 'arin', text: 'Ateş-demirine dokunan yaşlanmıyor. Beklemek zor değildi; umut etmek zordu.' },
        { who: 'arin', text: 'Ama anahtar ben değildim. Sendin.' },
      ],
    },
    {
      id: 'dawn', label: 'Altı Yüz Yıl Sonra', backdrop: 'night', grade: 'dawn', ambience: 'stars', cast: ['lead'],
      lines: [
        { who: 'narrator', text: 'Yukarı çıkan merdiven altı yüz yıldır ilk kez boş.' },
        { who: 'narrator', text: 'Yanına kimi alacağın sana kalmış.' },
      ],
    },
  ],
};

/**
 * Perde geçişi filmleri (tek kişilik hikâye, perde kartının yerine, cihazda
 * perde başına bir kez): Perde II'de Selvira'nın hattı, Perde III'te sarayın
 * eşiği. Arin yolu gösterir; kim olduğunu henüz söylemez.
 */
export const ACT_FILMS: Readonly<Partial<Record<ActId, CinemaFilm>>> = {
  2: {
    title: 'Selvira\'nın Kapıları',
    subtitle: 'Perde II · Derinlikler',
    shots: [
      {
        id: 'line', label: 'Karantina Hattı', backdrop: 'cave', grade: 'teal', ambience: 'ash', cast: ['lead', 'arin'],
        lines: [
          { who: 'arin', text: 'Burası Selvira\'nın hattı. Yedi kapının ilki.' },
          { who: 'lead', text: 'Kapılar açık. Neden kimse çıkmamış?' },
          { who: 'arin', text: 'Kapılar açık, mühürler değil. Kraliçe hâlâ nöbette.' },
          { who: 'arin', text: 'Bir kez daha düşün. Geçen olursa ateş de onun peşinden yukarı bakar.' },
          { who: 'lead', text: 'Ateş zaten yukarı bakıyor. Rüyalarımıza kadar.' },
        ],
      },
      {
        id: 'veil', label: 'Yedinci Ağın Ardı', backdrop: 'cave', grade: 'teal', ambience: 'dust', cast: ['selvira'], echoes: ['selvira'],
        lines: [
          { who: 'narrator', text: 'Ağların arasından bir ses geliyor. Altı yüz yıl önceki hâliyle, bir yankı gibi.' },
          { who: 'selvira', text: 'Geri dönün. Ağlar canavarları değil, ateşi tutuyor.' },
          { who: 'selvira', text: 'Altı yüz yıldır kimseyi geçirmedim. Sizi de geçirmeyeceğim.', beat: 'shake' },
        ],
      },
    ],
  },
  3: {
    title: 'Kralın Sarayı',
    subtitle: 'Perde III · Ateşin Kalbi',
    shots: [
      {
        id: 'threshold', label: 'Sarayın Eşiği', backdrop: 'ritual', grade: 'ember', ambience: 'embers', cast: ['lead', 'arin'],
        lines: [
          { who: 'arin', text: 'Buradan sonrası kralın sarayı. Duvarlar bile sıcak.' },
          { who: 'lead', text: 'Sen hiç buraya kadar indin mi?' },
          { who: 'arin', text: 'Bir kez. Altı yüz yıl önce, bir emir almak için.' },
          { who: 'lead', text: 'Ne emri?' },
          { who: 'arin', text: 'Bunu kral sana söylesin. Hâlâ söyleyebiliyorsa.' },
        ],
      },
      {
        id: 'voice', label: 'Taht Salonundan Bir Ses', backdrop: 'ritual', grade: 'blood', ambience: 'fire', cast: ['karanmir'],
        lines: [
          { who: 'karanmir', text: 'Ayak sesi... Altı yüz yıldır ilk kez.' },
          { who: 'karanmir', text: 'Gelin öyleyse. Ateş sizi de tanıyacak mı, görelim.', beat: 'flash' },
        ],
      },
    ],
  },
};

/**
 * Final boss'la karşılaşma (tek kişilik hikâye, boss girişinin yerine, cihazda
 * bir kez): Arin'in "kral sana söylesin" dediği emir burada söylenir.
 */
export const FINAL_BOSS_FILM: CinemaFilm = {
  title: 'Son Kral',
  subtitle: 'Ateşin Kalbi · Taht Salonu',
  shots: [
    {
      id: 'arrival', label: 'Taht Salonu', backdrop: 'ritual', grade: 'ember', ambience: 'embers', cast: ['lead', 'karanmir'],
      lines: [
        { who: 'narrator', text: 'Taht salonu ısınıyor. Işık tahttan değil, üzerinde oturandan geliyor.' },
        { who: 'karanmir', text: 'Sürgüleri açan sen misin? İyi. Biri gelmeliydi.' },
        { who: 'lead', text: 'Arin, emri senden duymamı istedi. Ne emrettin?' },
        { who: 'karanmir', text: 'Kapatın kapıları, kimse çıkmasın. Halkımı kendi şehrine kilitledim.' },
        { who: 'karanmir', text: 'Ateş sönüyordu. Onu kendime bağladım. Şehir bedeli oldu ve ben bunu her gün hatırladım.' },
      ],
    },
    {
      id: 'challenge', label: 'Ateşin Kalbi', backdrop: 'ritual', grade: 'blood', ambience: 'fire', cast: ['lead', 'karanmir'],
      lines: [
        { who: 'lead', text: 'Rahipler yükü bölüşmeyi teklif etmişti. Neden reddettin?' },
        { who: 'karanmir', text: 'Bölünen ateş, bölünen şehir demektir. Öyle sandım.' },
        { who: 'karanmir', text: 'Şimdi göster bana: onu benden daha iyi taşıyabilir misin?', beat: 'flash' },
      ],
    },
  ],
};

/** Final boss'un türü (oyunda Karanmir'in jetonu). */
export const FINAL_BOSS_TYPE = 'boss_demon';

export function epilogueFilmFor(solo: boolean): CinemaFilm {
  return solo ? EPILOGUE_FILM_SOLO : EPILOGUE_FILM;
}

/**
 * Oyuncunun neden indiği.
 *
 * Bir bahane değil, bir bağ: kahramanlar mührü atanların soyundan geliyor ve
 * Ateş yalnızca onlara sesleniyor. Aşağıya inmelerinin sebebi cesaret değil,
 * duyabiliyor olmaları.
 */
export const CALLING: readonly string[] = [
  'Sen kapıları mühürleyenlerin soyundansın.',
  'Ateş, üzerinde işareti olanlara seslenir. Altı yüz yıldır sessizdi.',
  'Geçen hafta yeniden başladı. Ve biri sürgüleri açtı.',
];

/** Sınıfların Zephara'daki adı ve soyu: sınıf seçiminde adın altında. */
export const CLASS_LORE: Readonly<Record<PlayerClass, { epithet: string; line: string }>> = {
  warrior: { epithet: 'Kapı Eri', line: 'Soyu yedi kapının önünde nöbet tuttu. Kapı açılınca ilk o girer.' },
  mage: { epithet: 'Ayaz Bilgesi', line: 'Ateşin karşısına soğuğu koyan bilgelerin son öğrencisi.' },
  archer: { epithet: 'Karanlık Gözü', line: 'Zephara\'nın haritasını çıkaran izcilerin torunu; karanlıkta yolu o görür.' },
  healer: { epithet: 'Ak Ocak', line: 'Rahiplerin bölüşmek istediği ateşi yanında taşır: ısıtır, yakmaz.' },
  rogue: { epithet: 'Gölge Adım', line: 'Sürgülerin ardından geçmeyi bilen tek soyun son ferdi.' },
  alchemist: { epithet: 'Kazan Ustası', line: 'Morvena\'nın kazanını bilen, külden ilaç, korkudan barut yapan usta.' },
};

/**
 * Zafer sonrası kapanış. Gizemin cevabı (sürgüleri kim açtı) ve kralın
 * reddettiği şey (yükü paylaşmak) burada kapanır. Takım ve tek kişi iki ayrı
 * sondur: takım ateşi bölüşür, tek kişi taşıyıcı olur.
 */
export const EPILOGUE: readonly string[] = [
  'Karanmir düştü. Ateş sönmedi.',
  'Göğsünden sıyrıldı ve aranızda bölündü: her birinize bir kor.',
  'Kralın altı yüz yıl reddettiğini siz yaptınız. Yük bölününce ateş yakmıyor, ısıtıyor.',
  'Merdivenin başında tüccar Arin bekliyor. Elinde eski bir kapı defteri var.',
  '"Sürgüleri altı yüz yıl önce ben çektim," diyor. "Açmak da bana düştü. Ama anahtar ben değildim."',
  'Zephara\'nın tavanında, altı yüz yıl sonra ilk kez bir yıldız yanıyor.',
];

export const EPILOGUE_SOLO: readonly string[] = [
  'Karanmir düştü. Ateş sönmedi.',
  'Göğsünden sıyrılıp sana geçti: sıcak, ağır ve sabırsız.',
  '"Tek başına taşıma," demişti kral. Kendisinin hiç yapamadığı tek şey.',
  'Merdivenin başında tüccar Arin bekliyor. Elinde eski bir kapı defteri var.',
  '"Sürgüleri altı yüz yıl önce ben çektim," diyor. "Açmak da bana düştü. Ama anahtar ben değildim."',
  'Yukarı çıkan merdiven altı yüz yıldır ilk kez boş. Yanına kimi alacağın sana kalmış.',
];

/** Zafer kapanışı: takım ateşi bölüşür, tek kişi taşır. */
export function epilogueFor(solo: boolean): readonly string[] {
  return solo ? EPILOGUE_SOLO : EPILOGUE;
}

/** Yenilgi: sefer hangi perdede bittiyse onun cümlesi. */
export const DEFEAT_LINES: Readonly<Record<ActId, string>> = {
  1: 'Zephara\'nın yüzeyi seni geri itti. Sürgüler hâlâ açık, Ateş hâlâ çağırıyor.',
  2: 'Selvira\'nın kapıları bu sefer kapandı. Ama sen artık yolu biliyorsun.',
  3: 'Ateşin kalbine bu kadar yaklaşan olmamıştı. Karanmir bir gün daha dayanacak; senin için.',
};

export function defeatLine(floor: number): string {
  return DEFEAT_LINES[actForFloor(floor).id];
}

/** Tüccar Arin'in perde perde değişen tavrı (kim olduğu epilogda açılır). */
export const MERCHANT_LINES: Readonly<Record<ActId, string>> = {
  1: 'Yukarıdan gelen ilk müşterim. Kapılar mı? Onları iyi bilirim. Altının varsa Zephara\'nın kalıntılarından bir şeyler bulurum.',
  2: 'Selvira\'yı geçtiniz demek. Yedi kapının hepsini ezbere bilirim; birini ben kilitlemiştim. Aşağısı artık sizin yolunuz.',
  3: 'Bu kadar aşağı inen olmamıştı. Ellerime bakmayın: ateş-demiri yakmaz, yalnızca yaşlanmayı unutturur. Alabildiğinizi alın.',
};

export function merchantLine(rawFloor: number): string {
  const floor = themeFloorOf(rawFloor);
  if (rawFloor > 10) return MERCHANT_ENDLESS_LINE;
  if (floor <= 4) return MERCHANT_LINES[1];
  if (floor <= 7) return MERCHANT_LINES[2];
  return MERCHANT_LINES[3];
}

export function actForFloor(floor: number): Act {
  const f = themeFloorOf(floor);
  return ACTS.find((a) => a.floors.includes(f)) ?? ACTS[0];
}

/** Sonsuz Derinlik: tüccarın 10. kattan sonraki tek cümlesi. */
export const MERCHANT_ENDLESS_LINE =
  'Karanmir\'den sonrası haritada yok. Neden hâlâ burada olduğumu ben de bilmiyorum. Ama tezgâh açık.';

/** Her turun (10 kat) adı: 11-20 "Yankı", 21-30 "İkinci Yankı"… */
const LOOP_ORDINALS: readonly string[] = ['', 'İkinci ', 'Üçüncü ', 'Dördüncü ', 'Beşinci ', 'Altıncı ', 'Yedinci ', 'Sekizinci ', 'Dokuzuncu '];

/**
 * Herhangi bir kat için anlatı. İlk 10 kat `FLOOR_LORE`den gelir; Sonsuz
 * Derinlik'in sonraki katları için ad ve metin üretilir: zindan aynı yerleri
 * daha derinde, bozularak yeniden kurar ("Yıkık Kapılar · Yankı").
 */
export function floorLore(floor: number, mode?: string): FloorLore {
  const direct = FLOOR_LORE[floor];
  if (direct) return direct;
  if (mode === 'abyss' && ABYSS_FLOOR_LORE[floor]) return ABYSS_FLOOR_LORE[floor];
  const base = FLOOR_LORE[themeFloorOf(floor)] ?? FLOOR_LORE[1];
  const loop = loopOf(floor);
  const ordinal = LOOP_ORDINALS[loop - 1] ?? `${loop}. `;
  return {
    name: `${base.name} · ${ordinal}Yankı`,
    lore: `Derinlik ${floor}. Ateş burada aynı yeri yeniden kuruyor: ${base.name}, ama daha eski ve daha öfkeli.`,
    reveal: 'Aşağıda yeni bir şey yok. Yalnızca aynı şehrin, kendini unutmamak için tekrar ettiği katlar var.',
    icon: base.icon,
  };
}

// ---------- Kayıp Sayfalar ----------
//
// Katlara saklanmış kısa metinler: gizli kasalarda, lahitlerde, Gezgin Ruh'un
// elinde. Her perdenin beş sayfası var; sırayla okununca o perdenin sorusuna
// (`Act.question`) şehrin içinden, tanıkların ağzından bir cevap kuruyor.
// Sunucu yalnız kimliği taşır (`game:floor_note`), metin buradan okunur;
// Kodeks bulunanları cihazda saklar (src/lib/codex-store.ts).

export type LorePage = {
  id: string;
  act: ActId;
  title: string;
  /** Sayfayı kim yazdı / nerede bulundu — küçük künye. */
  source: string;
  text: string;
};

export const LORE_PAGES: readonly LorePage[] = [
  // Perde I — Yüzey: "Bu şehre ne oldu?"
  {
    id: 'y_surgu', act: 1, title: 'Kapı Defteri', source: 'Kapı bekçisinin nöbet defteri',
    text: 'Bugün kapıları kapatma emri geldi. İçeriden. "Kimse çıkmayacak" dediler, "ateş dinene kadar." Sordum: hangi ateş? Kimse cevap vermedi. Sürgüleri ben çektim; anahtarı yanımda tutacağım. — A.',
  },
  {
    id: 'y_sofra', act: 1, title: 'Yarım Kalan Mektup', source: 'Sessiz Sokaklar, kurulu bir sofranın altında',
    text: 'Annecim, ekmek fırında, sen gelene kadar kızarır. Bu akşam herkes evde kalsın diyorlar; saray bir dua edecekmiş. Işıklar titredi şimdi. Mutfakta bir sıcaklık var, fırından gelmiyor.',
  },
  {
    id: 'y_zincir', act: 1, title: 'Döküm Siparişi', source: 'Demircinin Ocağı, örsün yanındaki çivi',
    text: 'Saraydan sipariş: tek halka, kırılmaz. Ölçü: bir bilek. Malzeme: Ateş-i Kadim\'e değmiş demir. Altına kralın mührü basılmış. Usta sordu: "Kimin bileği?" Haberci gülümsedi.',
  },
  {
    id: 'y_terazi', act: 1, title: 'Tüccarın Hesabı', source: 'Terk Edilmiş Pazar, devrik bir tezgâh',
    text: 'Üç gündür kimse altın almıyor. Ekmek istiyorlar, su istiyorlar, gölge istiyorlar. Altın ellerini yakıyor diyorlar. Ben de artık dokunamıyorum. Terazinin iki kefesi de boş, ikisi de aşağı iniyor.',
  },
  {
    id: 'y_nobet', act: 1, title: 'Son Nöbet Emri', source: 'Bir iskeletin göğüs zırhına kazınmış',
    text: 'Nöbet devredilene kadar yerinizden ayrılmayın. İmza: Komutan. Altına başka bir el eklemiş: Devralacak kimse kalmadı. Kalıyoruz.',
  },
  // Perde II — Derinlikler: "Neden hâlâ kimse çıkmadı?"
  {
    id: 'd_ag', act: 2, title: 'Karantina Çizimi', source: 'Selvira\'nın mimar masası',
    text: 'Yedi kapı, yedi kilit. Biri açılırsa ötekiler kapanır. Karanmir\'e göstermedim; o ateşe bakıyor, ben aşağıdan yukarı sızan şeye. Haklı çıkmamayı dilerdim.',
  },
  {
    id: 'd_kutuphane', act: 2, title: 'Ödünç Kayıtları', source: 'Yıkık Kütüphane, kâtibin defteri',
    text: 'Kral aynı kitabı kırk gün üst üste aldı. Her sabah iade etti, her akşam yeniden istedi. Kırk birinci gün geri getirmedi. Kenarına not düştüm: "Ödünç süresi: sonsuz."',
  },
  {
    id: 'd_heykel', act: 2, title: 'Bahçıvanın Notu', source: 'Taş Bahçeler, bir heykelin avucunda',
    text: 'Taşlaşan çiçekleri sulamaya devam ediyorum. Belki bir gün geri dönerler. Muhafız beni de taşa çevirebilirdi; çevirmedi. "Sen kaçmıyorsun" dedi. Haklı. Nereye kaçayım?',
  },
  {
    id: 'd_magara', act: 2, title: 'Madencinin Kazıması', source: 'Kristal mağarasının duvarı',
    text: 'Kristaller şarkı söylüyor. Ateş yaklaştıkça sesleri tizleşiyor. Ustabaşı "kazmaya devam" diyor. Ben duydum: kristaller ağlamıyor, uyarıyor. Kapı bekçisi bize ekmek getirdi dün; elleri yanmıyordu. Ateş-demirine dokunan el yanmazmış.',
  },
  {
    id: 'd_muhur', act: 2, title: 'Yedinci Kapının Mührü', source: 'Derinliklerin son kapısı',
    text: 'Bu kapıyı kapatan elim, yukarıdakileri korumak içindi. Yukarıdakiler artık yok. Kapı hâlâ kapalı. Belki koruduğum şey hiçbir zaman onlar değildi. İmza: S.',
  },
  // Perde III — Ateşin Kalbi: "Kral canavar mı, yoksa kilit mi?"
  {
    id: 'a_ayin', act: 3, title: 'Ayinin Son Satırı', source: 'Lav Nehirleri, yanmayan bir parşömen',
    text: 'Taşıyıcı ateşi kendi canıyla besler. Ateş sönmez, taşıyıcı ölmez. Taşıyıcı ayrılırsa ateş söner. Bu üç cümleyi okuyan herkes ayini bırakır. Karanmir üçüncüyü okuyup devam etti.',
  },
  {
    id: 'a_rahip', act: 3, title: 'Reddedilen Dilekçe', source: 'Ruhlar Tapınağı, sunağın altında',
    text: 'Biz yedi rahip, yükün bir parçasını taşımayı diliyoruz. Cevap: Hayır. Bölünen ateş, bölünen şehir demektir. Siz dua edin; yakılacak olan benim. İmza: K.',
  },
  {
    id: 'a_kor', act: 3, title: 'Kor Ustasının Uyarısı', source: 'Kor bacalarının dibinde',
    text: 'Bacaları kapatmak ateşi boğmaz, yalnızca yönünü değiştirir. Her kapattığımız baca, taht salonuna giden sıcağı artırıyor. Kral bunu biliyor. "Kapatın" diyor yine de. Bütün sıcak bana gelsin diye.',
  },
  {
    id: 'a_tac', act: 3, title: 'Tacın İç Yüzü', source: 'Taht salonunun önünde, erimiş bir taç',
    text: 'Tacın içine kazınmış küçük harfler: "Kral şehrine hizmet eder, şehir krala değil." Altı yüz yıl önce taç giyme gününde okunmuş. Harfler erimemiş. Taç erimiş.',
  },
  {
    id: 'a_devir', act: 3, title: 'Devir Teslim', source: 'Bir kapı defterinden koparılmış son yaprak',
    text: 'Bu sayfayı bulan biri aşağıya iniyor demektir. İyi. Sürgüleri altı yüz yıl önce ben çektim; geçen hafta ben açtım. Ateşi almaya değil, bölüşmeye gel. Kral bir canavar değil, bir kilit. Anahtar artık sende.',
  },
];

export const LORE_PAGE_BY_ID: Readonly<Record<string, LorePage>> = Object.freeze(
  Object.fromEntries(LORE_PAGES.map((p) => [p.id, p])),
);

export function isLorePageId(id: unknown): id is string {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(LORE_PAGE_BY_ID, id);
}

/** Bir katın perdesinin sayfaları (Sonsuz Derinlik'te tema katına göre). */
export function lorePagesForFloor(floor: number): readonly LorePage[] {
  const act = actForFloor(floor).id;
  return LORE_PAGES.filter((p) => p.act === act);
}

/**
 * Dövüş içi sözler: faz geçişinde boss'un söylediği tek satır (faz numarasına
 * göre; shared/bosses.ts → BOSS_PHASE_LINES). Kısa, karaktere özgü ve faz
 * başına bir kez — sohbeti doldurmaz.
 */
export const BOSS_FIGHT_LINES: Readonly<Record<string, Readonly<Record<number, string>>>> = {
  boss_demon: {
    1: 'Ateş uyandı. Artık konuşan yalnız ben değilim.',
    2: 'Altı yüz yıl! Bir gece daha dayanırım!',
    3: 'Bırakırsam söner. Tutarsam yanarsınız!',
  },
  boss_spider_queen: {
    1: 'Yedi kapı, yedi kilit. Sen sekizincisin.',
    2: 'Karanmir, bak! Yine biri geldi!',
  },
  boss_forge_guardian: {
    1: 'Örs uyandı. Zinciri sen kıramazsın.',
    2: 'Kralım bileğini uzattı, ben vurdum. Sıra sende!',
  },
  boss_stone_warden: {
    1: 'Kaçanları taşa çevirdim. Merhametti bu.',
    2: 'Bahçem seni de tutar. Acımaz, söz.',
  },
  boss_flame_knight: {
    1: 'Babamı ben kurtaracaktım. Ateş beni seçmedi.',
    2: 'Zırhımın içi boş, yeminim dolu!',
  },
  boss_goblin_king: {
    1: 'Çocuklar! Vergi günü!',
  },
  boss_hag: {
    1: 'Falına baktım: kıpırdamayan ölür.',
    2: 'Kuklalarım, pazar açıldı!',
  },
  boss_spriggan: {
    1: 'Ödünç süresi doldu. Sayfalar benim.',
    2: 'Kralın kitabını hâlâ bekliyorum!',
  },
  boss_cinder_dragon: {
    1: 'Rahipler dua etti. Ben duydum.',
    2: 'Kanatlarımın altı dua dolu. Hepsi yanıyor!',
  },
};

/**
 * Çaresizlik: her boss'un canının son diliminde söylediği tek satır
 * (shared/bosses.ts → BOSS_PHASE_LINES son faza buradan bağlanır).
 */
export const BOSS_LAST_STAND_LINES: Readonly<Record<string, string>> = {
  boss_forge_guardian: 'Son döküm sizinle olacak. Ocak sönmeyecek!',
  boss_spider_queen: 'Kapılar açılırsa ateş yukarı taşar! Benimle kalın!',
  boss_stone_warden: 'Taş çatlıyor... altında hâlâ ben varım.',
  boss_flame_knight: 'Söndürün beni! Yeter ki babam dinlensin!',
  boss_demon: 'Al onu! Ağırlığını bil, ama tek başına taşıma!',
  boss_goblin_king: 'Son tahsilat! Kim kaparsa onun!',
  boss_hag: 'Kazan taşıyor! Bunu da ben görmüştüm!',
  boss_spriggan: 'Köklerim kalır. Kütüphane benimle ölmez!',
  boss_cinder_dragon: 'Gök yanıyor! Son dua benim!',
};

/**
 * Derin Zindan: Karanmir düştükten sonra açılan beş kat (16-20). Ateş-i
 * Kadim'in kökü: zindanın en eski yerleri, Ateş'in kendini hatırladığı biçimde.
 */
export const ABYSS_FLOOR_LORE: Readonly<Record<number, FloorLore>> = {
  16: { name: 'Kök Mağarası', lore: 'Karanmir\'in tahtının altında bir kapı vardı. Açıldı.', reveal: 'Duvarlar sıcak; taşın içinde bir nabız atıyor.', icon: '🕳️' },
  17: { name: 'Mühürlü Bahçe', lore: 'Miran\'ın bahçesinin aslı. Heykeller burada daha eski.', reveal: 'Mühürler kırılmış: biri ya da bir şey buradan çıkmış.', icon: '🗿' },
  18: { name: 'Kor Damarı', lore: 'Ateş-i Kadim\'in yeryüzüne çıkmadan önce aktığı yatak.', reveal: 'Kael\'in zırhı buradan dövülmüş.', icon: '🔥' },
  19: { name: 'Küllerin Sessizliği', lore: 'Burada ses yanıyor. Konuşulan her söz kor olup düşüyor.', reveal: 'Vorag\'ın küllerinin geldiği yer burası.', icon: '🌫️' },
  20: { name: 'Ateş-i Kadim\'in Kalbi', lore: 'Ateş\'in kendisi. Karanmir onu taşıdı, şimdi o seni tartıyor.', reveal: 'Söndürmek mi, taşımak mı? Önce dayanman lazım.', icon: '❤️‍🔥' },
};
