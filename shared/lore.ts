// ==========================================
// Dungeon Mates — Zephara Anlatısı
//
// Anlatının tek kaynağı burası: önsöz, kat geçişi, dükkân, boss girişi ve
// sonsöz aynı metni okur. Eskiden her ekran kendi metnini taşıyordu ve
// adlar birbirinden ayrılmıştı; o yüzden adı ya da olayı burada değiştir.
//
// Anlatının şekli
//
// Oyuncuya söylenen: aşağıda lanetli bir kral var, onu durdur.
// Aşağıda bulduğu: kral başarısız olmadı. Başardı.
//
// Kanca: altı yüz yıl sonra ateş yeniden çağırıyor ve sürgüler açık. Biri
// onları senin için çekmiş (Kayıp Sayfalar'ın gizemi; cevabı sonsözde: tüccar
// Arin, sürgüleri altı yüz yıl önce çeken kapı bekçisi).
// Bedel: taşıyıcısı tükenen ateş ya söner ya da yukarı taşar.
// Her boss krala ve ateşe bağlı bir insan: zinciri döken usta (Dorvan), kapıları
// mühürleyen kraliçe (Selvira), kaçanları taşa çeviren bahçıvan (Miran),
// ateşi babasından almaya kalkan oğul (Kael). Kralın reddettiği tek şey
// yükü paylaşmaktı; takımın sonunda yaptığı da bu (sonsöz).
//
// Ateş-i Kadim sönüyordu; Karanmir onu kendine bağladı ve ateşin hâlâ yanmasının
// bedeli şehir oldu. Zindanın dibindeki şey bir canavar değil, altı yüz
// yıldır sönmeyi reddeden bir adam. Onu öldürmek ateşi söndürür; biri yerine
// geçmezse. Oyuncunun indiği şey bir infaz değil, bir devir teslim.
//
// Yazım: "Ateş-i Kadim" özel ad; kısaca anılınca küçük harfle "ateş"
// (cümle başı dışında). Perde adı "Ateşin Kalbi", kesmesiz.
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
    opening: 'Selvira\'nın yedi kapısı. Ağlar canavarları tutmuyor; aşağıdaki ateşi tutuyor.',
    floors: [5, 6, 7],
  },
  {
    id: 3, roman: 'Perde III', name: 'Ateşin Kalbi',
    question: 'Kral canavar mı, yoksa kilit mi?',
    opening: 'Lav aşağıdan, taht salonundan yükseliyor. Ateş hâlâ yanıyor. Taşıyanı da yakarak.',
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
  /**
   * Kat içinde, odalar keşfedildikçe çıkan iki kısa çevre satırı (`FloorNotes`, not türü `whisper`):
   * reveal'i söylemez, ona doğru iz bırakır. Yalnız 1-10. katlar.
   */
  whispers?: readonly [string, string];
};

