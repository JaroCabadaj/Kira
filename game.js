'use strict';

/* Kira – planétu napadli Attributers.
   Obrazovka ako ZX Spectrum 48k: 256×192 bodov, 32×24 atribútov (štvorce 8×8).
   Hra beží v riadkoch 0–21, riadky 22–23 sú stavový riadok (ako spodná časť obrazovky v BASICu). */

const COLS = 32, ROWS = 24, PLAY_ROWS = 22, CELL = 8;
const W = COLS * CELL, H = ROWS * CELL;          // 256 × 192
const BORDER = 32, SCALE = 3;
const ROCKET_L = 15, ROCKET_R = 16;              // stíhačka zaberá stĺpce 15 a 16
const MAX_FILL = 15;                             // 15 atribútov z jednej strany = dotyk so stíhačkou
const TICK_MS = 20;                              // 50 Hz ako PAL Spectrum
const MOVE_SPEED = 2;                            // bodov za tik pri presune medzi riadkami (4 tiky na riadok)
const TURN_TICKS = 12;                           // dĺžka otočky (0,24 s)
const MAX_LIVES = 3;
const BONUS_EVERY = 10;                          // bonusový náboj za každých 10 vyčistených riadkov

/* Paleta Spectra: 0–7 normálny jas, 8–15 BRIGHT */
const PALETTE = [
  '#000000', '#0000D7', '#D70000', '#D700D7', '#00D700', '#00D7D7', '#D7D700', '#D7D7D7',
  '#000000', '#0000FF', '#FF0000', '#FF00FF', '#00FF00', '#00FFFF', '#FFFF00', '#FFFFFF',
];
const BLACK = 0, BLUE = 1, RED = 2, MAGENTA = 3, GREEN = 4, CYAN = 5, YELLOW = 6, WHITE = 7, BRIGHT = 8;
const TOUCH = matchMedia('(pointer: coarse)').matches;

/* ---- Plátno ----------------------------------------------------------- */
const canvas = document.getElementById('screen');
canvas.width = (W + 2 * BORDER) * SCALE;
canvas.height = (H + 2 * BORDER) * SCALE;
let ctx = canvas.getContext('2d');               // let: obrázok pri nahrávaní sa kreslí do iného plátna
ctx.scale(SCALE, SCALE);

/* ---- Zvuk (beeper) ---------------------------------------------------- */
let audio = null;
function initAudio() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === 'suspended') audio.resume();
}
function tone(f0, f1, ms, type = 'square', delay = 0, vol = 0.08) {
  if (!audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  const t = audio.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + ms / 1000);
  gain.gain.value = vol;
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + ms / 1000);
}
const beep = (freq, ms, type, delay) => tone(freq, freq, ms, type, delay);

/* Zvuk kazety: jeden oscilátor, ktorému sa každý tik mení frekvencia (0 = ticho) */
let tapeOsc = null, tapeGain = null;
function tape(freq) {
  if (!audio) return;
  if (!tapeOsc) {
    tapeOsc = audio.createOscillator();
    tapeGain = audio.createGain();
    tapeOsc.type = 'square';
    tapeOsc.connect(tapeGain).connect(audio.destination);
    tapeOsc.start();
  }
  tapeGain.gain.value = freq ? 0.04 : 0;
  if (freq) tapeOsc.frequency.value = freq;
}
function tapeStop() {
  if (tapeOsc) { tapeOsc.stop(); tapeOsc = null; }
}

/* ---- Stav hry --------------------------------------------------------- */
let state = 'boot';           // boot | loading | title | play | hit | level | over
let grid, leftFill, rightFill, leftColor, rightColor, rocketRow, facing, bullet, beam;
let rocketY = 0, tilt = 0, turnT = 1;  // animácia: poloha v bodoch, náklon pri presune, priebeh otočky 0..1
let score, level, lives, cleared, bonusShots, spawnEvery, spawnTimer;
let timer = 0, borderColor = BLACK, borderTimer = 0;   // timer: tiky v aktuálnom stave
let particles = [], floaters = [];
let hiScore = Number(localStorage.getItem('kira.hiScore')) || 0;

