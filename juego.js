'use strict';

// Motor de los juegos de la cancha y el partido: correr al try y patear la conversión.
// Los demás juegos y los dibujos de los monitos están en minijuegos.js.
// Usa $, state, commit y las utilidades de app.js, que llama a initGame().

const BASE_R = 13; // radio de un jugador en pantallas chicas; crece con la cancha

const game = {
  mode: 'partido', // partido, scrum, lineout, palos
  phase: 'off', // off, run, down, kick, flight, mini, pause, over
  W: 0, H: 0, r: BASE_R, frame: 0, last: 0, time: 0,
  score: 0, lives: 0, level: 1, cheer: 0,
  keys: new Set(),
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const isValidBest = (n) => Number.isInteger(n) && n >= 0;

// ---------- Récords: `best` es el del partido y `mini` guarda los demás ----------

const MINI_NAMES = ['scrum', 'lineout', 'palos'];
const cleanMini = (mini) => Object.fromEntries(MINI_NAMES.map((name) => [name, isValidBest(mini?.[name]) ? mini[name] : 0]));
const bestOf = (mode, from = state) => (mode === 'partido' ? (isValidBest(from.best) ? from.best : 0) : cleanMini(from.mini)[mode]);

// Junta dos conjuntos de récords y se queda con el mejor de cada juego.
function mergeRecords(a, b) {
  const top = (mode) => Math.max(bestOf(mode, a), bestOf(mode, b));
  return { best: top('partido'), mini: Object.fromEntries(MINI_NAMES.map((name) => [name, top(name)])) };
}

function startingLives() {
  return 3 + Math.min(3, weeklyTotals().at(-1).sessions);
}

// ---------- Ciclo de la partida ----------

function startGame(mode) {
  if (locked) {
    showMessage('Espera a que carguen los entrenamientos de tu cuenta.');
    return;
  }
  $('field').hidden = true;
  $('idle-row').hidden = true;
  $('game').hidden = false;
  Object.assign(game, { mode, score: 0, lives: startingLives(), level: 1, time: 0, cheer: 0, rivals: [], bottle: null });
  sizeGame();
  if (mode === 'partido') startRun();
  else {
    game.phase = 'mini';
    MINIS[mode].start();
  }
  $('canvas').focus({ preventScroll: true });
  $('game').scrollIntoView({ block: 'nearest' });
  loopGame();
}

function closeGame() {
  cancelAnimationFrame(game.frame);
  game.phase = 'off';
  game.keys.clear();
  $('game').hidden = true;
  $('field').hidden = false;
  $('idle-row').hidden = false;
  document.querySelector(`[data-game="${game.mode}"]`).focus({ preventScroll: true });
}

function startRun() {
  Object.assign(game, {
    phase: 'run', distance: 0, length: game.W * 4.2 + 900, x: Math.max(48, game.W * 0.14), y: game.H / 2, target: game.H / 2,
    rivals: [], bottle: null, nextRival: 0.5, nextBottle: 4 + Math.random() * 4, safe: 1, power: 0,
  });
  say(game.level === 1 ? 'Mueve el dedo, el mouse o las flechas ↑ ↓ para esquivar. La botella te hace imparable.'
    : `Fase ${game.level}: los rivales son más rápidos.`);
}

function startKick() {
  const gap = Math.max(52, 104 - game.level * 8);
  const wind = game.level === 1 ? 0 : (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * Math.min(48, game.level * 10));
  Object.assign(game, { phase: 'kick', gap, wind, sweep: Math.random() * 6 });
  const side = wind > 0 ? 'derecha' : 'izquierda';
  say(`¡Try! +5. Toca o pulsa espacio para patear entre los palos.${wind ? ` El viento empuja a la ${side}.` : ''}`);
}

function kick() {
  game.phase = 'flight';
  game.aim = aimX();
  game.land = game.aim + game.wind;
  game.flight = 0;
}

function endGame() {
  game.phase = 'over';
  const record = game.score > bestOf(game.mode);
  if (record) {
    const before = progressSnapshot();
    const mine = game.mode === 'partido' ? { best: game.score } : { mini: { [game.mode]: game.score } };
    if (commit({ ...state, ...mergeRecords(state, mine) })) celebrate(before);
  }
  const points = game.score === 1 ? '1 punto' : `${game.score} puntos`;
  say(record ? `¡Nuevo récord! ${points}.` : `Terminaste con ${points}. Tu récord es ${bestOf(game.mode)}.`);
  $('again').hidden = false;
}

function addScore(points) {
  game.score += points;
  renderHud();
}

function say(text) {
  $('game-note').textContent = text;
  $('again').hidden = true;
  renderHud();
}

function renderHud() {
  $('hud-score').textContent = game.score;
  $('hud-lives').textContent = game.lives;
  $('hud-best').textContent = Math.max(bestOf(game.mode), game.score);
}

function loopGame() {
  cancelAnimationFrame(game.frame);
  game.last = performance.now();
  const tick = (now) => {
    if (game.phase === 'off') return;
    // Un cuadro lento no debe hacer que los rivales atraviesen al jugador.
    updateGame(clamp((now - game.last) / 1000, 0, 0.04));
    game.last = now;
    drawGame();
    game.frame = requestAnimationFrame(tick);
  };
  game.frame = requestAnimationFrame(tick);
}

function pauseGame() {
  if (['off', 'over', 'pause'].includes(game.phase)) return;
  game.resume = game.phase;
  game.phase = 'pause';
}

// ---------- Reglas ----------

function updateGame(dt) {
  if (game.phase === 'pause' || game.phase === 'over') return;
  game.time += dt;
  game.cheer = Math.max(0, game.cheer - dt);
  if (game.phase === 'mini') MINIS[game.mode].update(dt);
  else if (game.phase === 'run') updateRun(dt);
  else if (game.phase === 'down') {
    game.wait -= dt;
    if (game.wait <= 0) {
      if (game.lives > 0) Object.assign(game, { phase: 'run', safe: 1.6 });
      else endGame();
    }
  } else if (game.phase === 'kick') game.sweep += dt * (1.7 + game.level * 0.22);
  else if (game.phase === 'flight') {
    game.flight += dt / 0.9;
    if (game.flight >= 1) {
      const good = Math.abs(game.land - game.W / 2) < game.gap / 2 - 4;
      if (good) addScore(2);
      game.level += 1;
      startRun();
      $('game-note').textContent = `${good ? '¡Adentro! +2.' : 'Afuera por poco.'} Fase ${game.level}: los rivales son más rápidos.`;
    }
  }
}

function updateRun(dt) {
  const boost = game.power > 0 ? 1.35 : 1;
  const speed = (150 + game.W * 0.13) * (1 + Math.min(game.level - 1, 9) * 0.11) * boost;
  game.distance += speed * dt;
  game.safe = Math.max(0, game.safe - dt);
  game.power = Math.max(0, game.power - dt);

  if (game.keys.has('up')) game.target = game.y - 60;
  if (game.keys.has('down')) game.target = game.y + 60;
  const reach = (330 + game.r * 8) * dt;
  game.y = clamp(game.y + clamp(game.target - game.y, -reach, reach), game.r + 4, game.H - game.r - 4);

  const left = game.length - game.distance;
  game.nextRival -= dt;
  if (game.nextRival <= 0 && left > game.W * 0.9) {
    const y = game.r + 6 + Math.random() * (game.H - 2 * game.r - 12);
    // Uno de cada tres sale a la altura del jugador, para que nadie gane quedándose quieto.
    game.rivals.push({ x: game.W + 30, y: Math.random() < 0.34 ? game.y : y, run: 20 + Math.random() * 70, chase: 10 + game.level * 7, hit: false });
    game.nextRival = Math.max(0.34, 0.85 - game.level * 0.06) * (0.75 + Math.random() * 0.5);
  }
  game.nextBottle -= dt;
  if (game.nextBottle <= 0 && !game.bottle && left > game.W * 1.2) {
    game.bottle = { x: game.W + 20, y: 30 + Math.random() * (game.H - 60) };
    game.nextBottle = 7 + Math.random() * 5;
  }

  for (const r of game.rivals) {
    r.x -= (speed + (r.hit ? 0 : r.run)) * dt;
    if (!r.hit && r.x > game.x) r.y += clamp(game.y - r.y, -r.chase * dt, r.chase * dt);
    if (r.hit || Math.hypot(r.x - game.x, r.y - game.y) > game.r * 2 - 3) continue;
    if (game.power > 0) {
      r.hit = true;
    } else if (game.safe === 0) {
      r.hit = true;
      game.lives -= 1;
      Object.assign(game, { phase: 'down', wait: 0.8 });
      renderHud();
      return;
    }
  }
  game.rivals = game.rivals.filter((r) => r.x > -40);

  if (game.bottle) {
    game.bottle.x -= speed * dt;
    if (Math.hypot(game.bottle.x - game.x, game.bottle.y - game.y) < game.r + 14) {
      game.power = 3;
      game.bottle = null;
    } else if (game.bottle.x < -30) game.bottle = null;
  }

  if (left <= 0) {
    addScore(5);
    startKick();
  }
}

const aimX = () => game.W / 2 + Math.sin(game.sweep) * game.W * 0.36;

// ---------- Dibujo ----------

function sizeGame() {
  const canvas = $('canvas');
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const { clientWidth: W, clientHeight: H } = canvas;
  if (!W) return;
  // Al girar el celular se conserva la posición relativa.
  if (game.W && game.phase !== 'off') {
    for (const item of [game, game.bottle, ...(game.rivals || [])]) if (item) item.y *= H / game.H;
    game.target *= H / game.H;
  }
  Object.assign(game, { W, H, r: BASE_R * clamp(W / 620, 1, 1.6) });
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  canvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
}

function drawGame() {
  const c = $('canvas').getContext('2d');
  const { W, H } = game;
  const phase = game.phase === 'pause' ? game.resume : game.phase;
  c.clearRect(0, 0, W, H);
  if (game.mode !== 'partido') MINIS[game.mode].draw(c);
  else if (phase === 'kick' || phase === 'flight') drawKick(c, phase);
  else drawRun(c, phase);
  if (game.phase === 'pause') drawBanner(c, 'Pausa', 'Toca para seguir');
  else if (phase === 'over') drawBanner(c, game.score === 1 ? '1 punto' : `${game.score} puntos`, 'Fin del juego');
  else if (phase === 'down') drawBanner(c, '¡Tackle!', game.lives ? (game.lives === 1 ? 'Te queda 1 vida' : `Te quedan ${game.lives} vidas`) : 'Sin vidas');
}

function drawRun(c, phase) {
  const { W, H, distance, length } = game;
  const stripe = 90;
  for (let i = Math.floor(distance / stripe); i * stripe - distance < W; i += 1) {
    c.fillStyle = i % 2 ? '#761530' : '#6b1029';
    c.fillRect(i * stripe - distance, 0, stripe + 1, H);
  }
  c.strokeStyle = 'rgb(255 255 255 / .35)';
  c.lineWidth = 2;
  for (let i = Math.floor(distance / 450); i * 450 - distance < W; i += 1) {
    c.setLineDash(i % 2 ? [8, 8] : []);
    line(c, i * 450 - distance, 0, i * 450 - distance, H);
  }
  c.setLineDash([]);

  const tryLine = game.x + length - distance;
  if (tryLine < W + 60) {
    c.fillStyle = 'rgb(255 255 255 / .12)';
    c.fillRect(tryLine, 0, W, H);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 5;
    line(c, tryLine, 0, tryLine, H);
    c.save();
    c.translate(tryLine + 40, H / 2);
    c.rotate(Math.PI / 2);
    text(c, 'TRY', 0, 0, 34);
    c.restore();
  }

  if (game.bottle) drawBottle(c, game.bottle.x, game.bottle.y);
  for (const r of game.rivals) drawRunner(c, r.x, r.y, -1, 'rival', r.hit, r.x);
  if (game.power > 0) {
    c.fillStyle = `rgb(255 255 255 / ${game.power < 0.8 && Math.floor(game.time * 10) % 2 ? 0.1 : 0.28})`;
    circle(c, game.x, game.y, game.r + 12);
  }
  // Parpadea mientras no lo pueden tacklear.
  c.globalAlpha = game.safe > 0 && phase === 'run' && Math.floor(game.time * 10) % 2 ? 0.45 : 1;
  drawRunner(c, game.x, game.y, 1, 'own', phase === 'down' || phase === 'over', distance);
  c.globalAlpha = 1;

  c.fillStyle = 'rgb(0 0 0 / .35)';
  c.fillRect(0, H - 5, W, 5);
  c.fillStyle = '#ffffff';
  c.fillRect(0, H - 5, W * clamp(distance / length, 0, 1), 5);
}

// Monito corriendo; `dir` es hacia dónde va y `step` marca el ritmo de los pasos.
function drawRunner(c, x, y, dir, team, fallen, step) {
  const size = game.r * 2.7;
  drawMono(c, x, y + size * 0.46, size, team, fallen ? 'stand' : runPose(step / 28), { dir, tilt: fallen ? 1.3 : 0 });
  if (dir > 0 && !fallen) drawBall(c, x + size * 0.36, y + size * 0.12, size * 0.2, 0.4);
}

function drawBall(c, x, y, r, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = '#ffffff';
  c.strokeStyle = '#141112';
  c.lineWidth = Math.max(1, r / 9);
  c.beginPath();
  c.ellipse(0, 0, r, r * 0.62, 0, 0, 7);
  c.fill();
  c.stroke();
  line(c, -r * 0.4, 0, r * 0.4, 0);
  for (const i of [-0.25, 0, 0.25]) line(c, i * r, -r * 0.16, i * r, r * 0.16);
  c.restore();
}

function drawBottle(c, x, y) {
  const lift = Math.sin(game.time * 5) * 3;
  c.fillStyle = 'rgb(255 255 255 / .2)';
  circle(c, x, y + lift, 18);
  c.fillStyle = '#8fd3ff';
  c.beginPath();
  c.roundRect(x - 6, y - 8 + lift, 12, 20, 4);
  c.fill();
  c.fillStyle = '#ffffff';
  c.fillRect(x - 3, y - 13 + lift, 6, 5);
}

function drawKick(c, phase) {
  const { W, H } = game;
  const bar = H * 0.42;
  for (let i = 0; i < 6; i += 1) {
    c.fillStyle = i % 2 ? '#761530' : '#6b1029';
    c.fillRect(0, bar + 20 + (i * (H - bar)) / 6, W, (H - bar) / 6 + 1);
  }
  c.fillStyle = '#4d0b1d';
  c.fillRect(0, 0, W, bar + 20);

  c.strokeStyle = '#ffffff';
  c.lineWidth = 5;
  const l = W / 2 - game.gap / 2;
  const r = W / 2 + game.gap / 2;
  line(c, l, 14, l, bar + 22);
  line(c, r, 14, r, bar + 22);
  line(c, l, bar - 8, r, bar - 8);

  const from = { x: W / 2, y: H - 30 };
  if (phase === 'kick') {
    const x = aimX();
    c.strokeStyle = 'rgb(255 255 255 / .75)';
    c.lineWidth = 3;
    c.setLineDash([6, 8]);
    line(c, from.x, from.y - 16, x, 52);
    c.setLineDash([]);
    c.fillStyle = '#ffffff';
    circle(c, x, 46, 7);
    drawBall(c, from.x, from.y, 18, -1.3);
  } else {
    const t = Math.min(1, game.flight);
    // El viento actúa cada vez más durante el vuelo.
    const x = from.x + (game.aim - from.x) * t + game.wind * t * t;
    const y = from.y + (46 - from.y) * t - Math.sin(t * Math.PI) * 26;
    drawBall(c, x, y, 18 - 9 * t, -1.3 + t * 14);
  }
  if (game.wind) {
    const arrows = (game.wind > 0 ? '›' : '‹').repeat(Math.ceil(Math.abs(game.wind) / 20));
    text(c, `Viento ${arrows}`, W < 480 ? 62 : 80, H - 28, 20);
  }
}

function drawBanner(c, title, detail) {
  const { W, H } = game;
  c.fillStyle = 'rgb(20 17 18 / .72)';
  c.fillRect(0, H / 2 - 50, W, 100);
  text(c, title, W / 2, H / 2 - 12, 40);
  text(c, detail, W / 2, H / 2 + 26, 19);
}

function line(c, x1, y1, x2, y2) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

function circle(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
}

function text(c, value, x, y, size) {
  c.fillStyle = '#ffffff';
  c.font = `700 ${size}px Bahnschrift, "DIN Condensed", "Roboto Condensed", "Arial Narrow", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(value, x, y);
}

// ---------- Controles ----------

function initGame() {
  const canvas = $('canvas');
  for (const button of document.querySelectorAll('[data-game]')) button.addEventListener('click', () => startGame(button.dataset.game));
  $('field').addEventListener('click', () => startGame('partido'));
  $('again').addEventListener('click', () => startGame(game.mode));
  $('quit').addEventListener('click', closeGame);

  const follow = (event) => { game.target = event.clientY - canvas.getBoundingClientRect().top; };
  const act = () => {
    if (game.phase === 'pause') {
      game.phase = game.resume;
      return true;
    }
    if (game.phase === 'mini') {
      MINIS[game.mode].act();
      return true;
    }
    if (game.phase === 'kick') {
      kick();
      return true;
    }
    return false;
  };
  canvas.addEventListener('pointerdown', (event) => { if (!act()) follow(event); });
  canvas.addEventListener('pointermove', follow);

  const names = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down' };
  canvas.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeGame();
    else if (names[event.key]) game.keys.add(names[event.key]);
    else if (event.key === ' ' || event.key === 'Enter') { if (!event.repeat) act(); }
    else return;
    event.preventDefault();
  });
  canvas.addEventListener('keyup', (event) => {
    if (!names[event.key]) return;
    game.keys.delete(names[event.key]);
    game.target = game.y;
  });
  canvas.addEventListener('blur', () => { game.keys.clear(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  window.addEventListener('resize', () => { if (game.phase !== 'off') sizeGame(); });
}
