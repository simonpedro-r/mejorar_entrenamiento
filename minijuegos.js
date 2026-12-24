'use strict';

// Monitos pixelados y los juegos de scrum, line-out y patada a los palos.
// Cada juego tiene start, update, act (toque o espacio) y draw. juego.js los dirige.

// ---------- Monitos ----------

// Cada letra es un color del equipo; el punto es transparente.
const MONO_TOP = [
  '..CCCCCCCC..',
  '.CPPPPPPPPC.',
  '.PPEPPPPEPP.',
  '.PPEPPPPEPP.',
  '.PPPPPPPPPP.',
];
const MONO_POSES = {
  stand: [...MONO_TOP, 'PSSSSSSSSSSP', 'PRRRRRRRRRRP', '.SSSSSSSSSS.', '.HHHHHHHHHH.', '..PP....PP..', '..BB....BB..'],
  runA: [...MONO_TOP, 'PSSSSSSSSSS.', 'PRRRRRRRRRRP', '.SSSSSSSSSSP', '.HHHHHHHHHH.', '.PP......PP.', 'BB........BB'],
  runB: [...MONO_TOP, '.SSSSSSSSSSP', 'PRRRRRRRRRRP', 'PSSSSSSSSSS.', '.HHHHHHHHHH.', '....PPPP....', '....BBBB....'],
  up: ['P.CCCCCCCC.P', 'PCPPPPPPPPCP', 'PPPEPPPPEPPP', '.PPEPPPPEPP.', '.PPPPPPPPPP.', '.SSSSSSSSSS.', '.RRRRRRRRRR.', '.SSSSSSSSSS.', '.HHHHHHHHHH.', '..PP....PP..', '..BB....BB..'],
};
const TEAMS = {
  own: { P: '#f08c50', E: '#141112', C: '#8f1e3d', S: '#ffffff', R: '#6b1029', H: '#141112', B: '#ffffff' },
  rival: { P: '#8cc3b8', E: '#141112', C: '#ffffff', S: '#2a2426', R: '#ffffff', H: '#5b5054', B: '#141112' },
};
const monoCache = new Map();

function monoImage(team, pose) {
  const key = `${team} ${pose}`;
  if (!monoCache.has(key)) {
    const image = document.createElement('canvas');
    image.width = 12;
    image.height = 11;
    const c = image.getContext('2d');
    MONO_POSES[pose].forEach((row, y) => [...row].forEach((letter, x) => {
      if (letter === '.') return;
      c.fillStyle = TEAMS[team][letter];
      c.fillRect(x, y, 1, 1);
    }));
    monoCache.set(key, image);
  }
  return monoCache.get(key);
}

// (x, y) es el centro entre los pies; `size` es el ancho en píxeles.
function drawMono(c, x, y, size, team, pose = 'stand', { tilt = 0, dir = 1 } = {}) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.scale(dir, 1);
  c.imageSmoothingEnabled = false;
  c.drawImage(monoImage(team, pose), -size / 2, (-size * 11) / 12, size, (size * 11) / 12);
  c.restore();
}

const runPose = (step) => (Math.floor(step) % 2 ? 'runA' : 'runB');

// Tribuna con público y pasto. Devuelve la altura del suelo.
function drawStadium(c, ground) {
  const { W, H } = game;
  c.fillStyle = '#4d0b1d';
  c.fillRect(0, 0, W, ground);
  const step = 16;
  for (let row = 0; row < 3; row += 1) {
    for (let x = row % 2 ? 8 : 0, i = row * 7; x < W; x += step, i += 1) {
      const cheer = game.cheer > 0 ? Math.abs(Math.sin(game.time * 12 + i)) * 7 : 0;
      c.fillStyle = ['#7d2a41', '#93465b', '#6a1c31', '#a8677a'][(i * 7 + row * 3) % 4];
      c.fillRect(x + 3, ground - 66 + row * 20 - cheer, 10, 12);
    }
  }
  for (let x = 0, i = 0; x < W; x += 60, i += 1) {
    c.fillStyle = i % 2 ? '#761530' : '#6b1029';
    c.fillRect(x, ground, 61, H - ground);
  }
  c.fillStyle = 'rgb(255 255 255 / .5)';
  c.fillRect(0, ground, W, 2);
}

