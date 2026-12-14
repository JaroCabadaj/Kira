'use strict';

/* Kira – planétu napadli Attributers.
   Obrazovka ako ZX Spectrum 48k: 256×192 bodov, 32×24 atribútov (štvorce 8×8).
   Hra beží v riadkoch 0–21, riadky 22–23 sú stavový riadok (ako spodná časť obrazovky v BASICu). */

const COLS = 32, ROWS = 24, PLAY_ROWS = 22, CELL = 8;
const W = COLS * CELL, H = ROWS * CELL;          // 256 × 192
const BORDER = 32, SCALE = 3;
const ROCKET_L = 15, ROCKET_R = 16;              // raketa zaberá stĺpce 15 a 16
const MAX_FILL = 15;                             // 15 atribútov z jednej strany = dotyk s raketou
const TICK_MS = 20;                              // 50 Hz ako PAL Spectrum

/* Paleta Spectra: 0–7 normálny jas, 8–15 BRIGHT */
const PALETTE = [
  '#000000', '#0000D7', '#D70000', '#D700D7', '#00D700', '#00D7D7', '#D7D700', '#D7D7D7',
  '#000000', '#0000FF', '#FF0000', '#FF00FF', '#00FF00', '#00FFFF', '#FFFF00', '#FFFFFF',
];
const BLACK = 0, BLUE = 1, RED = 2, MAGENTA = 3, GREEN = 4, CYAN = 5, YELLOW = 6, WHITE = 7, BRIGHT = 8;

const MOVE_SPEED = 2;                            // bodov za tik pri presune medzi riadkami (4 tiky na riadok)
const TURN_TICKS = 12;                           // dĺžka otočky (0,24 s)

/* ---- Plátno ----------------------------------------------------------- */
const canvas = document.getElementById('screen');
canvas.width = (W + 2 * BORDER) * SCALE;
canvas.height = (H + 2 * BORDER) * SCALE;
const ctx = canvas.getContext('2d');
ctx.scale(SCALE, SCALE);

/* ---- Zvuk (beeper) ---------------------------------------------------- */
let audio = null;
function beep(freq, ms, type = 'square') {
  if (!audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.value = 0.08;
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + ms / 1000);
}

/* ---- Stav hry --------------------------------------------------------- */
let state = 'title';          // title | play | level | over
let grid, leftFill, rightFill, leftColor, rightColor, rocketRow, facing, bullet;
let rocketY = 0, tilt = 0, turnT = 1;  // animácia: poloha v bodoch, náklon pri presune, priebeh otočky 0..1
let score, level, spawnEvery, spawnTimer, overTimer, levelTimer, borderColor, borderTimer;
let hiScore = Number(localStorage.getItem('kira.hiScore')) || 0;

const randomColor = () => 1 + Math.floor(Math.random() * 7) + (Math.random() < 0.5 ? BRIGHT : 0);

function newGame() {
  rocketRow = Math.floor(PLAY_ROWS / 2);
  facing = 1;                 // 1 = doprava, -1 = doľava
  rocketY = rocketRow * CELL; tilt = 0; turnT = 1;
  score = 0; level = 1;
  spawnEvery = 12;            // tikov medzi pokusmi o nový atribút (12 = 0,24 s)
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
  bullet = null;
  spawnTimer = 50;
  borderColor = BLACK; borderTimer = 0;
  state = 'play';
}

/* Pokus o rast: náhodný riadok a strana. Vyčistená strana riadku už nerastie. */
function spawn() {
  const row = Math.floor(Math.random() * PLAY_ROWS);
  if (Math.random() < 0.5) {
    if (leftFill[row] === 0) return;
    grid[row][leftFill[row]] = leftColor[row];
    leftFill[row]++;
    if (leftFill[row] >= MAX_FILL) gameOver();
  } else {
    if (rightFill[row] === 0) return;
    grid[row][COLS - 1 - rightFill[row]] = rightColor[row];
    rightFill[row]++;
    if (rightFill[row] >= MAX_FILL) gameOver();
  }
}

