# Pislák

Online kooperatív puzzle-platformer 2–6 játékosnak, böngészőben. Kis lámpások visznek
parazsat a kialudt világítótoronyhoz. 78 pálya van tizenhárom világban,
6–10 fejezettel. Van egyszemélyes mód is, 48 saját pályával. A fejezetek végén mécses az ellenőrzőpont. A tornyok magassága a létszámhoz igazodik.

## Indítás

```sh
npm install
npm start        # http://localhost:3000, a PORT változóval átállítható
npm test         # robotok végigjátsszák az összes pályát
node test/make-solutions.js   # egyszemélyes pálya módosítása után
```

Egyedül is kipróbálható: a lobbiban hozzáadható egy második játékos ugyanarra a billentyűzetre.

## Irányítás

| | Mozgás, ugrás | Felvillanás | Vissza a mécseshez |
|---|---|---|---|
| 1. játékos | A D W / szóköz (egyedül a nyilak is) | E | R |
| 2. játékos ugyanazon a gépen | nyilak | . | - |

Ha a két játékos túl messze kerül egymástól, a képernyő kettéválik.

## GitHubról, telepítés és szerver nélkül

<https://kosztelp.github.io/pico_park/> – egyedül, ketten egy gépen, vagy szobában a barátokkal.
A szobát a házigazda böngészője futtatja (`public/net.js`), a többiek WebRTC-n, közvetlenül hozzá kapcsolódnak; a két fél a PeerJS
ingyenes, nyilvános párosítóján át talál egymásra. A szoba addig él, amíg a házigazda lapja nyitva van. Frissítés után ugyanazzal
a kóddal újranyílik, de a futó pálya elölről indul. Ha egy hálózat tiltja a közvetlen kapcsolatot, marad az `Inditas.bat` (lásd lent).
Bekapcsolása: Settings → Pages → Deploy from a branch → az ág és a `/ (root)` mappa.

## Kontrollerek

A „Telefon vagy kontroller csatlakoztatása” gomb QR-kódot mutat: a beolvasó telefon kontrollerré válik.
USB-s és Bluetooth-kontroller is használható (ugrás A, trükk X, vissza a mécseshez Select).
QR-kód helyett a kód be is írható: a telefonon a játék Kontroller menüjében az 5 jeles kód a géphez, a 4 betűs szobakód az online szobához visz. iPhone-on így lesz
teljes képernyős a kontroller: a játékot a főképernyőre kell tenni, az ikonról indítani, és ott beírni a kódot (megjegyzi). A véletlen nagyítást a `public/view.js` fogja le.
A telefon közvetlenül (WebRTC) küldi a gombokat, a két eszköz a PeerJS ingyenes, nyilvános szolgáltatásán át talál egymásra.

## Egymás ellen

Négy rövid játék arénákban (`public/shared/versus.js`): Parázslopás, Forró parázs, Ki marad fent? és Verseny, vagy vegyesen. Ketten egy gépen vagy
szobában 2–6 játékossal; aki előbb nyer 3 kört, az a bajnok. A felvillanás gombja itt lök. A versenypálya minden alkalommal más sorrendben áll össze.

## Kinézet és emote-ok

A csillagokért színek, kalapok és fénycsóvák nyílnak meg a „Lámpásom” menüben (`public/look.js`). Emote: a mosolygós ikon vagy a Q, közvetlenül az 1–8 billentyű
(2. játékosnak a számbillentyűzet), kontrolleren LB és RB.

## Beállítások

A főmenüből és a szünetből is nyílik: a zene és a hangok ereje külön állítható, a képrázkódás és a részletes látvány kikapcsolható.
A zenét a böngésző állítja elő (`public/audio.js`, világonként a `TUNES` táblából), nincs hozzá hangfájl. Ha a gép nem bírja, a játék magától kisebb felbontásra vált.

A menükben a nyilak és a kontroller is léptet: A kiválaszt, B vissza.

## Szünet

A jobb felső ikon, a P billentyű vagy a kontroller Start gombja. Szobában mindenkinél megáll a játék, és bármelyik játékos folytathatja.

## Teljes képernyő

A teljes képernyő ikonja a menük jobb felső sarkában és játék közben is ott van, gépen az F billentyű is ezt kapcsolja. Ahol a böngésző nem tudja (iPhone), ott az ikon nem látszik; ott a játékot a főképernyőre kell tenni (Megosztás → Főképernyőhöz adás), és onnan indítani. Álló telefonon a „Játék elforgatva” gomb a képet fordítja el, így bekapcsolt elforgatászárral is lehet játszani.

## Telefonon

Nyisd meg a megosztott linket, vagy olvasd be a lobbiban lévő QR-kódot. Joystick és gombok jelennek meg
(a joystick nyilakra cserélhető). Játszani fekvő telefonnal lehet, álló helyzetben a játék szól. Ha megszakad a kapcsolat (pl. képernyőzár), a játék magától visszalép a szobába.

## Világok (közös játék)

Alkony, erdő, parázs, délibáb és éjfél után: **Vásár** (libikóka, mérleg, trambulin), **Jégmező** (jég, saját jelű kövek és függönyök),
**Óramű** (mozgó pallók, fűrészek, futószalag), **Mélytenger** (örvények, sötét járatok) és **Csillagköz** (kis gravitáció, színváltás, helycsere, üldöző sötétség).
A három nagy világ (`public/shared/big.js`), pályánként 9–10 fejezettel; elemeik a 7. pályától a régebbiekben is felbukkannak:

