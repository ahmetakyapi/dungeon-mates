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
// Ateş-i Kadim sönüyordu; Karanmir onu kendine bağladı ve hâlâ yanıyor olmasının
// bedeli şehir oldu. Yani zindanın dibindeki şey bir canavar değil, altı yüz
// yıldır sönmeyi reddeden bir adam. Onu öldürmek Ateş'i söndürür — biri yerine
// geçmezse. Oyuncunun indiği şey bir infaz değil, bir devir teslim.
//
// Her katın kendi açığa çıkışı var (`reveal`), böylece inmek yalnızca zorlaşmak
// değil, öğrenmek de oluyor.
// ==========================================

import { themeFloorOf, loopOf } from './modes';

export type ActId = 1 | 2 | 3;

export type Act = {
  id: ActId;
  roman: string;
  name: string;
  /** Perdenin sorusu — oyuncunun o üç-dört katta peşinde olduğu şey. */
  question: string;
  floors: number[];
};

export const ACTS: readonly Act[] = [
  {
    id: 1, roman: 'Perde I', name: 'Yüzey',
    question: 'Bu şehre ne oldu?',
    floors: [1, 2, 3, 4],
  },
  {
    id: 2, roman: 'Perde II', name: 'Derinlikler',
    question: 'Neden hâlâ kimse çıkmadı?',
    floors: [5, 6, 7],
  },
  {
    id: 3, roman: 'Perde III', name: 'Ateşin Kalbi',
    question: 'Kral canavar mı, yoksa kilit mi?',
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
    reveal: 'Son döküm bir silah değildi. Bir zincirdi ve bir insanın bileğine göre ölçülmüştü.',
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
    lore: 'Zephara\'nın bütün bilgisi buradaydı. Şimdi sayfaları yalnızca hayaletler çeviriyor.',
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
    lore: 'Sıcaklık dayanılmaz. Magmanın arasından tek bir yol geçiyor.',
    reveal: 'Bu lav yerin altından gelmiyor. Yukarıdan, taht salonundan akıyor. Ateş-i Kadim hâlâ yanıyor ve taşıyanı da yakıyor.',
    icon: '🌋',
  },
  9: {
    name: 'Ruhlar Tapınağı',
    lore: 'Dualar lanete dönmüş. Rahiplerin ruhları huzur arıyor ve bulamıyor.',
    reveal: 'Rahipler krala dua etmiyordu. Onun yerine geçmeye gönüllü olmuşlardı ve reddedildiler. Karanmir yükü kimseyle paylaşmadı.',
    icon: '⛩️',
  },
  10: {
    name: 'Taht Salonu',
    lore: 'Karanmir burada bekliyor. Altı yüz yıldır, her saniyeyi hatırlayarak.',
    reveal: 'Ateş sende. Karanmir\'in bıraktığı yerden yanıyor. Şimdi soru şu: yukarı çıkarken onu yanında mı taşıyacaksın, yoksa arkanda mı bırakacaksın?',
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
    name: 'Demirci Koruyucu', title: 'Son Dökümün Bekçisi', floor: 3,
    intro: [
      'Ocak bir kez daha kızarıyor.',
      '"Zinciri ben döktüm. Kimsenin kırmasına izin veremem."',
    ],
    fall: 'Çekiç yere düşüyor. Altı yüz yıl sonra, ilk defa sessizlik.',
  },
  boss_spider_queen: {
    name: 'Selvira', title: 'Dokuyucu, Karantinanın Bekçisi', floor: 5,
    intro: [
      'Ağlar geriliyor. Karanlıkta sekiz göz açılıyor.',
      '"Geri dön. Yalvarıyorum. Aşağısı yukarıya bulaşmasın diye buradayım."',
    ],
    fall: '"Kapıyı... kapatın arkanızdan." Ağlar gevşiyor. Karantina bozuldu.',
  },
  boss_stone_warden: {
    name: 'Taş Muhafız', title: 'Bahçenin Merhameti', floor: 7,
    intro: [
      'Bahçe kıpırdıyor. Heykel değil, muhafız.',
      '"Onları ben taşlaştırdım. Yayılmasınlar diye. Sen de kaçmaya çalışacak mısın?"',
    ],
    fall: 'Taş çatlıyor. Altından çıkan şey bir canavar değil, yorgun bir yüz.',
  },
  boss_flame_knight: {
    name: 'Alev Şövalyesi', title: 'Ateşin Son Muhafızı', floor: 8,
    intro: [
      'Lav yarılıyor. İçinden zırhlı bir siluet yükseliyor.',
      '"Bu ısıyı taşımayı ben bile beceremedim. Sen mi başaracaksın?"',
    ],
    fall: 'Zırh soğuyor. İçi boş. Yıllardır boşmuş.',
  },
  boss_demon: {
    name: 'Karanmir', title: 'Zephara\'nın Son Kralı', floor: 10,
    intro: [
      'Taht salonu ısınıyor. Işık tahttan değil, üzerinde oturandan geliyor.',
      '"Beni öldürmeye geldin. Anlıyorum. Ben de bir zamanlar bunun çözüm olduğunu sanmıştım."',
      '"Ateş sönüyordu. Onu kendime bağladım. Şehir bedeli oldu."',
      '"Şimdi göster bana: sen daha iyi bir taşıyıcı mısın?"',
    ],
    fall: 'Karanmir dizlerinin üstüne çöküyor. Yüzünde acı yok, rahatlama var.\n"Sıra sende. Onu söndürme."',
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
    name: 'Morga Ana', title: 'Pazarın Son Falcısı', floor: 4,
    intro: [
      'Devrik tezgâhların arasında tek bir kazan hâlâ kaynıyor.',
      '"Falına baktım. Aşağı iniyorsun. Hepsi indi. Hiçbiri dinlemedi."',
    ],
    fall: '"Bu sefer... yanılmış olayım." Kazan soğuyor.',
    note: 'Ateş-i Kadim\'in söneceğini ilk o gördü. Kimse inanmadı; o da pazardan hiç ayrılmadı.',
  },
  boss_spriggan: {
    name: 'Kirli Filiz', title: 'Sayfaları Saran Kök', floor: 6,
    intro: [
      'Raflar kıpırdıyor. Kitapların arasından yeşil bir alev sızıyor.',
      '"Burada her şey çürüdü. Ben büyüdüm. Dokunma."',
    ],
    fall: 'Kökler gevşiyor. Altlarından el değmemiş tek bir kitap çıkıyor.',
    note: 'Kütüphanenin iç bahçesindeki son filiz. Ateş\'in sızıntısıyla büyüdü; sayfaları korumak için sardı.',
  },
  boss_cinder_dragon: {
    name: 'Azhar', title: 'Kül Ejderi', floor: 9,
    intro: [
      'Tapınağın kubbesi çatlıyor. Küllerin içinde bir çift göz yanıyor.',
      '"Rahipler bana dua etti. Ben de onlara cevap verdim."',
    ],
    fall: 'Azhar\'ın nefesi sönüyor. Külleri, altı yüz yıllık duaların üstüne yağıyor.',
    note: 'Rahiplerin Ateş-i Kadim\'e adadığı dualardan doğdu. Tapınağı yakan o değil; onu ayakta tutan o.',
  },
};

