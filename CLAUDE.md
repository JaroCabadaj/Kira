# Kira

Webová verzia hry Kira, ktorú používateľ kedysi napísal pre ZX Spectrum 48k. Čisté HTML + JavaScript,
bez knižníc a bez buildu, spúšťa sa otvorením `index.html` v prehliadači.

## Pravidlá hry

- Planétu Kira napadli **Attributers**: farebné atribúty (štvorce 8×8), ktoré pribúdajú v riadkoch
  zľava aj sprava smerom k stredu.
- Raketa je v strede (stĺpce 15–16), šípkami hore a dole sa pohybuje po riadkoch, šípkami vľavo a vpravo
  sa len otáča. Dopredu ani dozadu sa nehýbe.
- Medzerník vystrelí v smere rakety. Strela zničí najbližší atribút v riadku. Naraz letí len jedna strela.
- Hra končí, keď Attributers v niektorom riadku dosiahnu raketu (15 atribútov z jednej strany).
- Každých 10 zásahov je ďalšia úroveň: atribúty pribúdajú rýchlejšie, za zásah je viac bodov.

## Architektúra

- `index.html` obsahuje len canvas, celá hra je v `game.js`.
- Obrazovka verne podľa Spectra: 256×192 bodov, 32×24 atribútov, okraj (border), paleta 15 farieb.
  Hra beží v riadkoch 0–21, riadky 22–23 sú stavový riadok. Kreslí sa v logických bodoch, zväčšené 3×.
- Slučka beží s pevným krokom 50 Hz (`TICK_MS`), kreslenie cez `requestAnimationFrame`.
- Zvuk napodobňuje beeper (Web Audio, štvorcová vlna). Rekord je v `localStorage` (`kira.hiScore`).

## Konvencie

- Texty v hre veľkými písmenami bez diakritiky, ako na Spectre.
- Komentáre po slovensky.
