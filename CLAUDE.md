# Kira

Webová verzia hry Kira, ktorú používateľ kedysi napísal pre ZX Spectrum 48k. Čisté HTML + JavaScript,
bez knižníc a bez buildu, spúšťa sa otvorením `index.html` v prehliadači.

## Pravidlá hry

- Planétu Kira napadli **Attributers**: farebné atribúty (štvorce 8×8), ktoré pribúdajú v riadkoch
  zľava aj sprava smerom k stredu.
- Na začiatku úrovne je v každom riadku jeden Attributer zľava aj sprava. Každá strana riadku má
  vlastnú farbu, ktorá sa pri raste nemení (ľavá a pravá sa môžu líšiť).
- Vyčistená strana riadku už nerastie.
- Raketa je v strede (stĺpce 15–16), šípkami hore a dole sa pohybuje po riadkoch, šípkami vľavo a vpravo
  sa len otáča. Dopredu ani dozadu sa nehýbe.
- Medzerník vystrelí v smere rakety. Strela zničí najbližší atribút v riadku. Naraz letí len jedna strela.
- Hra končí, keď Attributers v niektorom riadku dosiahnu raketu (15 atribútov z jednej strany).
- Keď hráč vystrieľa všetky atribúty, nasleduje ďalšia úroveň: atribúty pribúdajú rýchlejšie
  (`spawnEvery` × 0,8) a za zásah je viac bodov (10 × úroveň).
- Rast: každých `spawnEvery` tikov sa vyberie náhodný riadok a strana. Ak je vyčistená, nič nepribudne.

## Architektúra

- `index.html` obsahuje len canvas, celá hra je v `game.js`.
- Obrazovka verne podľa Spectra: 256×192 bodov, 32×24 atribútov, okraj (border), paleta 15 farieb.
  Hra beží v riadkoch 0–21, riadky 22–23 sú stavový riadok. Kreslí sa v logických bodoch, zväčšené 3×.
- Raketa je stíhačka kreslená vektorovo (`drawJetSide`, `drawJetFront`), jemnejšia ako bod Spectra.
  Presun medzi riadkami je plynulý s náklonom nosa, otočka ukáže stíhačku spredu („čelom k hráčovi“).
  Smer pre strelu sa mení hneď, animácia ho dobehne.
- Slučka beží s pevným krokom 50 Hz (`TICK_MS`), kreslenie cez `requestAnimationFrame`.
- Zvuk napodobňuje beeper (Web Audio, štvorcová vlna). Rekord je v `localStorage` (`kira.hiScore`).

## Konvencie

- Texty v hre veľkými písmenami bez diakritiky, ako na Spectre.
- Komentáre po slovensky.
