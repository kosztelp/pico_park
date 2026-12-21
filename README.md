# Pislák

Online kooperatív puzzle-platformer 2–6 játékosnak, böngészőben. Kis lámpások visznek
parazsat a kialudt világítótoronyhoz. 24 pálya van négy világban, mindegyik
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

- `shared/levels.js` – fejezettípusok (`SECTIONS`) és a belőlük összerakott pályák (`LEVELS`)
- `shared/sim.js` – fizika és szabályok, 60 lépés/mp
- `server.js` – HTTP és WebSocket, szobák; a szerver számol mindent, 30 pillanatkép/mp
- `public/` – kliens (canvas, külső könyvtár nélkül)

Az interneten való játékhoz olyan Node-tárhely kell, amely támogatja a WebSocketet. A szobák
a memóriában élnek, ezért egyetlen példányban fusson, és újraindításkor a szobák elvesznek.

A Baloo 2 betűtípus licence: `public/fonts/OFL.txt` (SIL OFL 1.1).