const randomColor = () => 1 + Math.floor(Math.random() * 7) + (Math.random() < 0.5 ? BRIGHT : 0);
const setState = s => { state = s; timer = 0; };

function newGame() {
  rocketRow = Math.floor(PLAY_ROWS / 2);
  facing = 1;                 // 1 = doprava, -1 = doľava
  rocketY = rocketRow * CELL; tilt = 0; turnT = 1;
  score = 0; level = 1; lives = MAX_LIVES; cleared = 0; bonusShots = 0;
  spawnEvery = 12;            // tikov medzi pokusmi o nový atribút (12 = 0,24 s)
  particles = []; floaters = [];
  startLevel();
}

/* Na začiatku úrovne je v každom riadku jeden Attributer zľava aj sprava.
   Každá strana riadku má svoju farbu, ktorá sa už nemení. */
function startLevel() {
  grid = Array.from({ length: PLAY_ROWS }, () => new Array(COLS).fill(-1));
  leftColor = Array.from({ length: PLAY_ROWS }, randomColor);
  rightColor = Array.from({ length: PLAY_ROWS }, randomColor);
  leftFill = new Array(PLAY_ROWS).fill(1);
  rightFill = new Array(PLAY_ROWS).fill(1);
  for (let r = 0; r < PLAY_ROWS; r++) {
    grid[r][0] = leftColor[r];
    grid[r][COLS - 1] = rightColor[r];
  }
  bullet = null; beam = null;
  spawnTimer = 50;
  borderColor = BLACK; borderTimer = 0;
  setState('play');
}

/* Pokus o rast: náhodný riadok a strana. Vyčistená strana riadku už nerastie. */
function spawn() {
  const row = Math.floor(Math.random() * PLAY_ROWS);
  if (Math.random() < 0.5) {
    if (leftFill[row] === 0) return;
    grid[row][leftFill[row]] = leftColor[row];
    if (++leftFill[row] >= MAX_FILL) loseLife(row, -1);
  } else {
    if (rightFill[row] === 0) return;
    grid[row][COLS - 1 - rightFill[row]] = rightColor[row];
    if (++rightFill[row] >= MAX_FILL) loseLife(row, 1);
  }
}

/* Zmaže stranu riadku (side -1 = ľavá, 1 = pravá) s výbuchom; vráti počet zničených atribútov */
function clearSide(row, side) {
  let n = 0;
  for (let c = 0; c < COLS; c++)
    if ((side < 0 ? c < ROCKET_L : c > ROCKET_R) && grid[row][c] >= 0) {
      explode(c * CELL + 4, row * CELL + 4, grid[row][c], 6);
      grid[row][c] = -1;
      n++;
    }
  if (side < 0) leftFill[row] = 0; else rightFill[row] = 0;
  return n;
}

/* Attributers dosiahli stíhačku: stratí sa život a tá strana riadku zmizne */
function loseLife(row, side) {
  clearSide(row, side);
  lives--;
  bullet = null; beam = null;
  explode((ROCKET_L + 1) * CELL, rocketY + 4, YELLOW + BRIGHT, 30);
  tone(800, 60, 700, 'sawtooth');
  if (lives <= 0) gameOver();
  else setState('hit');
}

function gameOver() {
  setState('over');
  if (score > hiScore) {
    hiScore = score;
    localStorage.setItem('kira.hiScore', String(hiScore));
  }
  tone(300, 50, 1200, 'sawtooth', 0.2);
}

/* Všetko vystrieľané: ďalšia úroveň, atribúty pribúdajú rýchlejšie */
function checkLevelDone() {
  if (!leftFill.every(n => n === 0) || !rightFill.every(n => n === 0)) return false;
  level++;
  spawnEvery = Math.max(1, Math.floor(spawnEvery * 0.8));
  bullet = null;
  borderColor = BLACK;
  setState('level');
  [523, 659, 784, 1047].forEach((f, i) => beep(f, 120, 'square', i * 0.12));
  return true;
}