export const FLOOR_LORE: Readonly<Record<number, FloorLore>> = {
  1: {
    name: 'Yıkık Kapılar',
    lore: 'Zephara\'nın kapıları altı yüz yıldır kapalı. Bu gece aralık duruyor.',
    reveal: 'Sürgüler içeriden çekilmiş. Onları çeken, kendini de içeride bıraktığını biliyordu.',
    icon: '🚪',
    whispers: ['Eşikte derin çizikler var: biri bu kapıyı içeriden kazımaya çalışmış.', 'Duvarda soluk bir yazı: "Sürgüyü ben çektim. Beni arayan olmasın."'],
  },
  2: {
    name: 'Sessiz Sokaklar',
    lore: 'Evler boş, sofralar kurulu. İskeletler hâlâ nöbet yerlerinde duruyor.',
    reveal: 'Nöbetçiler kaçmamış. Altı yüz yıldır aynı köşeyi tutuyorlar. Kimse onlara "bitti" demedi.',
    icon: '🏚️',
    whispers: ['Bir sofrada yarım kalmış bir mektup: "Akşama dönerim." Altı yüz yıldır akşam olmamış.', 'Bir iskelet mızrağını hâlâ sokağın ağzına doğrultuyor. Kimi beklediğini o da unutmuş.'],
  },
  3: {
    name: 'Demircinin Ocağı',
    lore: 'Dökümhaneler soğumuş, çekiçler susmuş. Yalnız bir ocak hâlâ sıcak.',
    reveal: 'Son döküm bir silah değildi. Bir zincirdi, kralın kendi bileğine göre ölçülmüş. Dorvan, kimse kırmasın diye hâlâ başında.',
    icon: '🔨',
    whispers: ['Örsün üstünde soğumuş bir kalıp: bir bilezik, içi dikenli.', 'Körük kendi kendine soluyor. Ocağı söndürmeye kimse cesaret edememiş.'],
  },
  4: {
    name: 'Terk Edilmiş Pazar',
    lore: 'Tezgâhlar devrilmiş, altınlar yerde. Kimse eğilip almamış.',
    reveal: 'Altına kimsenin dokunmaması tesadüf değil. Ateş önce altını ısıttı. Sonra eli tutanı.',
    icon: '⚖️',
    whispers: ['Terazinin bir kefesinde altın, ötekinde bir avuç kül. Kefeler eşit.', 'Bir tezgâhın altında küçük ayak izleri. Kapıya değil, aşağı iniyorlar.'],
  },
  5: {
    name: 'Dokuyucunun Evi',
    lore: 'Selvira\'nın karantina hattı. Ağlar duvar değil, mühür. Bir fısıltı: "Geçmeyin."',
    reveal: 'Selvira düşman değildi. Aşağıyı yukarıdan ayırmakla görevliydi ve görevini hâlâ bırakmadı. İkna olmazdı. Geçmenin tek yolu onu yenmekti.',
    icon: '🕸️',
    whispers: ['Ağların arasında asılı bir kalkan: Selvira\'nın arması, ters çevrilmiş.', 'İpeğe atılmış düğümler var. Biri saymış: her yıl için bir düğüm.'],
  },
  6: {
    name: 'Yıkık Kütüphane',
    lore: 'Zephara\'nın bütün bilgisi buradaydı. Şimdi sayfaları hayaletler ve raflara kök salmış bir kâtip çeviriyor.',
    reveal: 'Kralın geri getirmediği kitap bağlama ayiniydi. Raftaki kopyanın son satırında titrek bir el: "Bedeli ben ödeyeceğim."',
    icon: '📚',
    whispers: ['Yerde açık kalmış bir kitap. Sayfaların yarısı yırtılmış, kalanında kral mührü.', 'Raflardan biri boş. Tozda tek bir kitabın izi kalmış.'],
  },
  7: {
    name: 'Taş Bahçeler',
    lore: 'Burada bir zamanlar çiçek açardı. Şimdi her şey taş. Heykeller koşarken donmuş.',
    reveal: 'Heykellerin hepsi yukarı, kapıya doğru koşuyor. Taşa dönmeleri lanet değil, merhametti: ateşi yukarı taşımadan durduruldular.',
    icon: '🗿',
    whispers: ['Bir heykelin elinde taşa dönmüş bir çiçek. Yüzü yukarıda, kapıya bakıyor.', 'İki heykel el ele donmuş. Biri öbürünü durdurmaya çalışıyor gibi.'],
  },
  8: {
    name: 'Lav Nehirleri',
    lore: 'Sıcak nefes kesiyor. Lavın arasından tek bir yol geçiyor; ucunda boş bir zırh nöbet tutuyor.',
    reveal: 'Prens ateşi babasından zorla almaya kalkmış; ateş onu içten yakmış. Kral o gün inandı: bu yük kimseye geçmez.',
    icon: '🌋',
    whispers: ['Lavın kıyısında erimiş bir taç parçası. Üstündeki ad hâlâ okunuyor.', 'Taşlara ayak izleri işlenmiş. Hepsi aşağı iniyor, hiçbiri geri dönmüyor.'],
  },
  9: {
    name: 'Ruhlar Tapınağı',
    lore: 'Dualar lanete dönmüş. Rahiplerin ruhları huzur arıyor, bulamıyor.',
    reveal: 'Rahipler krala dua etmiyordu. Yükü onunla bölüşmeye gönüllüydüler. Karanmir "hayır" dedi ve ateşi kimseyle paylaşmadı.',
    icon: '⛩️',
    whispers: ['Sunakta yüzlerce mum var. Hiçbiri yakılmamış, hepsinin fitili kesilmiş.', 'Bir rahibin ruhu aynı sözü fısıldıyor: "Bölüşelim. Bölüşelim."'],
  },
  10: {
    name: 'Taht Salonu',
    lore: 'Karanmir burada bekliyor. Altı yüz yıldır. Her saniyesini hatırlayarak.',
    reveal: 'Ateş artık sende, Karanmir\'in bıraktığı yerden yanıyor. Tek soru kaldı: onu yalnız mı taşıyacaksın, bölüşecek misin?',
    icon: '👑',
    whispers: ['Tahta giden halıda tek bir yol aşınmış: yüzyıllardır aynı adımlar, gidip gelmiş.', 'Duvar boyunca çentikler, her yıl için bir tane. Sonuncusu yarım kalmış.'],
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
      'Ocak bir kez daha kızarıyor. Örsün başında dev bir gölge doğruluyor.',
      '"Kralımın zincirini ben döktüm. Kırmaya gelen, önce beni kırar."',
    ],
    fall: 'Çekiç yere düşüyor. "Zincir... hâlâ sağlam mı?" Altı yüz yıl sonra ocak ilk kez soğuyor.',
    note: 'Ateş-i Kadim\'i krala bağlayan zinciri döken usta. Kimse ona anahtar dökmesin diye ocağın başından ayrılmadı.',
  },
  boss_spider_queen: {
    name: 'Selvira', title: 'Kraliçe, Yedi Kapının Dokuyucusu', floor: 5,
    intro: [
      'Ağlar geriliyor. Karanlıkta sekiz göz birden açılıyor.',
      '"Geri dönün. Bu ağlar sizi tutmak için örülmedi. Aşağıdakini tutmak için."',
    ],
    fall: '"Kapıyı arkanızdan kapatın. Ve ona söyleyin: ben bekledim." Ağlar gevşiyor, karantina bozuluyor.',
    note: 'Karanmir\'in eşi, şehrin baş mimarı. Ateş yayılınca yedi kapıyı içeriden mühürledi. Ardında kimse kalmadı; o yine de açmıyor.',
  },
  boss_stone_warden: {
    name: 'Miran', title: 'Taş Bahçenin Muhafızı', floor: 7,
    intro: [
      'Heykellerden biri başını çeviriyor. Bahçe nefes alıyor.',
      '"Kaçanları taşa ben çevirdim. Ateş onlarla yukarı çıkmasın diye. Sen de mi kaçacaksın?"',
    ],
    fall: 'Taş kabuk dökülüyor. Altından çıkan yüz bir canavarın değil, yorgun bir bahçıvanın.',
    note: 'Saray bahçelerinin bekçisi. Ateşi üstünde taşıyıp kaçanları merhametle taşa çevirdi; o günden beri bahçeden ayrılmadı.',
  },
  boss_flame_knight: {
    name: 'Kael', title: 'Kralın Oğlu, Boş Zırh', floor: 8,
    intro: [
      'Lav yarılıyor. İçinden kızıl bir zırh yükseliyor; miğferin ardında yüz yok.',
      '"Ateşi babamdan ben alacaktım. Aldım da. Bak, geriye ne kaldı."',
    ],
    fall: 'Zırh soğuyor, parça parça dağılıyor. İçi yıllardır boş. Miğferden son bir fısıltı: "Babama iyi bak."',
    note: 'Karanmir\'in oğlu. Babasını kurtarmak için ateşi kendine çekmeye kalktı; ateş onu içten yaktı, geriye zırhı kaldı.',
  },
  boss_demon: {
    name: 'Karanmir', title: 'Zephara\'nın Son Kralı', floor: 10,
    intro: [
      'Taht salonu ısınıyor. Işık tahttan değil, üzerinde oturandan geliyor.',
      '"Demek sürgüler açıldı. İyi. Biri gelmeliydi."',
      '"Ateş sönüyordu. Onu kendime bağladım. Bedelini şehir ödedi; ben her gününü hatırladım."',
      '"Göster bakalım: onu benden iyi taşıyabilecek misin?"',
    ],
    fall: 'Karanmir dizlerinin üstüne çöküyor. Ateş göğsünden sıyrılıp sana doğru akıyor.\n"Ağırdır. Tek başına taşıma."',
    note: 'Ateş-i Kadim\'i sönmesin diye kendi canına bağlayan kral. Altı yüz yıldır yanıyor; yükü kimseyle bölüşmedi.',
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
    note: 'Şehir düştüğünde vergi memuruydu. Hâlâ topluyor; kimden topladığını artık bilmiyor.',
  },
  boss_hag: {
    name: 'Morvena', title: 'Pazarın Son Falcısı', floor: 4,
    intro: [
      'Devrik tezgâhların arasında tek bir kazan hâlâ kaynıyor.',
      '"Ateşin söneceğini krala ben söyledim. Aşağıda ne göreceğini sana da söyleyeyim mi?"',
    ],
    fall: '"Bu sefer... yanılmış olayım." Kazan soğuyor.',
    note: 'Ateş-i Kadim\'in söneceğini ilk o gördü ve krala söyledi. Kral ona inandı; felaket oradan başladı.',
  },
  boss_spriggan: {
    name: 'Veylin', title: 'Sayfaları Saran Kök', floor: 6,
    intro: [
      'Raflar kıpırdıyor. Kitapların arasından yeşil bir alev sızıyor.',
      '"Kral bir kitap ödünç aldı ve geri getirmedi. O gelene kadar kimse bir sayfa daha almayacak."',
    ],
    fall: 'Kökler gevşiyor. Altlarından el değmemiş tek bir defter çıkıyor; kenarında aynı not: "Ödünç süresi: sonsuz."',
    note: 'Kütüphanenin kâtibiydi; ateş sızınca iç bahçenin fidanıyla birleşti. Kralın götürdüğü kitabı hâlâ bekliyor.',
  },
  boss_cinder_dragon: {
    name: 'Vorag', title: 'Kül Ejderi', floor: 9,
    intro: [
      'Tapınağın kubbesi çatlıyor. Küllerin içinde bir çift göz yanıyor.',
      '"Rahipler ateşi paylaşmak için yalvardı. Kral duymadı. Ben duydum."',
    ],
    fall: 'Vorag\'ın nefesi sönüyor. Külleri altı yüz yıllık duaların üstüne yağıyor.',
    note: 'Ateşi kralla bölüşmek isteyen yedi rahibin reddedilen duasından doğdu. Tapınağı yakan o değil; ayakta tutan o.',
  },
};

