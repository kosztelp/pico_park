# Pislák

Online kooperatív puzzle-platformer 2–6 játékosnak, böngészőben. Kis lámpások visznek
parazsat a kialudt világítótoronyhoz. 30 pálya van öt világban, mindegyik
6 fejezetből áll. Van egyszemélyes mód is, 20 saját pályával. A fejezetek végén mécses az ellenőrzőpont. A tornyok magassága a létszámhoz igazodik.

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

## Telefonon

Nyisd meg a megosztott linket, vagy olvasd be a lobbiban lévő QR-kódot. Érintőgombok jelennek meg; fekvő
helyzetben kényelmesebb. Ha megszakad a kapcsolat (pl. képernyőzár), a játék magától visszalép a szobába.

## Egyedül

Az „Egyedül játszom” gomb 20 pályát nyit meg, pályánként 5 fejezettel. A böngészőben fut, ezért nincs hálózati késése.
A trükkgomb az E, telefonon a ✦:

- **Árnyék** – felveszi a mozgásodat; leállításkor visszakerülsz az elejére, az árnyékod pedig megismétli
- **Ikrek** – az ikred tükrözve vagy a plafonon mozog veled
- **Bukfenc** – megfordul a gravitáció
- **Kavalkád** – mindez együtt
- **Visszhang** – nehezebb árnyékos pályák

## Felépítés

- `public/shared/levels.js` – fejezettípusok (`SECTIONS`) és a belőlük összerakott pályák (`LEVELS`)
- `public/shared/sim.js` – fizika és szabályok, 60 lépés/mp
- `public/shared/solo.js` – az egyszemélyes mód trükkjei, fejezetei és pályái
- `room.js` – szobák, üzenetek; a szerver számol mindent, 30 pillanatkép/mp
- `server.js` – helyi Node-szerver, `worker.js` + `wrangler.jsonc` – ugyanez Cloudflare-en
- `public/` – kliens (canvas, külső könyvtár nélkül)

## Játék barátokkal, tunnelen keresztül (Windows)

Kattints duplán az **`Inditas.bat`** fájlra (máshol: `npm run share`). Letölti a frissítéseket, elindítja
a játékot, és ad egy ideiglenes, megosztható `trycloudflare.com` linket. A játék a te gépeden fut, ezért
az ablaknak nyitva kell maradnia, és **a link minden indításnál más**.

## Állandó cím (Cloudflare Workers)

A Cloudflare irányítópultján: Workers → új alkalmazás → GitHub-repó importálása, build parancs üresen,
deploy parancs `npx wrangler deploy`. Parancssorból (Node 22.19+): `npm run deploy`, első alkalommal
böngészős bejelentkezéssel. Minden szoba egy külön Durable Object; új verzió kitételekor a futó szobák megszakadnak.

A Baloo 2 betűtípus licence: `public/fonts/OFL.txt` (SIL OFL 1.1).