/* Vyčistená strana riadku: bonusové body, každých 10 = bonusový náboj */
function sideCleared(row, side) {
  cleared++;
  const pts = 50 * level;
  score += pts;
  floater(`+${pts}`, side < 0 ? 4 * CELL : (COLS - 4) * CELL, row * CELL, YELLOW + BRIGHT);
  [880, 1175, 1568].forEach((f, i) => beep(f, 60, 'square', 0.05 + i * 0.06));
  if (cleared % BONUS_EVERY === 0) {
    bonusShots++;
    floater('BONUS!', (ROCKET_L + 1) * CELL, Math.max(row - 2, 1) * CELL, MAGENTA + BRIGHT);
    [523, 784, 1047, 1568].forEach((f, i) => beep(f, 90, 'triangle', 0.25 + i * 0.09));
  }
}

/* ---- Streľba ---------------------------------------------------------- */
function fire() {
  if (bullet) return;         // naraz len jedna strela
  bullet = { row: rocketRow, dir: facing, x: facing > 0 ? (ROCKET_R + 1) * CELL : ROCKET_L * CELL - 4 };
  beep(1400, 30);
}

/* Bonusový náboj: laser zničí naraz celý riadok, obe strany */
function fireBonus() {
  if (bonusShots <= 0 || beam) return;
  bonusShots--;
  const row = rocketRow;
  beam = { row, t: 0 };
  tone(2400, 150, 450, 'sawtooth');
  for (const side of [-1, 1]) {
    const had = side < 0 ? leftFill[row] : rightFill[row];
    if (!had) continue;
    score += clearSide(row, side) * 10 * level;
    sideCleared(row, side);
  }
  borderColor = WHITE + BRIGHT; borderTimer = 3;
  checkLevelDone();
}

function updateBullet() {
  if (!bullet) return;
  bullet.x += bullet.dir * 6;
  const r = bullet.row;
  if (bullet.dir < 0) {
    const front = leftFill[r];                    // atribúty sú v stĺpcoch 0 .. front-1
    if (front > 0 && bullet.x <= front * CELL) hit(r, front - 1, -1);
    else if (bullet.x < -4) bullet = null;
  } else {
    const front = COLS - rightFill[r];            // atribúty sú v stĺpcoch front .. 31
    if (rightFill[r] > 0 && bullet.x + 4 >= front * CELL) hit(r, front, 1);
    else if (bullet.x > W) bullet = null;
  }
}

function hit(row, col, side) {
  bullet = null;
  explode(col * CELL + 4, row * CELL + 4, grid[row][col], 12);
  grid[row][col] = -1;
  const left = side < 0 ? --leftFill[row] : --rightFill[row];
  score += 10 * level;
  borderColor = BLUE; borderTimer = 2;
  beep(220, 40);
  tone(600, 80, 120, 'square', 0.02, 0.05);
  if (left === 0) sideCleared(row, side);
  checkLevelDone();
}

/* ---- Efekty ----------------------------------------------------------- */
function explode(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = 0.4 + Math.random() * 1.6;
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0, max: 18 + Math.random() * 20,
      color: PALETTE[i % 3 === 0 ? WHITE + BRIGHT : color],
      size: 0.8 + Math.random() * 1.2,
    });
  }
}
function floater(text, x, y, ink) { floaters.push({ text, x, y, ink, t: 0 }); }

function updateEffects() {
  for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vx *= 0.95; p.vy *= 0.95; p.life++; }
  particles = particles.filter(p => p.life < p.max);
  for (const f of floaters) { f.t++; f.y -= 0.3; }
  floaters = floaters.filter(f => f.t < 60);
  if (beam && ++beam.t > 15) beam = null;
}

/* ---- Ovládanie (klávesnica aj dotyk volajú press/release) ------------- */
const held = {};
let repeatTimer = 0;

function moveRocket(dir) {
  const row = rocketRow + dir;
  if (row >= 0 && row < PLAY_ROWS) rocketRow = row;
}

/* Otočka: smer pre strelu platí hneď, animácia ju dobehne.
   Zmena smeru počas otočky pokračuje z rovnakého obrazu (priebeh otočky je symetrický). */