/** Herhangi bir boss'un anlatısı: hikâye boss'u ya da Bekçi. */
export function bossLore(type: string): BossLore | undefined {
  return BOSS_LORE[type] ?? MINI_BOSS_LORE[type];
}

/** Açılış anlatısının kısa hâli (önsözü görmüş oyuncuya hatırlatma). Her satır kendi sahnesi. */
export const PROLOGUE: readonly string[] = [
  'Ateş-i Kadim çağlar boyu Zephara\'yı ısıttı.',
  'Sonra sönmeye başladı.',
  'Kral Karanmir buna izin vermedi. Ateşi kendi canına bağladı.',
  'Ateş yanmaya devam etti. Bedelini şehir ödedi.',
  'Kapılar içeriden sürgülendi. Altı yüz yıl kimse inmedi.',
  'Şimdi ateş yeniden çağırıyor. Ve sürgüler açık.',
];

// ── Ara sahneler (önsöz, perde, final ve sonsöz filmleri) ──────────────────
// Kısa film: her plan bir arka plan, bir renk tonu, sahnedeki karakterler ve
// sırayla konuşulan satırlar. Görüntü istemcide (CinematicPlayer); kim ne
// diyor ve satırın vuruşu burada. Satırda `**…**` arasındaki söz vurgulanır
// (parlak renkte yazılır; işaretler ekranda görünmez).

/** Filmde görünen ve konuşan karakterler (kahramanlar sınıf adıyla). */
export type CinemaActorId = 'karanmir' | 'morvena' | 'selvira' | 'priest' | 'arin' | 'gatekeeper' | PlayerClass;
/** Satırı kim söylüyor: bir karakter, anlatıcı ya da oyuncunun kahramanı (`lead`). */
export type CinemaSpeaker = CinemaActorId | 'narrator' | 'lead';
/** Sahne yerleşimi: bir karakter, oyuncunun kahramanı ya da seferin bütün kahramanları (`party`). */
export type CinemaCastSlot = CinemaActorId | 'lead' | 'party';
export type CinemaBackdrop = 'cave' | 'hall' | 'ritual' | 'night' | 'stair';
export type CinemaGrade = 'ember' | 'warm' | 'blood' | 'teal' | 'night' | 'dawn';
export type CinemaAmbience = 'embers' | 'dust' | 'orb' | 'fire' | 'ash' | 'stars';

/**
 * Satırla gelen vuruş (sanat filmi dili):
 * - `flash`: beyaz-sıcak parlama
 * - `shake`: kısa, sert sarsıntı
 * - `rumble`: uzun, derinden gelen titreme (yer gürlüyor)
 * - `push`: kamera konuşana doğru yavaşça yaklaşır
 * - `dark`: ekran kararır, konuşanın (anlatıcıda ortanın) üstünde tek ışık kalır
 * - `ember`: kor fırtınası, ekranın dibinden yükselen kıvılcımlar
 * - `fire`: hedef karakterin (yoksa konuşanın; anlatıcıda sahnenin dibinin) üstünde yükselen alev
 */
export type CinemaBeat = 'flash' | 'shake' | 'rumble' | 'push' | 'dark' | 'ember' | 'fire';
export const CINEMA_BEATS: readonly CinemaBeat[] = ['flash', 'shake', 'rumble', 'push', 'dark', 'ember', 'fire'];

export type CinemaLine = {
  who: CinemaSpeaker;
  /** Satır; `**…**` arası vurgulu. */
  text: string;
  /** Satırla gelen vuruş(lar). */
  beat?: CinemaBeat | readonly CinemaBeat[];
  /** Alevin (`fire`) yandığı karakter; yoksa konuşan. `party`: seferin bütün kahramanları. */
  at?: CinemaCastSlot;
};

const NO_BEATS: readonly CinemaBeat[] = [];
const ONE_BEAT: Readonly<Record<CinemaBeat, readonly CinemaBeat[]>> = {
  flash: ['flash'], shake: ['shake'], rumble: ['rumble'], push: ['push'], dark: ['dark'], ember: ['ember'], fire: ['fire'],
};

/** Satırın vuruşları dizi olarak (bellek ayırmaz). */
export function cinemaBeats(line: CinemaLine): readonly CinemaBeat[] {
  const b = line.beat;
  if (!b) return NO_BEATS;
  return typeof b === 'string' ? ONE_BEAT[b] : b;
}