function gameOver() {
  state = 'over';
  overTimer = 0;
  bullet = null;
  if (score > hiScore) {
    hiScore = score;
    localStorage.setItem('kira.hiScore', String(hiScore));
  }
  beep(110, 600, 'sawtooth');
}

function fire() {
  if (bullet) return;         // naraz len jedna strela
  bullet = { row: rocketRow, dir: facing, x: facing > 0 ? (ROCKET_R + 1) * CELL : ROCKET_L * CELL - 4 };
  beep(1400, 30);
}

function updateBullet() {
  if (!bullet) return;
  bullet.x += bullet.dir * 6;
  const r = bullet.row;
  if (bullet.dir < 0) {
    const front = leftFill[r];                    // atribúty sú v stĺpcoch 0 .. front-1
    if (front > 0 && bullet.x <= front * CELL) {
      grid[r][front - 1] = -1;
      leftFill[r]--;
      hit();
    } else if (bullet.x < -4) bullet = null;
  } else {
    const front = COLS - rightFill[r];            // atribúty sú v stĺpcoch front .. 31
    if (rightFill[r] > 0 && bullet.x + 4 >= front * CELL) {
      grid[r][front] = -1;
      rightFill[r]--;
      hit();
    } else if (bullet.x > W) bullet = null;
  }
}

function hit() {
  bullet = null;
  score += 10 * level;
  borderColor = BLUE; borderTimer = 2;
  beep(220, 40);
  if (leftFill.every(n => n === 0) && rightFill.every(n => n === 0)) {
    /* všetko vystrieľané: ďalšia úroveň, atribúty pribúdajú rýchlejšie */
    level++;
    spawnEvery = Math.max(1, Math.floor(spawnEvery * 0.8));
    state = 'level';
    levelTimer = 0;
    borderColor = BLACK;
    beep(880, 300);
  }
}

/* ---- Ovládanie -------------------------------------------------------- */
const held = {};
let repeatTimer = 0;

function moveRocket(dir) {
  const row = rocketRow + dir;
  if (row >= 0 && row < PLAY_ROWS) rocketRow = row;
}

addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (e.repeat) return;
  held[e.key] = true;

  if (state !== 'play') {
    if (e.key === ' ' && (state === 'title' || (state === 'over' && overTimer > 50))) newGame();
    return;
  }
  switch (e.key) {
    case 'ArrowUp':    moveRocket(-1); repeatTimer = 8; break;
    case 'ArrowDown':  moveRocket(1);  repeatTimer = 8; break;
    case 'ArrowLeft':  turn(-1); break;
    case 'ArrowRight': turn(1);  break;
    case ' ':          fire(); break;
  }
});
addEventListener('keyup', e => { held[e.key] = false; });

/* Otočka: smer pre strelu platí hneď, animácia ju dobehne.
   Zmena smeru počas otočky pokračuje z rovnakého obrazu (priebeh otočky je symetrický). */
function turn(dir) {
  if (dir === facing) return;
  facing = dir;
  turnT = 1 - turnT;
}

/* Plynulý presun medzi riadkami, náklon nosom v smere pohybu, priebeh otočky */
function animateRocket() {
  const d = rocketRow * CELL - rocketY;
  rocketY += Math.abs(d) <= MOVE_SPEED ? d : Math.sign(d) * MOVE_SPEED;
  tilt += (0.22 * Math.sign(d) - tilt) * 0.35;
  if (turnT < 1) turnT = Math.min(1, turnT + 1 / TURN_TICKS);
}

/* ---- Hlavná slučka ---------------------------------------------------- */
function update() {
  if (state === 'play' || state === 'level') animateRocket();
  if (state === 'over') { overTimer++; return; }
  if (state === 'level') { if (++levelTimer >= 100) startLevel(); return; }
  if (state !== 'play') return;

  /* podržaná šípka hore/dole opakuje pohyb */
  if (held.ArrowUp || held.ArrowDown) {
    if (--repeatTimer <= 0) { moveRocket(held.ArrowUp ? -1 : 1); repeatTimer = 4; }
  }

  updateBullet();
  if (state !== 'play') return;

  if (--spawnTimer <= 0) { spawn(); spawnTimer = spawnEvery; }
  if (borderTimer > 0 && --borderTimer === 0) borderColor = BLACK;
}