/** Herhangi bir boss'un anlatısı: hikâye boss'u ya da Bekçi. */
export function bossLore(type: string): BossLore | undefined {
  return BOSS_LORE[type] ?? MINI_BOSS_LORE[type];
}

/** Açılış anlatısı. Her satır kendi sahnesi. */
export const PROLOGUE: readonly string[] = [
  'Ateş-i Kadim altı yüz yıl Zephara\'yı ısıttı.',
  'Sonra sönmeye başladı.',
  '"Hesaplarım doğru. İki yüz yıl içinde bu şehir karanlığa gömülecek."',
  'Kral Karanmir sönmesine izin vermedi. Ateşi kendine bağladı.',
  'Ateş yanmaya devam etti. Bedelini şehir ödedi.',
  'Zephara uyandığında halkı artık insan değildi, kralı da ne diriydi ne ölü.',
  'Kapılar içeriden sürgülendi.',
  'Altı yüz yıl kimse inmedi. Bugüne kadar.',
];

/**
 * Oyuncunun neden indiği.
 *
 * Bir bahane değil, bir bağ: dört sınıf da mührü atanların soyundan geliyor ve
 * Ateş yalnızca onlara sesleniyor. Aşağıya inmelerinin sebebi cesaret değil,
 * duyabiliyor olmaları.
 */
export const CALLING: readonly string[] = [
  'Sen kapıları mühürleyenlerin soyundansın.',
  'Ateş, üzerinde işareti olanlara seslenir. Altı yüz yıldır sessizdi.',
  'Geçen hafta yeniden başladı.',
];