function turn(dir) {
  if (dir === facing) return;
  facing = dir;
  turnT = 1 - turnT;
}

function press(key) {
  initAudio();
  if (held[key]) return;
  held[key] = true;
  const start = key === ' ' || key === 'Enter';
  switch (state) {
    case 'boot':    startLoading(); return;
    case 'loading': if (start) finishLoading(); return;
    case 'title':   if (start) newGame(); return;
    case 'over':    if (start && timer > 50) newGame(); return;
    case 'play':    break;
    default:        return;
  }
  switch (key) {
    case 'ArrowUp':    moveRocket(-1); repeatTimer = 8; break;
    case 'ArrowDown':  moveRocket(1);  repeatTimer = 8; break;
    case 'ArrowLeft':  turn(-1); break;
    case 'ArrowRight': turn(1);  break;
    case ' ':          fire(); break;
    case 'b':          fireBonus(); break;
  }
}
function release(key) { held[key] = false; }

const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Enter', 'b'];
const keyName = e => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
addEventListener('keydown', e => {
  const k = keyName(e);
  if (GAME_KEYS.includes(k)) e.preventDefault();
  if (e.repeat) return;
  if (state === 'boot' || GAME_KEYS.includes(k)) press(k);
});
addEventListener('keyup', e => release(keyName(e)));

/* Dotykové tlačidlá (index.html, data-key) a klepnutie na obrazovku = medzerník */
document.querySelectorAll('#pad [data-key]').forEach(btn => {
  const k = btn.dataset.key === 'space' ? ' ' : btn.dataset.key;
  btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); press(k); });
  btn.addEventListener('pointerup', () => release(k));
  btn.addEventListener('pointercancel', () => release(k));
  btn.addEventListener('contextmenu', e => e.preventDefault());
});
canvas.addEventListener('pointerdown', e => {
  if (state === 'play') return;
  e.preventDefault();
  press(' ');
  release(' ');
});

/* ---- Nahrávanie z kazety ----------------------------------------------
   Pilotný tón (červeno-tyrkysový border), hlavička „Program: KIRA", pauza, druhý pilotný tón,
   dáta (modro-žltý border). Obrázok sa nahráva po riadkoch v poradí ako pamäť obrazovky Spectra
   (po tretinách, najprv 1. bodový riadok každého znaku …), na konci sa doplnia farby (atribúty). */
const LOAD = { pilot1: 110, header: 125, gap: 150, pilot2: 200, data: 380, attrs: 404 };
let loadColor = null, loadMono = null;
const LOAD_ORDER = Array.from({ length: H }, (_, i) => (i >> 6) * 64 + (i & 7) * 8 + ((i >> 3) & 7));

function startLoading() {
  if (!loadColor) renderLoadingScreen();
  setState('loading');
}
function finishLoading() {
  tapeStop();
  borderColor = BLACK;
  setState('title');
}

/* Úvodný obrázok sa nakreslí do skrytého plátna, z neho sa urobí aj čiernobiela verzia
   (bitmapa bez atribútov: svetlé body = atrament čiernou, ostatné papier bielou). */
function renderLoadingScreen() {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    return c;
  };
  loadColor = make();
  const saved = ctx;
  ctx = loadColor.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = PALETTE[BLACK];
  ctx.fillRect(BORDER, BORDER, W, H);
  drawTitleArt();
  ctx = saved;

  loadMono = make();
  const src = loadColor.getContext('2d').getImageData(0, 0, loadColor.width, loadColor.height);
  const d = src.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2] > 100 ? 0 : 215;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  loadMono.getContext('2d').putImageData(src, 0, 0);
}

function updateLoading() {
  const t = timer;
  if (t < LOAD.pilot1 || (t >= LOAD.gap && t < LOAD.pilot2)) tape(807);
  else if (t < LOAD.header || (t >= LOAD.pilot2 && t < LOAD.attrs)) tape(Math.random() < 0.5 ? 1100 : 2200);
  else tape(0);
  if (t >= LOAD.attrs + 25) finishLoading();
}