/* ---- Kreslenie -------------------------------------------------------- */
function text(str, col, row, ink = WHITE + BRIGHT, paper = null) {
  ctx.font = 'bold 8px monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  for (let i = 0; i < str.length; i++) {
    const x = BORDER + (col + i) * CELL, y = BORDER + row * CELL;
    if (paper !== null) { ctx.fillStyle = PALETTE[paper]; ctx.fillRect(x, y, CELL, CELL); }
    ctx.fillStyle = PALETTE[ink];
    ctx.fillText(str[i], x + CELL / 2, y + 0.5);
  }
}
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
function drawJetSide() {
  /* plameň z dýzy */
  const len = 1.6 + Math.random() * 1.4;
  const flame = ctx.createLinearGradient(-8, 0, -8 - len, 0);
  flame.addColorStop(0, '#FFFFA0'); flame.addColorStop(0.4, '#FFB000'); flame.addColorStop(1, 'rgba(255,60,0,0)');
  shape([-7.9, -0.55, -8 - len, 0, -7.9, 0.55], flame);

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

function drawStatus() {
  text(`SKORE ${pad(score)}`, 1, 22, YELLOW + BRIGHT);
  text(`REKORD ${pad(hiScore)}`, 18, 22, CYAN + BRIGHT);
  text(`UROVEN ${level}`, 1, 23, GREEN + BRIGHT);
}

function draw() {
  let border = borderColor;
  if (state === 'over' && overTimer < 50) border = (overTimer >> 2) & 1 ? RED : BLACK;
  ctx.fillStyle = PALETTE[border];
  ctx.fillRect(0, 0, W + 2 * BORDER, H + 2 * BORDER);
  ctx.fillStyle = PALETTE[BLACK];
  ctx.fillRect(BORDER, BORDER, W, H);

  if (state === 'title') {
    centered('K I R A', 4, YELLOW + BRIGHT, RED);
    centered('Planetu Kira napadli', 8, WHITE + BRIGHT);
    centered('ATTRIBUTERS', 10, CYAN + BRIGHT);
    centered('Zastav ich skor, nez', 12, WHITE);
    centered('dosiahnu raketu.', 13, WHITE);
    centered('HORE/DOLE  pohyb', 16, GREEN + BRIGHT);
    centered('VLAVO/VPRAVO  otocenie', 17, GREEN + BRIGHT);
    centered('MEDZERNIK  strela', 18, GREEN + BRIGHT);
    if (hiScore) centered(`REKORD ${pad(hiScore)}`, 20, CYAN);
    if ((performance.now() >> 9) & 1) centered('STLAC MEDZERNIK', 22, BLACK, WHITE + BRIGHT);
    return;
  }

  for (let r = 0; r < PLAY_ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (grid[r][c] >= 0) {
        ctx.fillStyle = PALETTE[grid[r][c]];
        ctx.fillRect(BORDER + c * CELL, BORDER + r * CELL, CELL, CELL);
      }

  if (bullet) {
    ctx.fillStyle = PALETTE[YELLOW + BRIGHT];
    ctx.fillRect(BORDER + bullet.x, BORDER + bullet.row * CELL + 3, 4, 2);
  }
  drawRocket();
  drawStatus();

  if (state === 'level') centered(` UROVEN ${level} `, 10, BLACK, levelTimer & 8 ? CYAN + BRIGHT : YELLOW + BRIGHT);

  if (state === 'over') {
    centered(' KIRA PADLA ', 9, WHITE + BRIGHT, RED);
    if (overTimer > 50) centered(' MEDZERNIK = NOVA HRA ', 11, BLACK, WHITE + BRIGHT);
  }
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