// Barra con zona buena y aguja; todos los valores van de 0 a 1.
function drawMeter(c, from, to, needle) {
  const { W, H } = game;
  const width = Math.min(W - 40, 440);
  const x = (W - width) / 2;
  const y = H - 38;
  c.fillStyle = '#141112';
  c.fillRect(x - 3, y - 3, width + 6, 26);
  c.fillStyle = '#5b2333';
  c.fillRect(x, y, width, 20);
  c.fillStyle = '#f08c50';
  c.fillRect(x + from * width, y, (to - from) * width, 20);
  c.fillStyle = '#ffffff';
  c.fillRect(x + needle * width - 3, y - 7, 6, 34);
}

// ---------- Puntaje común ----------

function winRound(message) {
  addScore(1);
  game.level += 1;
  game.cheer = 1.2;
  say(message);
}

function loseRound(message) {
  game.lives -= 1;
  say(game.lives ? `${message} ${game.lives === 1 ? 'Te queda 1 vida.' : `Te quedan ${game.lives} vidas.`}` : message);
}

// Muestra el resultado un momento y sigue con la próxima ronda o termina.
function finishRound(round, title, wait = 1.4) {
  Object.assign(round, { step: 'result', title, wait });
}

function updateResult(round, dt, next) {
  round.wait -= dt;
  if (round.wait > 0) return;
  if (game.lives > 0) next();
  else endGame();
}

const MINIS = {};

// ---------- Scrum ----------

MINIS.scrum = {
  start() {
    say('Espera el "¡Ya!" y luego toca cuando la aguja pase por la zona naranja para empujar.');
    this.next();
  },
  next() {
    this.step = 'calls';
    this.clock = 0;
    this.go = 2 + Math.random() * 1.2;
    this.push = 0; // de -1 (pierdes) a 1 (ganas)
    this.shown = 0;
    this.moveZone();
  },
  moveZone() {
    this.half = Math.max(0.07, 0.15 - game.level * 0.008);
    this.zone = this.half + 0.04 + Math.random() * (0.92 - 2 * this.half);
  },
  needle() {
    return 0.5 + Math.sin(this.clock * (2.3 + game.level * 0.16)) * 0.5;
  },
  update(dt) {
    this.shown += (this.push - this.shown) * Math.min(1, dt * 8);
    if (this.step === 'result') {
      updateResult(this, dt, () => this.next());
      return;
    }
    this.clock += dt;
    if (this.step === 'calls') {
      if (this.clock >= this.go) Object.assign(this, { step: 'push', clock: 0 });
      return;
    }
    this.push -= dt * Math.min(0.3, 0.1 + game.level * 0.018);
    if (this.push <= -1) {
      loseRound('El rival los hizo retroceder.');
      finishRound(this, 'Scrum perdido');
    }
  },
  act() {
    if (this.step === 'calls') {
      loseRound('Empujaste antes del "¡Ya!".');
      finishRound(this, 'Falta');
    } else if (this.step === 'push') {
      if (Math.abs(this.needle() - this.zone) <= this.half + 0.01) {
        this.push = Math.min(1, this.push + 0.3);
        this.moveZone();
      } else this.push -= 0.14;
      if (this.push >= 1) {
        winRound('¡Scrum ganado! El próximo rival empuja más fuerte.');
        finishRound(this, '¡Scrum ganado!');
      }
    }
  },
  draw(c) {
    const { W, H } = game;
    const ground = H - 96;
    drawStadium(c, ground);
    const size = Math.min(W / 6.6, H * 0.29);
    const binding = this.step === 'calls' && this.clock < 1;
    const shake = this.step === 'push' ? Math.sin(game.time * 30) * 1.5 : 0;
    const middle = W / 2 + this.shown * W * 0.16 + shake;
    const apart = binding ? size * 0.55 : 0;
    const feet = ground + 26;
    // De atrás hacia adelante: octavo, segunda línea y primera línea.
    for (const [side, team] of [[-1, 'own'], [1, 'rival']]) {
      for (const [back, lift] of [[2.5, -4], [1.62, -12], [1.7, 6], [0.72, -12], [0.8, 6]]) {
        const pose = this.step === 'push' ? runPose(game.time * 7 + back) : 'stand';
        drawMono(c, middle + side * (back * size * 0.82 + apart), feet + lift, size, team, pose, { tilt: -side * (binding ? 0.12 : 0.32), dir: -side });
      }
    }
    drawBall(c, middle, feet + 6, size * 0.2, 0);
    if (this.step === 'calls') {
      text(c, this.clock < 1 ? 'Cuclillas' : this.clock < 2 ? 'Agarre' : 'Quietos…', W / 2, 40, 34);
    } else if (this.step === 'push') {
      if (this.clock < 0.7) text(c, '¡Ya!', W / 2, 40, 46);
      drawMeter(c, this.zone - this.half, this.zone + this.half, this.needle());
    } else text(c, this.title, W / 2, 40, 38);
  },
};