/** Vurgu işaretleri (`**`) çıkarılmış, ekranda okunan metin. */
export function cinemaPlainText(text: string): string {
  return text.indexOf('**') < 0 ? text : text.split('**').join('');
}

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
  gatekeeper: { name: 'Kapı Bekçisi', title: 'Zephara\'nın Kapıları' },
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
        { who: 'narrator', text: 'Altı yüz yıl önce, yerin altında bir şehir vardı: **Zephara**.', beat: 'push' },
        { who: 'narrator', text: 'Güneşi gökte değil, ayaklarının altındaydı: **Ateş-i Kadim**.', beat: 'ember' },
        { who: 'narrator', text: 'Ve sönüyordu.', beat: 'dark' },
      ],
    },
    {
      id: 'omen', label: 'Taht Salonu · Zephara', backdrop: 'hall', grade: 'warm', ambience: 'dust', cast: ['morvena', 'karanmir'],
      lines: [
        { who: 'morvena', text: 'Kralım, kartları üç kez açtım. Üçünde de aynısı çıktı.' },
        { who: 'morvena', text: '**Ateş sönüyor.**', beat: 'push' },
        { who: 'karanmir', text: 'Ne kadar zamanımız var, Morvena?' },
        { who: 'morvena', text: 'İki yüz yıl. Sonra bu şehirde ne ışık kalır ne sıcak.', beat: 'dark' },
      ],
    },
    {
      id: 'council', label: 'Konsey Gecesi', backdrop: 'hall', grade: 'warm', ambience: 'dust', cast: ['selvira', 'karanmir', 'priest'],
      lines: [
        { who: 'selvira', text: 'Kapıları kapatalım. Yedisini de ben çizdim; hiçbir şey geçemez.' },
        { who: 'priest', text: 'Yükü bölüşelim, kralım. Biz yedi rahip, ateşi birlikte taşırız.' },
        { who: 'karanmir', text: 'Hayır. Bölünen ateş, bölünen şehir demektir. **Bedeli ben ödeyeceğim.**', beat: 'push' },
        { who: 'selvira', text: 'Karanmir... Ateş yalnız yakmayı bilir.' },
        { who: 'karanmir', text: 'O hâlde **beni** yaksın.', beat: ['dark', 'fire'] },
      ],
    },
    {
      id: 'ritual', label: 'Ateş-i Kadim\'in Çekirdeği', backdrop: 'ritual', grade: 'ember', ambience: 'orb', cast: ['karanmir'],
      lines: [
        { who: 'karanmir', text: 'Zincir bileğime oturdu. **Ateş beni tanıyor.**', beat: 'rumble' },
        { who: 'karanmir', text: 'Yanıyor... **Yeniden yanıyor!**', beat: ['flash', 'fire'] },
      ],
    },
    {
      id: 'catastrophe', label: 'Bağlanma Gecesi', backdrop: 'ritual', grade: 'blood', ambience: 'fire', cast: ['karanmir', 'gatekeeper'], late: ['gatekeeper'],
      lines: [
        { who: 'narrator', text: 'Ama ateş taşıyanla yetinmedi. Duvarlardan, kanallardan, sofralardan **halka** yayıldı.', beat: ['shake', 'fire'] },
        { who: 'karanmir', text: 'Kapatın kapıları! **Kimse çıkmasın!**', beat: ['rumble', 'fire'] },
        { who: 'gatekeeper', text: 'Emredersiniz, kralım. Sürgüleri içeriden çekiyorum.', beat: 'dark' },
      ],
    },
    {
      id: 'seal', label: 'Sabah', backdrop: 'cave', grade: 'teal', ambience: 'ash', cast: ['selvira'],
      lines: [
        { who: 'narrator', text: 'Zephara uyandığında halkı artık **insan değildi**.', beat: 'dark' },
        { who: 'selvira', text: 'Yedi kapı, yedi mühür. Ağlar canavarları değil, **ateşi** tutacak.' },
        { who: 'selvira', text: 'Ona söyleyin... Ben burada bekleyeceğim.', beat: 'push' },
        { who: 'narrator', text: 'Kral tahtında kaldı. Ne diri, ne ölü. **Yanarak.**', beat: ['dark', 'fire'] },
      ],
    },
    {
      id: 'present', label: 'Bugün · Zephara\'nın Kapıları', backdrop: 'night', grade: 'night', ambience: 'stars',
      cast: ['warrior', 'archer', 'mage', 'healer', 'rogue', 'alchemist'],
      lines: [
        { who: 'narrator', text: 'Altı yüz yıl boyunca kimse inmedi.' },
        { who: 'archer', text: 'Siz de gördünüz mü? Aynı rüya. Yerin altında bir nabız.', beat: 'rumble' },
        { who: 'warrior', text: 'Kapıları dışarıdan mühürleyenlerin torunlarıyız. Hepimiz aynı sesi duyduk.' },
        { who: 'healer', text: 'Taşıyıcısı tükeniyor. O düşerse ateş ya söner ya yukarı taşar.', beat: 'ember' },
        { who: 'rogue', text: 'Sürgüler açık. **Biri** onları bizim için çekmiş.', beat: 'push' },
        { who: 'mage', text: 'Kim olduğunu aşağıda öğreniriz.' },
        { who: 'alchemist', text: 'O hâlde inelim.', beat: 'push' },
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
        { who: 'karanmir', text: 'Demek... sonunda taşıyabilecek biri geldi.', beat: 'fire' },
        { who: 'karanmir', text: 'Altı yüz yıl tek başıma taşıdım. **Ağırdır.** Siz bölüşün.', beat: 'push' },
        { who: 'narrator', text: 'Ateş kralın göğsünden sıyrıldı ve aranızda bölündü: her birinize **bir kor**.', beat: ['flash', 'ember', 'fire'], at: 'party' },
        { who: 'lead', text: 'Yakmıyor... **Isıtıyor.**', beat: 'fire' },
      ],
    },
    {
      id: 'stairs', label: 'Merdivenin Başı', backdrop: 'stair', grade: 'warm', ambience: 'dust', cast: ['lead', 'arin'],
      lines: [
        { who: 'arin', text: 'Sürgüleri altı yüz yıl önce ben çektim. Geçen hafta da ben açtım.' },
        { who: 'lead', text: 'Kapı bekçisi... **Sendin.**', beat: 'push' },
        { who: 'arin', text: 'Ateş-demirine dokunan yaşlanmaz. Beklemek zor değildi; umut etmek zordu.' },
        { who: 'arin', text: 'Ama anahtar ben değildim. **Sizdiniz.**', beat: 'push' },
      ],
    },
    {
      id: 'dawn', label: 'Altı Yüz Yıl Sonra', backdrop: 'night', grade: 'dawn', ambience: 'stars', cast: ['party'],
      lines: [
        { who: 'narrator', text: 'Kralın altı yüz yıl reddettiğini siz yaptınız. Yük bölününce ateş yakmıyor, **ısıtıyor**.', beat: 'ember' },
        { who: 'narrator', text: 'Zephara\'nın tavanında, altı yüz yıl sonra ilk kez **bir yıldız** parlıyor.', beat: 'push' },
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
        { who: 'karanmir', text: 'Demek... taşıyabilecek biri geldi. Hem de tek başına.', beat: 'fire' },
        { who: 'karanmir', text: '**Ağırdır.** Tek başına taşıma. Benim yaptığımı yapma.', beat: 'push' },
        { who: 'narrator', text: 'Ateş kralın göğsünden sıyrılıp sana geçti: sıcak, ağır, **sabırsız**.', beat: ['flash', 'fire'], at: 'lead' },
        { who: 'lead', text: 'Ağır... Ama **taşıyabilirim**.', beat: 'fire' },
      ],
    },
    {
      id: 'stairs', label: 'Merdivenin Başı', backdrop: 'stair', grade: 'warm', ambience: 'dust', cast: ['lead', 'arin'],
      lines: [
        { who: 'arin', text: 'Sürgüleri altı yüz yıl önce ben çektim. Geçen hafta da ben açtım.' },
        { who: 'lead', text: 'Kapı bekçisi... **Sendin.**', beat: 'push' },
        { who: 'arin', text: 'Ateş-demirine dokunan yaşlanmaz. Beklemek zor değildi; umut etmek zordu.' },
        { who: 'arin', text: 'Ama anahtar ben değildim. **Sendin.**', beat: 'push' },
      ],
    },
    {
      id: 'dawn', label: 'Altı Yüz Yıl Sonra', backdrop: 'night', grade: 'dawn', ambience: 'stars', cast: ['lead'],
      lines: [
        { who: 'narrator', text: 'Yukarı çıkan merdiven altı yüz yıldır ilk kez boş.', beat: 'ember' },
        { who: 'narrator', text: 'Yanına kimi alacağın **sana kalmış**.', beat: 'push' },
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
          { who: 'arin', text: 'Kapılar açık, **mühürler değil**. Kraliçe hâlâ nöbette.', beat: 'push' },
          { who: 'arin', text: 'Bir daha düşün. Biri geçerse ateş de onun peşinden yukarı bakar.' },
          { who: 'lead', text: 'Ateş zaten yukarı bakıyor. **Rüyalarımıza kadar.**', beat: 'ember' },
        ],
      },
      {
        id: 'veil', label: 'Yedinci Ağın Ardı', backdrop: 'cave', grade: 'teal', ambience: 'dust', cast: ['selvira'], echoes: ['selvira'],
        lines: [
          { who: 'narrator', text: 'Ağların arasından bir ses geliyor. Altı yüz yıl önceki hâliyle, bir yankı gibi.', beat: 'dark' },
          { who: 'selvira', text: 'Geri dön. Ağlar canavarları değil, **ateşi** tutuyor.' },
          { who: 'selvira', text: 'Altı yüz yıldır kimseyi geçirmedim. **Seni de geçirmeyeceğim.**', beat: ['shake', 'push'] },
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
          { who: 'arin', text: 'Buradan sonrası kralın sarayı. Duvarlar bile sıcak.', beat: 'ember' },
          { who: 'lead', text: 'Sen hiç buraya kadar indin mi?' },
          { who: 'arin', text: 'Bir kez. Altı yüz yıl önce, **bir emir** almak için.', beat: 'push' },
          { who: 'lead', text: 'Ne emri?' },
          { who: 'arin', text: 'Onu kral söylesin. Hâlâ söyleyebiliyorsa.', beat: 'dark' },
        ],
      },
      {
        id: 'voice', label: 'Taht Salonundan Bir Ses', backdrop: 'ritual', grade: 'blood', ambience: 'fire', cast: ['karanmir'],
        lines: [
          { who: 'karanmir', text: 'Ayak sesi... Altı yüz yıldır **ilk kez**.', beat: 'rumble' },
          { who: 'karanmir', text: 'Gel öyleyse. Ateş seni de tanıyacak mı, görelim.', beat: ['flash', 'fire'] },
        ],
      },
    ],
  },
};

