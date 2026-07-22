const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

const FAQS = [
  // ─── ÁLTALÁNOS / REGISZTRÁCIÓ ───────────────────────────────────────────────
  {
    id: 'faq-reg-1',
    kerdes: 'Hogyan tudok regisztrálni?',
    valasz: 'A kezdőoldalon kattintson az "Ingyenes próba" gombra. Adja meg az e-mail-címét és jelszavát, majd erősítse meg az e-mailben kapott linket. Regisztráció után 30 napos próbaidő indul automatikusan.',
    sorrend: 0,
  },
  {
    id: 'faq-reg-2',
    kerdes: 'Hogyan tudok belépni a rendszerbe?',
    valasz: 'A /login oldalon adja meg az e-mail-címét és jelszavát. Ha elfelejtette a jelszavát, kattintson az "Elfelejtett jelszó" linkre, és e-mailben kap visszaállítási linket.',
    sorrend: 1,
  },
  {
    id: 'faq-reg-3',
    kerdes: 'Mi a teendő, ha elfelejtettük a jelszót?',
    valasz: 'A bejelentkező oldalon kattintson az "Elfelejtett jelszó" linkre. Adja meg a regisztrált e-mail-címét; kap egy visszaállítási linket, ami 1 óráig érvényes.',
    sorrend: 2,
  },
  {
    id: 'faq-reg-4',
    kerdes: 'Megerősítő e-mailt vártam, de nem érkezett meg. Mit tegyek?',
    valasz: 'Ellenőrizze a spam / levélszemét mappát. Ha ott sincs, lépjen be a /login oldalra — ha a fiók még nincs megerősítve, ott újra kérheti a megerősítő e-mailt.',
    sorrend: 3,
  },

  // ─── DASHBOARD ──────────────────────────────────────────────────────────────
  {
    id: 'faq-dash-1',
    kerdes: 'Mit látok a Dashboard főoldalon?',
    valasz: 'A főoldalon megjelenik az összes felvétel száma, a várakozó, kiküldött és elfogadott felvételek száma, az elmúlt 7 nap feltöltési grafikonja, és a legutóbbi 6 felvétel listája. Ha próbaidőn van, az előfizetési ajánlatot is látja.',
    sorrend: 10,
  },
  {
    id: 'faq-dash-2',
    kerdes: 'Mit jelent az onboarding checklist a dashboardon?',
    valasz: 'Az onboarding checklist négy lépést mutat: profil kitöltése, első felvétel rögzítése, időpontfoglalás beállítása, előfizetés aktiválása. Minden lépésnél látja, hogy kész-e. Ha mindet teljesítette, a lista eltűnik.',
    sorrend: 11,
  },

  // ─── VIDEOCHECK ─────────────────────────────────────────────────────────────
  {
    id: 'faq-vc-1',
    kerdes: 'Mi az a VideoCheck?',
    valasz: 'A VideoCheck a rendszer fő funkciója: videóval dokumentált járműátvétel. Rögzíti az autó állapotát (rendszám, ügyfél, videók, fényképek, checklist, megjegyzés), majd elküldheti az ügyfélnek jóváhagyásra.',
    sorrend: 20,
  },
  {
    id: 'faq-vc-2',
    kerdes: 'Hogyan rögzítek új VideoCheck felvételt?',
    valasz: 'Kattintson a "Videók" menüre, majd az "Új felvétel" gombra. Adja meg a rendszámot, az ügyfél adatait és a kategóriát (külső, belső, motor, alváz stb.). Töltse fel a videókat és fényképeket, töltse ki a checklistet, majd mentse. A felvétel "Új" státusszal kerül a rendszerbe.',
    sorrend: 21,
  },
  {
    id: 'faq-vc-3',
    kerdes: 'Milyen fájlokat tölthetők fel a felvételhez?',
    valasz: 'Videók (MP4, MOV, AVI) és képek (JPEG, PNG, WebP) tölthetők fel. A tárhelykorlát csomagtól függ: Starter 10 GB, Pro 50 GB, Enterprise korlátlan.',
    sorrend: 22,
  },
  {
    id: 'faq-vc-4',
    kerdes: 'Mik a VideoCheck státuszok és mit jelentenek?',
    valasz: 'Új: éppen rögzítve, még nem küldték ki. Elemzett: átnézve, várakozik a kiküldésre. Kiküldve: az ügyfél megkapta az értesítőt. Elfogadva: az ügyfél jóváhagyta. Elutasítva: az ügyfél visszautasította.',
    sorrend: 23,
  },
  {
    id: 'faq-vc-5',
    kerdes: 'Hogyan küldöm ki a felvételt az ügyfélnek?',
    valasz: 'Nyissa meg a felvétel részletoldalát, és kattintson a "Kiküldés" gombra. Az ügyfél e-mailben kap egy egyedi linket, ahol megtekintheti a videókat, képeket és a checklistet, és jóváhagyhatja vagy visszautasíthatja.',
    sorrend: 24,
  },
  {
    id: 'faq-vc-6',
    kerdes: 'Hogyan szűrhetek a felvételek között?',
    valasz: 'A VideoCheck listában szűrhet státusz (összes, új, elemzett, kiküldve, elfogadva, elutasítva) és kategória (külső, belső, motor, alváz, egyéb) szerint. Szabad szavas kereséssel rendszámra és ügyfélnévre is kereshet.',
    sorrend: 25,
  },
  {
    id: 'faq-vc-7',
    kerdes: 'Mi az a checklist a felvételben?',
    valasz: 'A checklist egy karbantartási ellenőrzőlista, amellyel tételesen rögzítheti a jármű állapotát. Ha Pro vagy Enterprise csomagja van, checklist sablonokat is létrehozhat a beállításokban, amelyeket gyorsan betölthet új felvételeknél.',
    sorrend: 26,
  },
  {
    id: 'faq-vc-8',
    kerdes: 'Hány videót tölthetek fel havonta?',
    valasz: 'Starter csomagnál 50 felvétel/hó, Pro csomagnál 200 felvétel/hó, Enterprise csomagnál korlátlan. A jelenlegi felhasználást a Beállítások oldalon, a "Felhasználás" szekcióban ellenőrizheti.',
    sorrend: 27,
  },

  // ─── ÜGYFELEK (CRM) ─────────────────────────────────────────────────────────
  {
    id: 'faq-crm-1',
    kerdes: 'Hogyan működik az ügyfél-nyilvántartás (CRM)?',
    valasz: 'Az Ügyfelek oldal automatikusan összesíti a felvételekből kinyert ügyfél-adatokat: ügyfélnév, e-mail, az összes rendszám és felvételszám. Külön adatfelvitelt nem igényel — minden felvételkor automatikusan frissül.',
    sorrend: 30,
  },
  {
    id: 'faq-crm-2',
    kerdes: 'Hogyan kereshetek ügyfelet?',
    valasz: 'Az Ügyfelek oldalon szabad szavas keresővel kereshet ügyfélnévre. A lista megmutatja az ügyfél összes felvételét és az utolsó rendszámot.',
    sorrend: 31,
  },

  // ─── IDŐPONTOK ──────────────────────────────────────────────────────────────
  {
    id: 'faq-apt-1',
    kerdes: 'Hogyan működik az időpontfoglalás?',
    valasz: 'Az Időpontok menüben naptár nézetben kezelheti az időpontokat. Létrehozhat új időpontot (ügyfélnév, rendszám, dátum, időtartam, lift), és az ügyfelek is foglalhatnak nyilvános linken keresztül.',
    sorrend: 40,
  },
  {
    id: 'faq-apt-2',
    kerdes: 'Hogyan osztom meg az időpontfoglaló linket az ügyfelekkel?',
    valasz: 'Az Időpontok oldalon, a "Nyilvános foglalási link" szekcióban másolhatja ki a linket, amit elküldhet ügyfeleknek. Ezen az oldalon az ügyfél maga tud időpontot foglalni.',
    sorrend: 41,
  },
  {
    id: 'faq-apt-3',
    kerdes: 'Kapnak emlékeztetőt az ügyfelek az időpontról?',
    valasz: 'Igen. A rendszer automatikusan e-mail emlékeztetőt küld az ügyfeleknek 2 nappal a foglalt időpont előtt (ha az ügyfél e-mail-cím meg van adva).',
    sorrend: 42,
  },
  {
    id: 'faq-apt-4',
    kerdes: 'Mit jelent a lift kiválasztása az időpontnál?',
    valasz: 'Ha több emelőt (liftet) üzemeltet, megadhatja, melyik lifthez tartozik az időpont. Így elkerülhetők az ütközések és követhető, melyik lift mikor foglalt.',
    sorrend: 43,
  },
  {
    id: 'faq-apt-5',
    kerdes: 'Hogyan állíthatom be a munkarendet (nyitvatartást)?',
    valasz: 'Az Időpontok / Munkarend almenüben naponként megadhatja, melyik napokon és milyen időközökben lehet foglalni. Ez szabályozza az ügyfél által elérhető foglalható időpontokat.',
    sorrend: 44,
  },

  // ─── ÁRAJÁNLATOK ────────────────────────────────────────────────────────────
  {
    id: 'faq-aj-1',
    kerdes: 'Hogyan hozok létre árajánlatot?',
    valasz: 'Az Árajánlatok menüben kattintson az "Új ajánlat" gombra. Adja meg az ügyfél adatait, a tételeket (munka, alkatrész, ár, ÁFA), majd mentse. Az ajánlatot e-mailben vagy SMS-ben küldheti el az ügyfélnek.',
    sorrend: 50,
  },
  {
    id: 'faq-aj-2',
    kerdes: 'Milyen státuszai vannak az árajánlatoknak?',
    valasz: 'Vázlat: még nem küldték el. Kiküldve: az ügyfél megkapta. Elfogadva: az ügyfél jóváhagyta. Elutasítva: az ügyfél visszautasította. Lejárt: érvényességi idő lejárt.',
    sorrend: 51,
  },
  {
    id: 'faq-aj-3',
    kerdes: 'Hogyan küldök SMS-t az ajánlathoz?',
    valasz: 'Ha Pro vagy Enterprise csomaga van és az SMS funkció aktív, az ajánlat részletoldalán elérhető az SMS küldés gomb. Az ügyfél egy jóváhagyó linket kap SMS-ben.',
    sorrend: 52,
  },

  // ─── SZÁMLÁK ────────────────────────────────────────────────────────────────
  {
    id: 'faq-szamla-1',
    kerdes: 'Hogyan állítok ki számlát?',
    valasz: 'A Számlák menüben kattintson az "Új számla" gombra. Adja meg az ügyfél adatait, a tételeket (megnevezés, mennyiség, egységár, ÁFA-kulcs), majd állítsa ki. A rendszer automatikusan kiszámítja a nettó és bruttó összeget.',
    sorrend: 60,
  },
  {
    id: 'faq-szamla-2',
    kerdes: 'Milyen számla-státuszok léteznek?',
    valasz: 'Piszkozat: még nem véglegesített. Kiállítva: kész, elküldhető az ügyfélnek. Fizetve: az összeg beérkezett. Sztornózva: érvénytelenített számla.',
    sorrend: 61,
  },
  {
    id: 'faq-szamla-3',
    kerdes: 'Integrált a rendszer a Számlázz.hu-val?',
    valasz: 'Igen. A Beállítások oldalon megadhatja a Számlázz.hu API-kulcsát. Ha be van állítva, a számlák automatikusan átkerülnek a Számlázz.hu rendszerébe is.',
    sorrend: 62,
  },

  // ─── MUNKATÁRSAK ────────────────────────────────────────────────────────────
  {
    id: 'faq-mt-1',
    kerdes: 'Hogyan adok hozzá munkatársat?',
    valasz: 'A Munkatársak menüben kattintson a "Meghívó küldése" gombra. Adja meg a munkatárs e-mail-címét és szerepkörét (Mechanikus vagy Recepciós). A meghívott kap egy e-mailt, amelyen keresztül regisztrál és csatlakozik a fiókhoz.',
    sorrend: 70,
  },
  {
    id: 'faq-mt-2',
    kerdes: 'Mi a különbség a Mechanikus és a Recepciós szerepkör között?',
    valasz: 'Mechanikus: felvételeket rögzíthet és kezelheti a saját munkáit. Recepciós: időpontokat és ügyfeleket kezelhet. Mindkét szerepkör csak a saját és a tulajdonos adataihoz fér hozzá.',
    sorrend: 71,
  },
  {
    id: 'faq-mt-3',
    kerdes: 'Hány munkatársat adhatok hozzá?',
    valasz: 'Starter csomagnál 2, Pro csomagnál 5, Enterprise csomagnál korlátlan munkatárs kezelhető. A jelenlegi létszámot a Beállítások / Felhasználás szekcióban ellenőrizheti.',
    sorrend: 72,
  },
  {
    id: 'faq-mt-4',
    kerdes: 'Hogyan távolíthatok el egy munkatársat?',
    valasz: 'A Munkatársak oldalon, a munkatárs sorában kattintson az "Eltávolítás" gombra. A munkatárs elveszíti a hozzáférést, de az általa rögzített felvételek megmaradnak.',
    sorrend: 73,
  },

  // ─── ALKATRÉSZ RAKTÁR ────────────────────────────────────────────────────────
  {
    id: 'faq-alk-1',
    kerdes: 'Hogyan működik az alkatrész-nyilvántartás?',
    valasz: 'Az Alkatrészek menüben kezelheti a raktárkészletet: fel lehet venni új tételt (név, cikkszám, egységár, egység, minimum-készlet), és módosítani a készletszintet be- és kiszállítás esetén.',
    sorrend: 80,
  },
  {
    id: 'faq-alk-2',
    kerdes: 'Mi történik, ha az alkatrész eléri a minimum-készlet szintet?',
    valasz: 'A rendszer automatikusan jelzi az Alkatrészek oldalon, ha valamely tétel a megadott minimumkészlet alá esik. Ez segít időben rendelni az utánpótlást.',
    sorrend: 81,
  },
  {
    id: 'faq-alk-3',
    kerdes: 'Hogyan kereshetek alkatrészt?',
    valasz: 'Az Alkatrészek oldalon az OEM vagy cikkszám alapú keresőmező segítségével azonnal rákereshet a raktáron lévő tételekre vagy lekérheti a piaci árakat.',
    sorrend: 82,
  },

  // ─── MUNKÁK (KANBAN) ────────────────────────────────────────────────────────
  {
    id: 'faq-munk-1',
    kerdes: 'Mire való a Munkák oldal?',
    valasz: 'A Munkák oldal egy Kanban-tábla, ahol áttekinthet minden aktív felvételt állapot szerint csoportosítva. Drag-and-drop módon mozgathatja a kártyákat az oszlopok között, és innen gyorsan megnyithat bármely felvételt.',
    sorrend: 90,
  },

  // ─── STATISZTIKÁK ────────────────────────────────────────────────────────────
  {
    id: 'faq-stat-1',
    kerdes: 'Mit tartalmaz a Statisztikák oldal?',
    valasz: 'Alapstatisztikák (Starter-től): összes felvétel, havi és heti darabszám, státusz-megoszlás, elfogadási arány, legforgalmasabb autók. Haladó statisztikák (Pro/Enterprise): bevétel, időpontok száma, készlet-riasztások, felhasználónként lebontott aktivitás.',
    sorrend: 100,
  },
  {
    id: 'faq-stat-2',
    kerdes: 'Milyen bevételi adatokat látok a statisztikákban?',
    valasz: 'Pro és Enterprise csomagnál megjelenik az éves számlázott összeg (kiállított és fizetett számlák alapján), az átlagos számlánkénti érték, és a bevételi trend. Ez a Számlázz.hu-integráció nélkül is elérhető, ha a számlák a rendszeren belül készülnek.',
    sorrend: 101,
  },

  // ─── CHECKLIST SABLONOK ─────────────────────────────────────────────────────
  {
    id: 'faq-csek-1',
    kerdes: 'Hogyan hozok létre checklist sablont?',
    valasz: 'A Beállítások / Checklist sablonok fülön adhat hozzá és szerkeszthet sablonokat. Minden sablon tételek listáját tartalmazza (pl. gumiállapot, fékolaj, szűrők). Új felvételnél egy gombbal betöltheti a kívánt sablont.',
    sorrend: 110,
  },
  {
    id: 'faq-csek-2',
    kerdes: 'Melyik csomagtól érhető el a checklist sablonok funkció?',
    valasz: 'A checklist sablonok Pro és Enterprise csomagnál érhetők el. Starter csomagnál csak a beépített checklist-mezők használhatók sablon nélkül.',
    sorrend: 111,
  },

  // ─── BEÁLLÍTÁSOK ────────────────────────────────────────────────────────────
  {
    id: 'faq-beal-1',
    kerdes: 'Hogyan módosítom a profil- és vállalkozás-adatokat?',
    valasz: 'A Beállítások / Profil fülön szerkesztheti a nevét, vállalkozás nevét és telefonszámát. Az e-mail-cím módosítása jelenleg adminisztrátori segítséget igényel.',
    sorrend: 120,
  },
  {
    id: 'faq-beal-2',
    kerdes: 'Hol látom a jelenlegi előfizetési információkat?',
    valasz: 'A Beállítások oldalon a "Profil" fülön látható az aktív csomag neve, státusza, a következő számlázási dátum, a felhasználási korlátok és az aktuális felhasználás (videók, tárhely, felhasználók).',
    sorrend: 121,
  },
  {
    id: 'faq-beal-3',
    kerdes: 'Hogyan állítom be az SMS-szolgáltatást?',
    valasz: 'A Beállítások / SMS menüben adhatja meg az SMS-szolgáltató hitelesítő adatait. Az SMS funkció Pro és Enterprise csomagban érhető el.',
    sorrend: 122,
  },
  {
    id: 'faq-beal-4',
    kerdes: 'Hogyan állítom be a munkalapot (PDF sablont)?',
    valasz: 'A Beállítások / Munkalap fülön testreszabhatja a kinyomtatható munkalap sablonjának megjelenését: céglogó, fejléc, lábléc és az egyedi mezők.',
    sorrend: 123,
  },

  // ─── ELŐFIZETÉSI CSOMAGOK ────────────────────────────────────────────────────
  {
    id: 'faq-csomag-1',
    kerdes: 'Milyen előfizetési csomagok érhetők el?',
    valasz: 'Három csomag létezik. Starter (9 900 Ft/hó): VideoCheck, CRM, időpontok, 50 videó/hó, 10 GB tárhely, 2 felhasználó. Pro (19 900 Ft/hó): mindez + SMS, naptár, checklist sablonok, bevételi statisztikák, 200 videó/hó, 50 GB, 5 felhasználó. Enterprise (39 900 Ft/hó): minden + AI videóelemzés, white-label, több telephely, korlátlan minden.',
    sorrend: 130,
  },
  {
    id: 'faq-csomag-2',
    kerdes: 'Van-e kedvezmény éves előfizetésnél?',
    valasz: 'Igen. Éves előfizetésnél kb. 17% kedvezményt kap: Starter 8 250 Ft/hó, Pro 16 583 Ft/hó, Enterprise 33 250 Ft/hó számlázva.',
    sorrend: 131,
  },
  {
    id: 'faq-csomag-3',
    kerdes: 'Mi történik a próbaidőszak után?',
    valasz: 'Ha nem aktivál csomagot, a hozzáférése megszűnik. Az adatai 30 napig megmaradnak. Bármikor visszaaktiválhat egy csomag kiválasztásával.',
    sorrend: 132,
  },
  {
    id: 'faq-csomag-4',
    kerdes: 'Bármikor lemondhatom az előfizetést?',
    valasz: 'Igen, bármikor lemondható. A meglévő számlázási időszak végéig megmarad a hozzáférés, utána nem keletkezik további díj.',
    sorrend: 133,
  },
  {
    id: 'faq-csomag-5',
    kerdes: 'Hogyan válthatok magasabb vagy alacsonyabb csomagra?',
    valasz: 'A Beállítások oldalon kattintson a "Csomagváltás" gombra, vagy menjen a Csomagok oldalra. Felváltásnál azonnal, arányos számlázással vált. Leváltásnál a ciklus végén lép érvénybe az új csomag.',
    sorrend: 134,
  },
  {
    id: 'faq-csomag-6',
    kerdes: 'Milyen fizetési módok elfogadottak?',
    valasz: 'Bankkártya (Visa, Mastercard, Amex) és SEPA átutalás a Stripe-on keresztül, illetve OTP Bank SimplePay bankkártyás fizetés. A fizetés biztonságos, kártyaadatok a rendszerben nem tárolódnak.',
    sorrend: 135,
  },

  // ─── MOBIL APP ──────────────────────────────────────────────────────────────
  {
    id: 'faq-mobil-1',
    kerdes: 'Van mobilalkalmazás?',
    valasz: 'Igen. Android telefonra és tabletre letölthető az alkalmazás. A Dashboard felső sávjában a QR-kód ikonra kattintva QR-kódot kap a letöltéshez, vagy mobilon közvetlenül letöltheti az APK fájlt.',
    sorrend: 140,
  },
  {
    id: 'faq-mobil-2',
    kerdes: 'Hogyan töltöm le a mobilalkalmazást?',
    valasz: 'A dashboardon kattintson a QR-kód ikonra a felső sávban. Asztali gépen szkennelni tudja a QR-kódot, mobilon közvetlenül letölti az APK fájlt. Az /app-letoltes oldalon is megtalálja a letöltési lehetőséget.',
    sorrend: 141,
  },
  {
    id: 'faq-mobil-3',
    kerdes: 'A mobilapp elérhető iOS-re is?',
    valasz: 'Jelenleg csak Android rendszerre érhető el az alkalmazás. iOS-re tervezett fejlesztés folyamatban van.',
    sorrend: 142,
  },

  // ─── ADATBIZTONSÁG / ADATVÉDELEM ────────────────────────────────────────────
  {
    id: 'faq-adv-1',
    kerdes: 'Hol tárolódnak az adatok és videók?',
    valasz: 'A videók és fényképek Cloudflare R2 felhőtárhelyen tárolódnak, az adatok biztonságos európai adatközpontban. A letöltési linkek időkorlátozottak és egyedi hozzáférési jogokhoz kötöttek.',
    sorrend: 150,
  },
  {
    id: 'faq-adv-2',
    kerdes: 'Törli-e a rendszer a régi adatokat?',
    valasz: 'A rendszer 30 naponként törli a lejárt megosztási linkeket és az inaktív fiókokhoz kapcsolódó ideiglenes adatokat. Az aktív fiókok adatait nem törli.',
    sorrend: 151,
  },
  {
    id: 'faq-adv-3',
    kerdes: 'Hozzáférhetnek a munkatársak az összes adathoz?',
    valasz: 'Nem. A munkatársak (Mechanikus, Recepciós) csak a saját felvételeikhez és a szerviz közös adataihoz férnek hozzá. Más szervizek adatait nem látják.',
    sorrend: 152,
  },

  // ─── TECHNIKAI / HIBAELHÁRÍTÁS ──────────────────────────────────────────────
  {
    id: 'faq-tech-1',
    kerdes: 'Nem sikerül feltölteni a videót. Mi lehet a probléma?',
    valasz: 'Ellenőrizze a fájl méretét és formátumát (MP4, MOV, AVI támogatott). Ha a tárhelykorlátot elérte, a Beállítások oldalon ellenőrizheti a felhasználást. Nagy fájloknál ellenőrizze az internetkapcsolat stabilitását.',
    sorrend: 160,
  },
  {
    id: 'faq-tech-2',
    kerdes: 'Az ügyfél nem kapta meg a VideoCheck értesítő e-mailt. Mi a teendő?',
    valasz: 'Ellenőrizze, hogy az ügyfél e-mail-címe helyesen van megadva a felvételnél. Az ügyfélnek érdemes a spam / levélszemét mappát is ellenőrizni. Ha még mindig nem érkezett meg, lépjen kapcsolatba az ügyfélszolgálattal.',
    sorrend: 161,
  },
  {
    id: 'faq-tech-3',
    kerdes: 'Hogyan léphetek kapcsolatba az ügyfélszolgálattal?',
    valasz: 'E-mailben: info@szerviz.hu. A dashboardon belül a Support chattel is feltehet kérdéseket, amelyeket az AI asszisztens vagy egy munkatársunk válaszol meg.',
    sorrend: 162,
  },
  {
    id: 'faq-tech-4',
    kerdes: 'Miért kaptam "Korlát elérve" hibaüzenetet?',
    valasz: 'A csomag által biztosított videó-, tárhely- vagy felhasználói korlátot elérte. Magasabb csomagra váltva azonnal feloldódik a korlát. Az aktuális felhasználást a Beállítások oldalon ellenőrizheti.',
    sorrend: 163,
  },
]

async function main() {
  console.log(`${FAQS.length} FAQ feltöltése (upsert)...`)
  for (const faq of FAQS) {
    await prisma.faq.upsert({ where: { id: faq.id }, update: { kerdes: faq.kerdes, valasz: faq.valasz, sorrend: faq.sorrend }, create: faq })
  }
  const total = await prisma.faq.count()
  console.log(`Kész. Összesen ${total} FAQ az adatbázisban.`)
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