function drawTapeBorder() {
  const t = timer, total = H + 2 * BORDER;
  const pilot = t < LOAD.pilot1 || (t >= LOAD.gap && t < LOAD.pilot2);
  const data = !pilot && (t < LOAD.header || (t >= LOAD.pilot2 && t < LOAD.attrs));
  if (!pilot && !data) {
    ctx.fillStyle = PALETTE[t < LOAD.gap ? WHITE : BLACK];
    ctx.fillRect(0, 0, W + 2 * BORDER, total);
    return;
  }
  const colors = pilot ? [RED, CYAN] : [BLUE, YELLOW];
  let y = pilot ? -((t * 5) % 14) : 0, i = 0;
  while (y < total) {
    const h = pilot ? 7 : 1 + Math.random() * 4;
    ctx.fillStyle = PALETTE[colors[i++ & 1]];
    ctx.fillRect(0, y, W + 2 * BORDER, h + 0.5);
    y += h;
  }
}

function drawLoading() {
  drawTapeBorder();
  ctx.fillStyle = PALETTE[WHITE];
  ctx.fillRect(BORDER, BORDER, W, H);
  const t = timer;
  if (t >= LOAD.header) text('Program: KIRA', 0, 1, BLACK);
  if (t >= LOAD.pilot2) {
    const lines = Math.min(H, Math.floor((t - LOAD.pilot2) / (LOAD.data - LOAD.pilot2) * H));
    for (let i = 0; i < lines; i++) {
      const y = LOAD_ORDER[i];
      ctx.drawImage(loadMono, BORDER * SCALE, (BORDER + y) * SCALE, W * SCALE, SCALE, BORDER, BORDER + y, W, 1);
    }
  }
  if (t >= LOAD.data) {
    const rows = Math.min(ROWS, t - LOAD.data);
    ctx.drawImage(loadColor, BORDER * SCALE, BORDER * SCALE, W * SCALE, rows * CELL * SCALE, BORDER, BORDER, W, rows * CELL);
  }
}

function drawBoot() {
  ctx.fillStyle = PALETTE[WHITE];
  ctx.fillRect(0, 0, W + 2 * BORDER, H + 2 * BORDER);
  centered(TOUCH ? 'Klepni = nahrat hru' : 'ENTER = nahrat hru', 11, BLUE);
  text('LOAD ""', 0, 23, BLACK);
  if ((timer >> 4) & 1) text('L', 7, 23, WHITE, BLACK);
}

/* ---- Hlavná slučka ---------------------------------------------------- */
function animateRocket() {
  const d = rocketRow * CELL - rocketY;
  rocketY += Math.abs(d) <= MOVE_SPEED ? d : Math.sign(d) * MOVE_SPEED;
  tilt += (0.22 * Math.sign(d) - tilt) * 0.35;
  if (turnT < 1) turnT = Math.min(1, turnT + 1 / TURN_TICKS);
}

function update() {
  timer++;
  switch (state) {
    case 'loading': updateLoading(); return;
    case 'boot': case 'title': return;
    case 'over': updateEffects(); return;
    case 'hit':
      updateEffects();
      if (timer >= 75 && !checkLevelDone()) setState('play');
      return;
    case 'level':
      animateRocket(); updateEffects();
      if (timer >= 100) startLevel();
      return;
  }

  /* play */
  if (held.ArrowUp || held.ArrowDown) {           // podržaná šípka opakuje pohyb
    if (--repeatTimer <= 0) { moveRocket(held.ArrowUp ? -1 : 1); repeatTimer = 4; }
  }
  animateRocket();
  updateEffects();
  updateBullet();
  if (state !== 'play') return;
  if (--spawnTimer <= 0) { spawn(); spawnTimer = spawnEvery; }
  if (borderTimer > 0 && --borderTimer === 0) borderColor = BLACK;
}