/**
 * Final boss'la karşılaşma (tek kişilik hikâye, boss girişinin yerine, cihazda
 * bir kez): Arin'in "kral söylesin" dediği emir burada söylenir.
 */
export const FINAL_BOSS_FILM: CinemaFilm = {
  title: 'Son Kral',
  subtitle: 'Ateşin Kalbi · Taht Salonu',
  shots: [
    {
      id: 'arrival', label: 'Taht Salonu', backdrop: 'ritual', grade: 'ember', ambience: 'embers', cast: ['lead', 'karanmir'],
      lines: [
        { who: 'narrator', text: 'Taht salonu ısınıyor. Işık tahttan değil, **üzerinde oturandan** geliyor.', beat: ['push', 'fire'], at: 'karanmir' },
        { who: 'karanmir', text: 'Demek sürgüler açıldı. İyi. Biri gelmeliydi.' },
        { who: 'lead', text: 'Arin, emri senden duymamı istedi. Ne emrettin?' },
        { who: 'karanmir', text: 'Emrim şuydu: "Kapatın kapıları, kimse çıkmasın." Halkımı kendi şehrine **kilitledim**.', beat: 'dark' },
        { who: 'karanmir', text: 'Ateş sönüyordu. Onu kendime bağladım. Bedelini şehir ödedi.', beat: 'fire' },
      ],
    },
    {
      id: 'challenge', label: 'Ateşin Kalbi', backdrop: 'ritual', grade: 'blood', ambience: 'fire', cast: ['lead', 'karanmir'],
      lines: [
        { who: 'lead', text: 'Rahipler yükü bölüşmeyi teklif etmişti. Neden reddettin?' },
        { who: 'karanmir', text: 'Bölünen ateş, bölünen şehir demektir. **Öyle sandım.**', beat: 'push' },
        { who: 'karanmir', text: 'Göster bakalım: onu **benden iyi** taşıyabilecek misin?', beat: ['flash', 'fire', 'rumble'] },
      ],
    },
  ],
};

/** Final boss'un türü (oyunda Karanmir'in jetonu). */
export const FINAL_BOSS_TYPE = 'boss_demon';

export function epilogueFilmFor(solo: boolean): CinemaFilm {
  return solo ? EPILOGUE_FILM_SOLO : EPILOGUE_FILM;
}

/** Sınıfların Zephara'daki adı ve soyu: sınıf seçiminde adın altında. */
export const CLASS_LORE: Readonly<Record<PlayerClass, { epithet: string; line: string }>> = {
  warrior: { epithet: 'Kapı Eri', line: 'Soyu yedi kapının önünde nöbet tuttu. Kapı açılınca ilk o girer.' },
  mage: { epithet: 'Ayaz Bilgesi', line: 'Ateşin karşısına soğuğu koyan bilgelerin son öğrencisi.' },
  archer: { epithet: 'Karanlık Gözü', line: 'Zephara\'nın haritasını çıkaran izcilerin torunu; karanlıkta yolu o görür.' },
  healer: { epithet: 'Ak Ocak', line: 'Rahiplerin bölüşmek istediği ateşten bir kıvılcım taşır: ısıtır, yakmaz.' },
  rogue: { epithet: 'Gölge Adım', line: 'Sürgülü kapıdan geçmeyi bilen tek soyun son ferdi.' },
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
  'Zephara\'nın tavanında, altı yüz yıl sonra ilk kez bir yıldız parlıyor.',
];