// ---------- Line-out ----------

const JUMP_TIME = 0.95;

MINIS.lineout = {
  start() {
    say('Toca para saltar y atrapar la pelota cuando pase sobre tu saltador. Fíjate si la tiran baja, media o alta.');
    this.next();
  },
  next() {
    const heights = [['Baja', 0.5], ['Media', 0.75], ['Alta', 0.98]];
    const [call, reach] = heights[Math.floor(Math.random() * 3)];
    Object.assign(this, { step: 'wait', call, reach, clock: 0, wait: 0.9 + Math.random() * 1.1, jump: null, caught: false, flight: Math.max(0.75, 1.5 - game.level * 0.06) });
  },
  // Medidas de la escena; dependen del tamaño de la cancha.
  layout() {
    const { W, H } = game;
    const size = clamp(W / 11, 36, 74);
    const feet = H - 34;
    return { size, feet, jumper: W * 0.5, thrower: W * 0.1, stand: feet - size * 0.95, leap: Math.min(H * 0.45, size * 1.9) };
  },
  hands(place) {
    const t = this.jump === null ? 0 : clamp(this.jump / JUMP_TIME, 0, 1);
    return place.stand - Math.sin(t * Math.PI) * place.leap;
  },
  ball(place) {
    const t = this.clock / this.flight; // 1 es justo sobre el saltador
    const from = place.feet - place.size;
    const to = place.stand - this.reach * place.leap;
    const arc = place.leap * 0.35;
    return { x: place.thrower + (place.jumper - place.thrower) * t, y: from + (to - from) * t - arc * 4 * t * (1 - t) * 0.5 };
  },
  update(dt) {
    if (this.jump !== null) this.jump += dt;
    if (this.step === 'result') {
      if (!this.caught) this.clock += dt;
      updateResult(this, dt, () => this.next());
      return;
    }
    if (this.step === 'wait') {
      this.wait -= dt;
      if (this.wait <= 0) Object.assign(this, { step: 'throw', clock: 0 });
      return;
    }
    this.clock += dt;
    const place = this.layout();
    const ball = this.ball(place);
    const near = Math.abs(ball.x - place.jumper) < place.size * 0.45;
    if (this.jump !== null && near && Math.abs(ball.y - this.hands(place)) < place.size * Math.max(0.2, 0.45 - game.level * 0.012)) {
      this.caught = true;
      winRound('¡Line-out ganado! La próxima viene más rápida.');
      finishRound(this, '¡Atrapada!');
    } else if (ball.x > place.jumper + place.size * 0.5) {
      loseRound(this.jump === null ? 'No saltaste a tiempo.' : 'Se les escapó la pelota.');
      finishRound(this, 'La ganó el rival');
    }
  },
  act() {
    // Un solo salto por lanzamiento: hay que elegir bien el momento.
    if (this.step === 'throw' && this.jump === null) this.jump = 0;
  },
  draw(c) {
    const { W, H } = game;
    const place = this.layout();
    const { size, feet, jumper } = place;
    drawStadium(c, H - 78);
    const hands = this.hands(place);
    const lift = place.stand - hands;
    const rivalLift = this.step === 'result' && !this.caught ? Math.sin(clamp((1.4 - this.wait) / 0.9, 0, 1) * Math.PI) * place.leap * 0.8 : 0;
    const rival = jumper + size * 3.1;

    drawMono(c, place.thrower, feet, size, 'own', this.step === 'wait' ? 'up' : 'stand');
    for (const [x, team, up] of [[rival, 'rival', rivalLift], [jumper, 'own', lift]]) {
      drawMono(c, x, feet - up, size, team, up > 2 ? 'up' : 'stand');
      for (const side of [-1, 1]) drawMono(c, x + side * size * 0.72, feet + 8, size, team, up > 2 ? 'up' : 'stand', { dir: -side });
    }

    const r = size * 0.24;
    if (this.step === 'wait') drawBall(c, place.thrower, feet - size - r * 0.4, r, 0);
    else if (this.caught) drawBall(c, jumper, hands - r * 0.3, r, 0);
    else {
      const ball = this.ball(place);
      const taken = this.step === 'result' && ball.x >= rival;
      drawBall(c, taken ? rival : ball.x, taken ? feet - rivalLift - size : ball.y, r, taken ? 0 : this.clock * 9);
    }
    text(c, this.step === 'result' ? this.title : this.call, W / 2, 32, this.step === 'result' ? 36 : 30);
  },
};