/* ---- Kreslenie: text -------------------------------------------------- */
function textAt(str, x, y, ink, paper = null) {
  ctx.font = 'bold 8px monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  for (let i = 0; i < str.length; i++) {
    const cx = x + i * CELL;
    if (paper !== null) { ctx.fillStyle = PALETTE[paper]; ctx.fillRect(cx, y, CELL, CELL); }
    ctx.fillStyle = PALETTE[ink];
    ctx.fillText(str[i], cx + CELL / 2, y + 0.5);
  }
}
const text = (str, col, row, ink = WHITE + BRIGHT, paper = null) =>
  textAt(str, BORDER + col * CELL, BORDER + row * CELL, ink, paper);
const centered = (str, row, ink, paper) => text(str, Math.floor((COLS - str.length) / 2), row, ink, paper);
const pad = (n, len = 5) => String(n).padStart(len, '0');

/* ---- Stíhačka --------------------------------------------------------
   Kreslí sa vektorovo v logických bodoch (plátno je zväčšené 3×, takže detail je jemnejší
   ako bod Spectra). Súradnice sú vztiahnuté k stredu stíhačky, rozmer 16 × 8. */
function shape(points, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.2; ctx.stroke(); }
}
function ellipse(x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}
function gradient(y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}
const DARK = '#262C31';

/* Pohľad zboku, nos smeruje doprava (+x) */
function drawJetSide(flameOn = true) {
  if (flameOn) {
    const len = 1.6 + Math.random() * 1.4;
    const flame = ctx.createLinearGradient(-8, 0, -8 - len, 0);
    flame.addColorStop(0, '#FFFFA0'); flame.addColorStop(0.4, '#FFB000'); flame.addColorStop(1, 'rgba(255,60,0,0)');
    shape([-7.9, -0.55, -8 - len, 0, -7.9, 0.55], flame);
  }

  shape([-7.2, -1, -7.9, -3.8, -6.5, -3.8, -3.4, -1], gradient(-3.8, -1, ['#AEB8C0', '#6E7A84']), DARK);  // kýl

  /* trup s plynulo zahroteným nosom */
  ctx.beginPath();
  ctx.moveTo(-7.2, -1);
  ctx.lineTo(0.4, -1);
  ctx.quadraticCurveTo(5, -0.9, 8, 0.35);
  ctx.quadraticCurveTo(5, 1.3, -1, 1.4);
  ctx.lineTo(-6.6, 1.3);
  ctx.lineTo(-7.2, 0.8);
  ctx.closePath();
  ctx.fillStyle = gradient(-1, 1.4, ['#EEF3F6', '#A4AEB6', '#4E5860']);
  ctx.fill();
  ctx.strokeStyle = DARK; ctx.lineWidth = 0.2; ctx.stroke();

  shape([5.6, -0.25, 8, 0.35, 5.6, 0.95], '#59636B');                                   // radóm
  ctx.fillStyle = '#3A4046'; ctx.fillRect(-8, -0.7, 0.85, 1.4);                         // dýza

  /* kabína */
  ctx.beginPath();
  ctx.moveTo(-0.2, -1);
  ctx.quadraticCurveTo(2, -2.7, 4.7, -0.65);
  ctx.closePath();
  ctx.fillStyle = gradient(-2.3, -0.7, ['#C8F4FF', '#3C9AD0', '#1C4C70']);
  ctx.fill();
  ctx.strokeStyle = DARK; ctx.lineWidth = 0.15; ctx.stroke();
  shape([0.9, -1.35, 1.9, -1.9, 2.2, -1.75, 1.2, -1.2], 'rgba(255,255,255,0.7)');      // odlesk

  shape([-0.9, -0.15, 0.7, -0.15, 0.7, 0.75, -0.9, 0.75], DARK);                        // nasávanie
  shape([-2.6, 0.6, 2.1, 0.6, -2.9, 2.5, -4.5, 2.5], gradient(0.6, 2.5, ['#8A96A0', '#56616A']), DARK);  // krídlo
  shape([-7.3, 0.35, -4.7, 0.35, -6.9, 1.7, -7.9, 1.7], '#5E6A73', DARK);               // výškovka
  ellipse(-4.6, 0.25, 0.45, 0.45, '#D72020');                                            // výsostný znak
  ellipse(-4.6, 0.25, 0.2, 0.2, '#FFFFFF');
}