export const EPILOGUE_SOLO: readonly string[] = [
  'Karanmir düştü. Ateş sönmedi.',
  'Göğsünden sıyrılıp sana geçti: sıcak, ağır ve sabırsız.',
  '"Tek başına taşıma," demişti kral. Kendisinin bir türlü yapamadığını.',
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
  1: 'Zephara\'nın yüzeyi seni geri itti. Sürgüler hâlâ açık, ateş hâlâ çağırıyor.',
  2: 'Selvira\'nın kapıları bu sefer kapandı. Ama artık yolu biliyorsun.',
  3: 'Ateşin Kalbi\'ne bu kadar yaklaşan olmamıştı. Karanmir bir gün daha dayanacak. Seni bekleyerek.',
};

export function defeatLine(floor: number): string {
  return DEFEAT_LINES[actForFloor(floor).id];
}

/**
 * Tüccar Arin'in her kattan sonraki sözü: temizlenen kata bakar, kendinden bir iz bırakır.
 * Kim olduğu sonsözde açılır; burada yalnız ima (sürgüler, nöbet, ateş-demiri).
 */
export const MERCHANT_LINES: Readonly<Record<number, string>> = {
  1: 'Yukarıdan gelen ilk müşterim. Kapılar mı? Onları iyi bilirim. Altının varsa Zephara\'nın kalıntılarından bir şeyler bulurum.',
  2: 'O köşedeki nöbetçileri tanırdım. Selam versen almazlar. Sen yine de ver.',
  3: 'Dorvan bana da bir sürgü dövmüştü, zincirden bir gün önce. En sağlam işin bu derdim, kızardı.',
  4: 'Morvena bir kez benim falıma da baktı. "Çok bekleyeceksin" dedi. Paramı geri istemedim.',
  5: 'Selvira\'yı geçtiniz demek. Onun yedi kapısını ezbere bilirim; yukarıdaki sürgüleri de. Aşağısı artık sizin yolunuz.',
  6: 'O kütüphaneden ben de bir defter almıştım. İçi boştu. Nöbet yazmak için yetti.',
  7: 'Miran taşa çevirdiği herkesin adını bilirdi. Ben o gece kapıya koşanlara adlarını sormadım. Sormalıydım.',
  8: 'Bu kadar aşağı inen olmamıştı. Ellerime bakmayın: ateş-demiri yakmaz, yalnız yaşlanmayı unutturur. Alabildiğinizi alın.',
  9: 'Bundan sonrası taht. Tezgâhım burada kalır, ben de. Dönüşte uğrayın. Bu sefer kapı açık olacak.',
  10: 'Yukarıdan serin bir hava geliyor. Altı yüz yıldır hissetmemiştim. Tezgâh sizin, acele etmeyin.',
};

export function merchantLine(rawFloor: number): string {
  return MERCHANT_LINES[rawFloor] ?? MERCHANT_ENDLESS_LINE;
}

export function actForFloor(floor: number): Act {
  const f = themeFloorOf(floor);
  return ACTS.find((a) => a.floors.includes(f)) ?? ACTS[0];
}

/** Sonsuz Derinlik: tüccarın 10. kattan sonraki tek cümlesi. */
export const MERCHANT_ENDLESS_LINE =
  'Karanmir\'den sonrası haritada yok. Neden hâlâ burada olduğumu ben de bilmiyorum. Ama tezgâhım açık.';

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
    lore: `Derinlik ${floor}. Ateş aynı yeri yeniden kuruyor: ${base.name}. Daha eski, daha öfkeli.`,
    reveal: 'Aşağıda yeni bir şey yok. Yalnız kendini unutmamak için aynı katları yeniden kuran bir şehir var.',
    icon: base.icon,
  };
}

// ---------- Köz Anıları [memory] ----------
//
// Perde içi ara anlar: her katta sönmemiş bir köz var. Biri yaklaşınca altı yüz
// yıl önceki kişiler közün ışığında belirir, birkaç cümle konuşur; son sözü közün
// başındaki kahraman söyler. Oyun durmaz. Sunucu yalnız satır sırasını taşır
// (`FloorPropState.line`), metin buradan okunur; duyulan anı Keşif Defteri'ne girer.
// Katın `reveal`ini söylemez, onun insanını gösterir. Satır en çok 80 harf (konuşma balonu).

export type MemoryVoice =
  | 'karanmir' | 'morvena' | 'selvira' | 'priest'
  | 'gatekeeper' | 'guard' | 'mother' | 'smith' | 'scribe' | 'gardener' | 'runner' | 'prince';

/** Ad, görsel (`public/art/cinema/ch_<art>.webp`) ve yüzü seçilmeyenler (`shade`: yalnız gölge). */
export const MEMORY_CAST: Readonly<Record<MemoryVoice, { name: string; art: string; shade?: boolean }>> = {
  karanmir: { name: 'Karanmir', art: 'karanmir' },
  morvena: { name: 'Morvena', art: 'morvena' },
  selvira: { name: 'Selvira', art: 'selvira' },
  priest: { name: 'Başrahip', art: 'priest' },
  gatekeeper: { name: 'Kapı Bekçisi', art: 'arin', shade: true },
  guard: { name: 'Nöbetçi', art: 'warrior', shade: true },
  mother: { name: 'Bir Anne', art: 'healer', shade: true },
  smith: { name: 'Dorvan', art: 'alchemist', shade: true },
  scribe: { name: 'Veylin', art: 'mage', shade: true },
  gardener: { name: 'Miran', art: 'healer', shade: true },
  runner: { name: 'Kaçan Adam', art: 'archer', shade: true },
  prince: { name: 'Kael', art: 'warrior', shade: true },
};

export type MemoryLine = {
  /** `hero`: közün başındaki oyuncu. */
  who: MemoryVoice | 'hero';
  text: string;
};

export type FloorMemory = {
  title: string;
  /** Solda ve sağda beliren iki kişi. */
  cast: readonly [MemoryVoice, MemoryVoice];
  lines: readonly MemoryLine[];
};