- **Tükörváros** – fénysugár elforgatható tükrökkel, árnyékra nyíló szemek, zsilip, a csapatot összekötő kötél
- **Felhővár** – ágyú (a társad lő ki), kormányozható buborék, óriáskerék, tornyok, emelkedő ár
- **Molyfészek** – terelhető árnymanók, három zár egy kapun, és a Nagy Moly, amelyet a fényeddel csalsz a kristályokra

A tornyokban a kamera függőlegesen is követ, és ketten egy gépen a kép akkor is kettéválik, ha magasságban távolodtok el.

## Nézni az egyik eszközön, irányítani a másikon

A szobában minden eszköz szerepet választ: **Játszom**, **Csak nézem** vagy **Csak irányítok**. Aki a gépén nézi és a telefonjával
irányítja, a gépen nézőként lép be, és beolvassa az ott megjelenő QR-kódot; a kép ezután a telefonja figuráját mutatja.
Ha ketten is ugyanazt a kódot olvassák be, a kép mindkettőjüket követi.

## Csillagok

Pályánként három jár: ha végigéred, ha legfeljebb 3-szor buksz el közben, és ha a célidőn belül érsz be. Több nekifutásból is
összegyűjthetők, a böngésző megjegyzi őket a rekordoddal együtt. A célidők a robotok idejéből jönnek (`node test/make-par.js`).

## Pályaszerkesztő

A főmenüből nyílik. Rácsra lehet rajzolni, legfeljebb 6 fejezetet, egy vagy több játékosnak. A „Próba” az éppen nyitott fejezettől indul.
A megosztott link magát a pályát tartalmazza, ezért szerver nélkül is működik; célidőnek a készítő legjobb ideje számít. A több
játékosnak készült pálya a szobákban is elindítható, a pályalista végéről.

## Egyedül

Az „Egyedül játszom” gomb 48 pályát nyit meg, pályánként 5, az utolsó két világban 8 fejezettel. A böngészőben fut, ezért nincs hálózati késése.
A trükkgomb az E, telefonon a ✦:

- **Árnyék** – felveszi a mozgásodat; leállításkor visszakerülsz az elejére, az árnyékod pedig megismétli
- **Ikrek** – az ikred tükrözve vagy a plafonon mozog veled
- **Bukfenc** – megfordul a gravitáció
- **Kavalkád** – mindez együtt
- **Visszhang** – nehezebb árnyékos pályák
- **Két világ** – a piros és a kék kövek közül mindig csak az egyik szilárd, a gomb vált
- **Szoborkert** – helyet cserélsz egy szoborral
- **Porszem** – összemész: átférsz a réseken, megtart a pókháló, felkap a szél, de alig ugrasz
- **Időfék** – megállítasz egy mozgó pallót vagy fűrészt
- **Káosz** – mind együtt, néha sötétben vagy üldözéssel
- **Égi torony**, **Szürkület** – a nagy világok elemei egyedül: tornyok, ágyú, buborék, tükrök, manók, a Nagy Moly

Az Időfék néhány fejezetén ügyes időzítéssel a gomb nélkül is át lehet jutni.

## Felépítés

- `public/shared/levels.js` – fejezettípusok (`SECTIONS`) és a belőlük összerakott pályák (`LEVELS`)
- `public/shared/big.js`, `public/big-art.js` – a nagy világok fejezetei, pályái és rajzai
- `public/shared/sim.js` – fizika és szabályok, 60 lépés/mp
- `public/shared/solo.js` – az egyszemélyes mód trükkjei, fejezetei és pályái
- `public/shared/maps.js` – a karakterekből kirakott egyszemélyes pályák
- `public/audio.js`, `public/fx.js`, `public/scenery.js` – zene és hangok; por, szikra, rázkódás; a talaj rajza
- `public/nav.js` – menük nyilakkal és kontrollerrel
- `public/controllers.js`, `public/kontroller.html` – telefonos és rendes kontrollerek
- `public/shared/score.js` – csillagok és célidők
- `public/shared/custom.js`, `public/editor.js` – saját pályák kódja és a szerkesztő
- `public/shared/room.js` – szobák, üzenetek; a házigazda (böngésző vagy szerver) számol mindent, 30 pillanatkép/mp
- `public/net.js` – szoba szerver nélkül, WebRTC-n
- `server.js` – helyi Node-szerver, `worker.js` + `wrangler.jsonc` – ugyanez Cloudflare-en
- `public/` – kliens (canvas)

## Játék barátokkal, tunnelen keresztül (Windows)

Kattints duplán az **`Inditas.bat`** fájlra (máshol: `npm run share`). Letölti a frissítéseket, elindítja
a játékot, és ad egy ideiglenes, megosztható `trycloudflare.com` linket. A játék a te gépeden fut, ezért
az ablaknak nyitva kell maradnia, és **a link minden indításnál más**.

## Állandó cím (Cloudflare Workers)

A Cloudflare irányítópultján: Workers → új alkalmazás → GitHub-repó importálása, build parancs üresen,
deploy parancs `npx wrangler deploy`. Parancssorból (Node 22.19+): `npm run deploy`, első alkalommal
böngészős bejelentkezéssel. Minden szoba egy külön Durable Object; új verzió kitételekor a futó szobák megszakadnak.

A telefonos kontroller a PeerJS könyvtárat használja (MIT, `public/vendor/peerjs-LICENSE.txt`).
A Baloo 2 betűtípus licence: `public/fonts/OFL.txt` (SIL OFL 1.1).