/* Pohľad spredu, nos smeruje k hráčovi */
function drawJetFront() {
  ctx.fillStyle = '#7C8892'; ctx.fillRect(-0.25, -3.9, 0.5, 2.9);                       // kýl
  ctx.fillStyle = '#5E6A73'; ctx.fillRect(-3.8, -0.35, 7.6, 0.4);                       // výškovky
  shape([-7.6, 0.85, -1.4, 0.25, 1.4, 0.25, 7.6, 0.85, 7.6, 1.25, -7.6, 1.25],
        gradient(0.25, 1.25, ['#C3CCD2', '#6E7A84']), DARK);                             // krídla
  ellipse(-7.2, 1.05, 0.3, 0.3, '#D72020');                                              // konce krídel
  ellipse(7.2, 1.05, 0.3, 0.3, '#D72020');
  ellipse(-2, 0.6, 0.85, 0.95, DARK);                                                    // nasávania
  ellipse(2, 0.6, 0.85, 0.95, DARK);

  const body = ctx.createRadialGradient(-0.5, -0.5, 0.2, 0, 0.1, 1.6);
  body.addColorStop(0, '#F4F7F9'); body.addColorStop(1, '#58626A');
  ellipse(0, 0.1, 1.55, 1.55, body);                                                     // trup
  ellipse(0, -1.35, 0.95, 0.75, gradient(-2.1, -0.6, ['#C8F4FF', '#3C9AD0', '#1C4C70'])); // kabína
  ellipse(0, 0.2, 0.55, 0.55, '#3A4046');                                                // radóm
  ellipse(-0.18, 0.02, 0.15, 0.15, 'rgba(255,255,255,0.6)');
}

/* Otočka „čelom k hráčovi": bok sa zúži, stíhačka sa natočí spredu (mierne bližšie)
   a druhý bok sa rozšíri. turnT 0..1, facing je už nový smer. */
function drawRocket() {
  ctx.save();
  ctx.translate(BORDER + (ROCKET_L + 1) * CELL, BORDER + rocketY + CELL / 2);
  const t = turnT;
  if (t < 1 / 3 || t > 2 / 3) {
    const dir = t < 1 / 3 ? -facing : facing;
    const s = Math.cos((t < 1 / 3 ? t : 1 - t) * 1.5 * Math.PI);
    ctx.scale(dir * Math.max(s, 0.05), 1);
    ctx.rotate(tilt);
    drawJetSide();
  } else {
    const s = Math.sin((t - 1 / 3) * 3 * Math.PI);
    ctx.scale(Math.max(s, 0.05) * 1.15, 1.15);
    drawJetFront();
  }
  ctx.restore();
}

function drawMiniJet(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.55, 0.55);
  drawJetSide(false);
  ctx.restore();
}

/* ---- Kreslenie: obrazovky --------------------------------------------- */
function drawTitleArt() {
  ctx.fillStyle = PALETTE[RED];
  ctx.fillRect(BORDER + 8 * CELL, BORDER + CELL, 16 * CELL, 3 * CELL);
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE[YELLOW + BRIGHT];
  'KIRA'.split('').forEach((ch, i) => ctx.fillText(ch, BORDER + (9.5 + i * 3.6) * CELL, BORDER + 2.6 * CELL));

  ctx.save();
  ctx.translate(BORDER + W / 2, BORDER + 7.5 * CELL);
  ctx.scale(5, 5);
  drawJetSide();
  ctx.restore();

  centered('Planetu Kira napadli', 11, WHITE + BRIGHT);
  centered('ATTRIBUTERS', 12, CYAN + BRIGHT);
  text('HORE/DOLE    pohyb', 3, 14, GREEN + BRIGHT);
  text('VLAVO/VPRAVO otocenie', 3, 15, GREEN + BRIGHT);
  text('MEDZERNIK    strela', 3, 16, GREEN + BRIGHT);
  text('B            bonusovy naboj', 3, 17, MAGENTA + BRIGHT);
  centered('Naboj za 10 vycistenych riadkov', 19, WHITE);
}