export const FLOOR_MEMORIES: Readonly<Record<number, FloorMemory>> = {
  1: {
    title: 'Sürgü Çekilirken', cast: ['guard', 'gatekeeper'],
    lines: [
      { who: 'guard', text: 'Kapıda hâlâ insanlar var. Bir nefeslik aç, geçsinler.' },
      { who: 'gatekeeper', text: 'Emri kralın ağzından aldım. Kimse çıkmayacak.' },
      { who: 'guard', text: 'Sürgü içeride kalıyor. Sen de çıkamazsın.' },
      { who: 'gatekeeper', text: 'Biliyorum.' },
      { who: 'hero', text: 'Eli sürgüde titremiş. Yine de çekmiş.' },
    ],
  },
  2: {
    title: 'Fırındaki Ekmek', cast: ['mother', 'guard'],
    lines: [
      { who: 'mother', text: 'Çocuğum evde, ekmek fırında. Bırak geçeyim.' },
      { who: 'guard', text: 'Sokaklar kapalı. Sabaha açılır.' },
      { who: 'mother', text: 'Işıklar neden titriyor?' },
      { who: 'guard', text: 'Rüzgârdandır.' },
      { who: 'hero', text: 'Yerin altında rüzgâr esmez.' },
    ],
  },
  3: {
    title: 'Bir Bilek Ölçüsü', cast: ['smith', 'karanmir'],
    lines: [
      { who: 'smith', text: 'Ölçü tuhaf, kralım. Bu bir mahkûm zinciri değil.' },
      { who: 'karanmir', text: 'Değil. Benim bileğim, Dorvan.' },
      { who: 'smith', text: 'Anahtarını da döveyim mi?' },
      { who: 'karanmir', text: 'Dövme. Anahtarı olursa bir gün kullanırım.' },
      { who: 'hero', text: 'Zinciri kendi istemiş. Kaçamamayı da.' },
    ],
  },
  4: {
    title: 'Geri Alınmayan Kart', cast: ['morvena', 'karanmir'],
    lines: [
      { who: 'morvena', text: 'Kartı geri ver, kralım. Söylemediğimi say.' },
      { who: 'karanmir', text: 'Söyledin, Morvena. Artık ikimiz de biliyoruz.' },
      { who: 'morvena', text: 'Daha iki yüz yıl var. Sen o soğuğu görmezsin bile.' },
      { who: 'karanmir', text: 'Ben görmem. Biri görür.' },
      { who: 'hero', text: 'Hiç tanımayacağı insanlar için korkmuş.' },
    ],
  },
  5: {
    title: 'Yedinci Kapının Kolu', cast: ['selvira', 'karanmir'],
    lines: [
      { who: 'selvira', text: 'Yedinci kapı kapanınca ben hangi yanda kalacağım?' },
      { who: 'karanmir', text: 'Yukarıda. Güvende.' },
      { who: 'selvira', text: 'O hâlde çizimi yanlış yaptım. Kapının kolu aşağıda.' },
      { who: 'karanmir', text: 'Selvira. Onu düzelt.' },
      { who: 'hero', text: 'Düzeltmemiş.' },
    ],
  },
  6: {
    title: 'Kırkıncı Gün', cast: ['scribe', 'karanmir'],
    lines: [
      { who: 'scribe', text: 'Kırk gündür aynı kitap, kralım. Sonunu mu anlamadınız?' },
      { who: 'karanmir', text: 'Anladım. Değişir mi diye yeniden okuyorum.' },
      { who: 'scribe', text: 'Yarın getirecek misiniz?' },
      { who: 'karanmir', text: 'Sen yerini boş tut, Veylin.' },
      { who: 'hero', text: 'Raf hâlâ boş. Sözünü tutan kâtipmiş.' },
    ],
  },
  7: {
    title: 'Taş ve Çiçek', cast: ['runner', 'gardener'],
    lines: [
      { who: 'runner', text: 'Bırak geçeyim. Ellerim yanıyor ama yukarıda kızım var.' },
      { who: 'gardener', text: 'Ona o ellerle mi sarılacaksın?' },
      { who: 'runner', text: 'Acır mı?' },
      { who: 'gardener', text: 'Hayır. Ben de yanında duracağım.' },
      { who: 'hero', text: 'Altı yüz yıldır yanında duruyor.' },
    ],
  },
  8: {
    title: 'Babanın Yerine', cast: ['prince', 'karanmir'],
    lines: [
      { who: 'prince', text: 'Zinciri bana ver, baba. Bir gece uyu.' },
      { who: 'karanmir', text: 'Uyursam ateş sönmez, Kael. Sana geçer.' },
      { who: 'prince', text: 'Geçsin. Ben gencim.' },
      { who: 'karanmir', text: 'Elini çek. Kael... elini çek.' },
      { who: 'hero', text: 'İkisi de ötekini kurtarmaya çalışmış.' },
    ],
  },
  9: {
    title: 'Yedi Mum', cast: ['priest', 'karanmir'],
    lines: [
      { who: 'priest', text: 'Yedi mumu tek alevden yaktık, kralım. Alev küçülmedi.' },
      { who: 'karanmir', text: 'Mumlardan biri devrilirse ne olur?' },
      { who: 'priest', text: 'Yanındaki kaldırır.' },
      { who: 'karanmir', text: 'Ya kimse kalmazsa? Fitilleri kes, rahip.' },
      { who: 'hero', text: 'Cevap önündeymiş. Bakmaya korkmuş.' },
    ],
  },
  10: {
    title: 'İki Kişilik Taht', cast: ['selvira', 'karanmir'],
    lines: [
      { who: 'selvira', text: 'Taht iki kişilikti. Birini neden kaldırttın?' },
      { who: 'karanmir', text: 'Yanımda oturan yanar diye.' },
      { who: 'selvira', text: 'Yanardım.' },
      { who: 'karanmir', text: 'Biliyorum. Onun için kaldırttım.' },
      { who: 'hero', text: 'Bu kez yanına biri geliyor.' },
    ],
  },
};

