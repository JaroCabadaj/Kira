# Kira

Webová verzia hry Kira, ktorú používateľ kedysi napísal pre ZX Spectrum 48k. Čisté HTML + JavaScript,
bez knižníc a bez buildu, spúšťa sa otvorením `index.html` v prehliadači.

## Pravidlá hry

- Planétu Kira napadli **Attributers**: farebné atribúty (štvorce 8×8), ktoré pribúdajú v riadkoch
  zľava aj sprava smerom k stredu.
- Na začiatku úrovne je v každom riadku jeden Attributer zľava aj sprava. Každá strana riadku má
  vlastnú farbu, ktorá sa pri raste nemení (ľavá a pravá sa môžu líšiť).
- Vyčistená strana riadku už nerastie. Za jej vyčistenie je bonus 50 × úroveň.
  „Riadok“ v pravidlách znamená jednu stranu riadku.
- Stíhačka je v strede (stĺpce 15–16), šípkami hore a dole sa pohybuje po riadkoch, šípkami vľavo a vpravo
  sa len otáča. Dopredu ani dozadu sa nehýbe.
- Medzerník vystrelí v smere stíhačky. Strela zničí najbližší atribút v riadku. Naraz letí len jedna strela.
- Za každých 10 vyčistených riadkov hráč dostane **bonusový náboj** (kláves B): laser zničí naraz celý riadok,
  obe strany. Body za každý atribút aj bonusy za vyčistené strany sa pripočítajú.
- 3 životy. Keď Attributers z jednej strany dosiahnu stíhačku (15 atribútov), stratí sa život
  a tá strana riadku zmizne. Bez životov hra končí.
- Keď hráč vystrieľa všetky atribúty, nasleduje ďalšia úroveň: atribúty pribúdajú rýchlejšie
  (`spawnEvery` × 0,8) a za zásah je viac bodov (10 × úroveň).
- Rast: každých `spawnEvery` tikov sa vyberie náhodný riadok a strana. Ak je vyčistená, nič nepribudne.

## Architektúra

- `index.html` obsahuje canvas a dotykové tlačidlá (`#pad`, zobrazia sa len pri `pointer: coarse`).
  Celá hra je v `game.js`.
- Stavy: `boot` (LOAD "") → `loading` (kazeta) → `title` → `play` ↔ `hit` (strata života) / `level` → `over`.
  `timer` počíta tiky v aktuálnom stave, mení sa cez `setState`.
- Obrazovka verne podľa Spectra: 256×192 bodov, 32×24 atribútov, okraj (border), paleta 15 farieb.
  Hra beží v riadkoch 0–21, riadky 22–23 sú stavový riadok. Kreslí sa v logických bodoch, zväčšené 3×.
- Nahrávanie: úvodný obrázok (`drawTitleArt`) sa kreslí do skrytého plátna (`loadColor`) a jeho čiernobielej
  verzie (`loadMono`). Bitmapa sa odkrýva v poradí pamäte obrazovky Spectra (`LOAD_ORDER`), potom atribúty.
  Časovanie fáz je v `LOAD`. Medzerník nahrávanie preskočí.
- Stíhačka je kreslená vektorovo (`drawJetSide`, `drawJetFront`), jemnejšia ako bod Spectra.
  Presun medzi riadkami je plynulý s náklonom nosa, otočka ukáže stíhačku spredu („čelom k hráčovi“).
  Smer pre strelu sa mení hneď, animácia ho dobehne.
- Efekty: `particles` (výbuchy), `floaters` (texty „+50“, „BONUS!“), `beam` (laser bonusového náboja).
- Ovládanie: klávesnica aj dotyk volajú `press`/`release`. Klepnutie na obrazovku mimo hry = medzerník.
- Slučka beží s pevným krokom 50 Hz (`TICK_MS`), kreslenie cez `requestAnimationFrame`.
- Zvuk napodobňuje beeper (Web Audio, štvorcová vlna), pri nahrávaní tón kazety (`tape`).
  Rekord je v `localStorage` (`kira.hiScore`).

## Konvencie

- Texty v hre bez diakritiky, ako na Spectre.
- Komentáre po slovensky.
- Vizuálna kontrola: headless Edge so `--screenshot` nad testovacou stránkou, ktorá načíta `game.js`
  a nastaví požadovaný stav (napr. `startLoading(); timer = 290`).