function drawTitle() {
  ctx.drawImage(loadColor, BORDER * SCALE, BORDER * SCALE, W * SCALE, H * SCALE, BORDER, BORDER, W, H);
  if (hiScore) centered(`REKORD ${pad(hiScore)}`, 21, CYAN);
  if ((performance.now() >> 9) & 1) centered(TOUCH ? 'KLEPNI' : 'STLAC MEDZERNIK', 22, BLACK, WHITE + BRIGHT);
}

function drawStatus() {
  text(`SKORE ${pad(score)}`, 1, 22, YELLOW + BRIGHT);
  text(`REKORD ${pad(hiScore)}`, 18, 22, CYAN + BRIGHT);
  text(`UROVEN ${level}`, 1, 23, GREEN + BRIGHT);
  for (let i = 0; i < lives; i++) drawMiniJet(BORDER + (13 + i * 2.5) * CELL, BORDER + 23.5 * CELL);
  text(`BONUS ${bonusShots}`, 23, 23, bonusShots ? MAGENTA + BRIGHT : MAGENTA);
}

function drawPlay() {
  for (let r = 0; r < PLAY_ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (grid[r][c] >= 0) {
        ctx.fillStyle = PALETTE[grid[r][c]];
        ctx.fillRect(BORDER + c * CELL, BORDER + r * CELL, CELL, CELL);
      }

  if (beam) {
    const k = 1 - beam.t / 15, y = BORDER + beam.row * CELL + 4;
    ctx.fillStyle = `rgba(0,255,255,${0.5 * k})`;
    ctx.fillRect(BORDER, y - 3 * k, W, 6 * k);
    ctx.fillStyle = `rgba(255,255,255,${k})`;
    ctx.fillRect(BORDER, y - 1 * k, W, 2 * k);
  }
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.life / p.max;
    ctx.fillStyle = p.color;
    ctx.fillRect(BORDER + p.x - p.size / 2, BORDER + p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  if (bullet) {
    ctx.fillStyle = PALETTE[YELLOW + BRIGHT];
    ctx.fillRect(BORDER + bullet.x, BORDER + bullet.row * CELL + 3, 4, 2);
  }

  const blink = state === 'hit' && (timer >> 2) & 1;
  if (state !== 'over' && !blink) drawRocket();

  for (const f of floaters) {
    ctx.globalAlpha = Math.min(1, (60 - f.t) / 20);
    textAt(f.text, BORDER + f.x - f.text.length * CELL / 2, BORDER + f.y, f.ink);
  }
  ctx.globalAlpha = 1;
  drawStatus();

  if (state === 'level') centered(` UROVEN ${level} `, 10, BLACK, timer & 8 ? CYAN + BRIGHT : YELLOW + BRIGHT);
  if (state === 'hit') centered(lives === 1 ? ' POSLEDNY ZIVOT ' : ` ZIVOTY ${lives} `, 10, WHITE + BRIGHT, RED);
  if (state === 'over') {
    centered(' KIRA PADLA ', 9, WHITE + BRIGHT, RED);
    if (timer > 50) centered(TOUCH ? ' KLEPNI = NOVA HRA ' : ' MEDZERNIK = NOVA HRA ', 11, BLACK, WHITE + BRIGHT);
  }
}

function draw() {
  if (state === 'boot') return drawBoot();
  if (state === 'loading') return drawLoading();

  let border = borderColor;
  if (state === 'hit' || (state === 'over' && timer < 50)) border = (timer >> 2) & 1 ? RED : BLACK;
  ctx.fillStyle = PALETTE[border];
  ctx.fillRect(0, 0, W + 2 * BORDER, H + 2 * BORDER);
  ctx.fillStyle = PALETTE[BLACK];
  ctx.fillRect(BORDER, BORDER, W, H);

  if (state === 'title') drawTitle();
  else drawPlay();
}

let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min(now - last, 200);
  last = now;
  while (acc >= TICK_MS) { update(); acc -= TICK_MS; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