export function isMemoryFloor(v: unknown): v is number {
  return typeof v === 'number' && Object.prototype.hasOwnProperty.call(FLOOR_MEMORIES, v);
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
    text: 'Emri bugün kralın ağzından aldım: kapılar kapanacak, kimse çıkmayacak. "Ne zamana dek?" dedim. "Ateş dinene dek." Hangi ateş, diye soramadım. Sürgüleri ben çektim; anahtar bende kalacak. — A.',
  },
  {
    id: 'y_sofra', act: 1, title: 'Yarım Kalan Mektup', source: 'Sessiz Sokaklar, kurulu bir sofranın altında',
    text: 'Annecim, ekmek fırında, sen gelene kadar kızarır. Bu akşam herkes evde kalsın diyorlar; sarayda bir ayin varmış. Işıklar az önce titredi. Mutfakta bir sıcaklık var. Fırından gelmiyor.',
  },
  {
    id: 'y_zincir', act: 1, title: 'Döküm Siparişi', source: 'Demircinin Ocağı, örsün yanındaki çivi',
    text: 'Saraydan sipariş: tek halka, kırılmaz. Ölçü: bir bilek. Malzeme: Ateş-i Kadim\'e değmiş demir. Altına kralın mührü basılmış. Usta sordu: "Kimin bileği?" Haberci yalnızca gülümsedi.',
  },
  {
    id: 'y_terazi', act: 1, title: 'Tüccarın Hesabı', source: 'Terk Edilmiş Pazar, devrik bir tezgâh',
    text: 'Üç gündür kimse altın almıyor. Ekmek istiyorlar, su istiyorlar, gölge istiyorlar. Altın elimizi yakıyor. Ben de artık dokunamıyorum. Terazinin iki kefesi de boş; ikisi de aşağı iniyor.',
  },
  {
    id: 'y_nobet', act: 1, title: 'Son Nöbet Emri', source: 'Bir iskeletin göğüs zırhına kazınmış',
    text: 'Nöbet devredilene dek yerinizden ayrılmayın. İmza: Komutan. Altına başka bir el eklemiş: Devralacak kimse kalmadı. Kalıyoruz.',
  },
  // Perde II — Derinlikler: "Neden hâlâ kimse çıkmadı?"
  {
    id: 'd_ag', act: 2, title: 'Karantina Çizimi', source: 'Selvira\'nın mimar masası',
    text: 'Yedi kapı, yedi kilit. Biri açılırsa ötekiler kapanır. Bu yanını Karanmir\'e göstermedim; o ateşe bakıyor, ben aşağıdan sızan şeye. Keşke haksız çıksam.',
  },
  {
    id: 'd_kutuphane', act: 2, title: 'Ödünç Kayıtları', source: 'Yıkık Kütüphane, kâtibin defteri',
    text: 'Kral aynı kitabı kırk gün üst üste aldı. Her sabah iade etti, her akşam yeniden istedi. Kırk birinci gün geri getirmedi. Defterin kenarına yazdım: "Ödünç süresi: sonsuz."',
  },
  {
    id: 'd_heykel', act: 2, title: 'Bahçıvanın Notu', source: 'Taş Bahçeler, bir heykelin avucunda',
    text: 'Taşlaşan çiçekleri sulamaya devam ediyorum. Belki bir gün geri dönerler. Muhafız beni de taşa çevirebilirdi; çevirmedi. "Sen kaçmıyorsun" dedi. Haklıydı. Nereye kaçayım?',
  },
  {
    id: 'd_magara', act: 2, title: 'Madencinin Kazıması', source: 'Kristal mağarasının duvarı',
    text: 'Kristaller şarkı söylüyor. Ateş yaklaştıkça sesleri tizleşiyor. Ustabaşı "kazmaya devam" diyor. Ben duydum: kristaller ağlamıyor, uyarıyor. Dün kapı bekçisi bize ekmek getirdi; elleri yanmıyordu. Ateş-demirine dokunan el yanmazmış.',
  },
  {
    id: 'd_muhur', act: 2, title: 'Yedinci Kapının Mührü', source: 'Derinliklerin son kapısı',
    text: 'Bu kapıyı yukarıdakileri korumak için kapattım. Yukarıdakiler artık yok. Kapı hâlâ kapalı. Belki koruduğum hiçbir zaman onlar değildi. İmza: S.',
  },
  // Perde III — Ateşin Kalbi: "Kral canavar mı, yoksa kilit mi?"
  {
    id: 'a_ayin', act: 3, title: 'Ayinin Son Satırı', source: 'Lav Nehirleri, yanmayan bir parşömen',
    text: 'Taşıyıcı ateşi kendi canıyla besler. Ateş sönmez, taşıyıcı ölmez. Taşıyıcı düşerse ateş ya söner ya taşar. Bu üç cümleyi okuyan herkes ayini bırakır. Karanmir üçüncüyü okudu ve devam etti.',
  },
  {
    id: 'a_rahip', act: 3, title: 'Reddedilen Dilekçe', source: 'Ruhlar Tapınağı, sunağın altında',
    text: 'Biz yedi rahip, yükün bir parçasını taşımayı diliyoruz. Cevap: Hayır. Bölünen ateş, bölünen şehir demektir. Siz dua edin; yakılacak olan benim. İmza: K.',
  },
  {
    id: 'a_kor', act: 3, title: 'Kor Ustasının Uyarısı', source: 'Kor bacalarının dibinde',
    text: 'Bacaları kapatmak ateşi boğmaz, yalnızca yönünü değiştirir. Her kapattığımız baca, taht salonuna giden sıcağı artırıyor. Kral bunu biliyor. Yine de "Kapatın" diyor. Bütün sıcak bana gelsin diye.',
  },
  {
    id: 'a_tac', act: 3, title: 'Tacın İç Yüzü', source: 'Taht salonunun önünde, erimiş bir taç',
    text: 'Tacın içine kazınmış küçük harfler: "Kral şehrine hizmet eder, şehir krala değil." Altı yüz yıl önce taç giyme gününde okunmuş. Taç erimiş. Harfler erimemiş.',
  },
  {
    id: 'a_devir', act: 3, title: 'Devir Teslim', source: 'Bir kapı defterinden koparılmış son yaprak',
    text: 'Bu sayfayı bulduysan aşağı iniyorsun demektir. İyi. Sürgüleri altı yüz yıl önce ben çektim; geçen hafta ben açtım. Ateşi almaya değil, bölüşmeye gel. Kral bir canavar değil, bir kilit. Anahtar artık sende.',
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
    2: 'Bahçem seni de tutar. Acıtmaz, söz veriyorum.',
  },
  boss_flame_knight: {
    1: 'Babamı ben kurtaracaktım. Ateş beni istemedi.',
    2: 'Zırhımın içi boş, yeminim dolu!',
  },
  boss_goblin_king: {
    1: 'Çocuklar! Vergi günü!',
  },
  boss_hag: {
    1: 'Falına baktım: yerinde duran ölür.',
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
 * Kadim'in kökü: zindanın en eski yerleri, ateşin kendini hatırladığı biçimde.
 */
export const ABYSS_FLOOR_LORE: Readonly<Record<number, FloorLore>> = {
  16: { name: 'Kök Mağarası', lore: 'Karanmir\'in tahtının altında bir kapı vardı. Açıldı.', reveal: 'Duvarlar sıcak; taşın içinde bir nabız atıyor.', icon: '🕳️' },
  17: { name: 'Mühürlü Bahçe', lore: 'Miran\'ın bahçesinin aslı. Heykeller burada daha eski.', reveal: 'Mühürler kırılmış: biri ya da bir şey buradan çıkmış.', icon: '🗿' },
  18: { name: 'Kor Damarı', lore: 'Ateş-i Kadim\'in şehre yükselmeden önce aktığı yatak.', reveal: 'Kael\'in zırhı buradan dövülmüş.', icon: '🔥' },
  19: { name: 'Küllerin Sessizliği', lore: 'Burada ses yanıyor. Söylenen her söz kor olup yere düşüyor.', reveal: 'Vorag\'ın küllerinin geldiği yer burası.', icon: '🌫️' },
  20: { name: 'Ateş-i Kadim\'in Kalbi', lore: 'Ateşin kendisi. Karanmir onu taşıdı; şimdi o seni tartıyor.', reveal: 'Söndürmek mi, taşımak mı? Önce dayanabilmelisin.', icon: '❤️‍🔥' },
};