// ---------- Patada a los palos ----------

MINIS.palos = {
  start() {
    say('Primer toque: dirección. Segundo toque: fuerza, dentro de la zona naranja.');
    this.next();
  },
  next() {
    const n = game.level - 1;
    Object.assign(this, {
      step: 'aim', clock: Math.random() * 6, meters: Math.min(55, 20 + n * 4), power: 0, fly: 0,
      wind: n < 2 ? 0 : (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * Math.min(34, n * 6)),
    });
    this.need = 0.42 + (this.meters - 20) * 0.0125;
  },
  scene() {
    const { W, H } = game;
    const far = 20 / this.meters; // 1 de cerca, menos de lejos
    const ground = H * 0.56;
    const gap = Math.max(46, clamp(W * 0.2, 90, 130) * (0.35 + 0.65 * far));
    return { ground, gap, bar: ground - 26 - 34 * far, top: 16 + 30 * (1 - far), tee: { x: W / 2, y: H - 62 } };
  },
  aimAt() {
    return game.W / 2 + Math.sin(this.clock * (1 + game.level * 0.06)) * game.W * 0.27;
  },
  update(dt) {
    if (this.step === 'result') updateResult(this, dt, () => this.next());
    else if (this.step === 'aim') this.clock += dt;
    else if (this.step === 'power') this.power = (this.power + dt * (0.75 + game.level * 0.03)) % 1;
    else {
      this.fly += dt / 1.1;
      if (this.fly < 1) return;
      const { gap } = this.scene();
      const inside = Math.abs(this.aim + this.wind - game.W / 2) < gap / 2 - 4;
      const enough = this.power >= this.need;
      if (inside && enough) {
        winRound(`¡Adentro desde ${this.meters} metros!`);
        finishRound(this, '¡Adentro!');
      } else {
        loseRound(!enough ? 'Le faltó fuerza.' : 'Se fue por el costado.');
        finishRound(this, enough ? 'Desviada' : 'Corta');
      }
    }
  },
  act() {
    if (this.step === 'aim') Object.assign(this, { step: 'power', aim: this.aimAt(), power: 0 });
    else if (this.step === 'power') Object.assign(this, { step: 'fly', fly: 0 });
  },
  draw(c) {
    const { W } = game;
    const { ground, gap, bar, top, tee } = this.scene();
    drawStadium(c, ground);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 5;
    const l = W / 2 - gap / 2;
    const r = W / 2 + gap / 2;
    line(c, l, top, l, ground + 4);
    line(c, r, top, r, ground + 4);
    line(c, l, bar, r, bar);

    const size = clamp(W / 11, 38, 58);
    const kicking = this.step === 'fly' && this.fly < 0.25;
    const flying = this.step === 'fly' || this.step === 'result';
    drawMono(c, tee.x - size * (flying ? 0.55 : 1), tee.y + 12, size, 'own',
      kicking ? 'runA' : this.step === 'result' && this.title === '¡Adentro!' ? 'up' : 'stand', { tilt: kicking ? -0.25 : 0 });

    if (flying) {
      const t = Math.min(1, this.fly);
      const end = this.power >= this.need ? (top + bar) / 2 : ground - 6;
      const x = tee.x + (this.aim - tee.x) * t + this.wind * t * t;
      const y = tee.y + (end - tee.y) * t - Math.sin(t * Math.PI) * 40;
      drawBall(c, x, y, 16 - 8 * t, t * 15);
    } else {
      const x = this.step === 'aim' ? this.aimAt() : this.aim;
      const y = (top + bar) / 2;
      c.strokeStyle = 'rgb(255 255 255 / .75)';
      c.lineWidth = 3;
      c.setLineDash([6, 8]);
      line(c, tee.x, tee.y - 14, x, y);
      c.setLineDash([]);
      c.fillStyle = '#f08c50';
      circle(c, x, y, 8);
      drawBall(c, tee.x, tee.y, 16, -1.3);
      if (this.step === 'power') drawMeter(c, this.need, 1, this.power);
    }
    const arrows = this.wind ? `  Viento ${(this.wind > 0 ? '›' : '‹').repeat(Math.ceil(Math.abs(this.wind) / 14))}` : '';
    c.save();
    c.translate(W < 480 ? 78 : 100, 22);
    text(c, `${this.meters} m${arrows}`, 0, 0, 20);
    c.restore();
    if (this.step === 'result') text(c, this.title, W / 2, ground + 26, 36);
  },
};