/** Zafer sonrası kapanış — soruyu açık bırakır. */
export const EPILOGUE: readonly string[] = [
  'Karanmir düştü. Ateş sönmedi.',
  'Şimdi sende yanıyor: sıcak, ağır ve sabırsız.',
  'Yukarı çıkan merdiven altı yüz yıldır ilk kez boş.',
  'Onu ne yapacağın sana kalmış.',
];

/** Tüccar Arin'in perde perde değişen tavrı. */
export const MERCHANT_LINES: Readonly<Record<ActId, string>> = {
  1: 'Yukarıdan gelen ilk müşterim. Altının varsa, Zephara\'nın kalıntılarından bir şeyler bulurum.',
  2: 'Selvira\'yı geçtiniz demek. O hattı ben de aşamamıştım. Aşağısı artık sizin sorununuz.',
  3: 'Bu kadar aşağı inen olmamıştı. Alabildiğinizi alın; geri dönerseniz anlatırsınız.',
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
    text: 'Bugün kapıları kapatma emri geldi. İçeriden. "Kimse çıkmayacak" dediler, "ateş dinene kadar." Sordum: hangi ateş? Kimse cevap vermedi. Sürgüleri ben çektim.',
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
    text: 'Kristaller şarkı söylüyor. Ateş yaklaştıkça sesleri tizleşiyor. Ustabaşı "kazmaya devam" diyor. Ben duydum: kristaller ağlamıyor, uyarıyor. Yukarı çıkan merdiveni yıktılar dün gece.',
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
    id: 'a_devir', act: 3, title: 'Devir Teslim', source: 'Kimin yazdığı belli değil',
    text: 'Bu sayfayı bulan biri aşağıya iniyor demektir. İyi. Biri gelmeliydi. Ateşi almaya değil, taşımaya. Kral bir canavar değil. Bir kilit. Anahtar artık sende.',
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
 * Çaresizlik: her boss'un canının son diliminde söylediği tek satır
 * (shared/bosses.ts → BOSS_PHASE_LINES son faza buradan bağlanır).
 */
export const BOSS_LAST_STAND_LINES: Readonly<Record<string, string>> = {
  boss_forge_guardian: 'Ocak sönmeyecek! Son dökümü sizinle yapacağım!',
  boss_spider_queen: 'Yumurtalarım... ağlarım... hepsi benimle yanacak!',
  boss_stone_warden: 'Bahçe çöküyor. Altında kalan kalır.',
  boss_flame_knight: 'Zırh eriyor. Ateş kalıyor. Söndüremezsiniz!',
  boss_demon: 'Ateş-i Kadim beni bırakmıyor... O zaman hepimiz yanarız!',
  boss_goblin_king: 'Son yağma! Kim kaparsa onun!',
  boss_hag: 'Kazan taşıyor, çocuklar. Kaçın bakalım!',
  boss_spriggan: 'Dikenlerim taç olsun! Bahçe benimle ölmez!',
  boss_cinder_dragon: 'Gök benim! Gök yanıyor!',
};

/**
 * Derin Zindan: Karanmir düştükten sonra açılan beş kat (16-20). Ateş-i
 * Kadim'in kökü: zindanın en eski yerleri, Ateş'in kendini hatırladığı biçimde.
 */
export const ABYSS_FLOOR_LORE: Readonly<Record<number, FloorLore>> = {
  16: { name: 'Kök Mağarası', lore: 'Karanmir\'in tahtının altında bir kapı vardı. Açıldı.', reveal: 'Duvarlar sıcak; taşın içinde bir nabız atıyor.', icon: '🕳️' },
  17: { name: 'Mühürlü Bahçe', lore: 'Taş Muhafız\'ın bahçesinin aslı. Heykeller burada daha eski.', reveal: 'Mühürler kırılmış: biri ya da bir şey buradan çıkmış.', icon: '🗿' },
  18: { name: 'Kor Damarı', lore: 'Ateş-i Kadim\'in yeryüzüne çıkmadan önce aktığı yatak.', reveal: 'Alev Şövalyesi\'nin zırhı buradan dövülmüş.', icon: '🔥' },
  19: { name: 'Küllerin Sessizliği', lore: 'Burada ses yanıyor. Konuşulan her söz kor olup düşüyor.', reveal: 'Azhar\'ın küllerinin geldiği yer burası.', icon: '🌫️' },
  20: { name: 'Ateş-i Kadim\'in Kalbi', lore: 'Ateş\'in kendisi. Karanmir onu taşıdı, şimdi o seni tartıyor.', reveal: 'Söndürmek mi, taşımak mı? Önce dayanman lazım.', icon: '❤️‍🔥' },
};
