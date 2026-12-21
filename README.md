# Pislák

Online kooperatív puzzle-platformer 2–6 játékosnak, böngészőben. Kis lámpások visznek
parazsat a kialudt világítótoronyhoz. 30 pálya van öt világban, mindegyik
6 fejezetből áll. A fejezetek végén mécses az ellenőrzőpont. A tornyok magassága a létszámhoz igazodik.

## Indítás

```sh
npm install
npm start        # http://localhost:3000, a PORT változóval átállítható
npm test         # robotok végigjátsszák az összes pályát 2–6 fővel
```

Egyedül is kipróbálható: a lobbiban hozzáadható egy második játékos ugyanarra a billentyűzetre.

## Irányítás

| | Mozgás, ugrás | Felvillanás | Vissza a mécseshez |
|---|---|---|---|
| 1. játékos | A D W / szóköz (egyedül a nyilak is) | E | R |
| 2. játékos ugyanazon a gépen | nyilak | . | - |

Ha a két játékos túl messze kerül egymástól, a képernyő kettéválik.
Mobilon érintőgombok jelennek meg.

## Felépítés

- `public/shared/levels.js` – fejezettípusok (`SECTIONS`) és a belőlük összerakott pályák (`LEVELS`)
- `public/shared/sim.js` – fizika és szabályok, 60 lépés/mp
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
