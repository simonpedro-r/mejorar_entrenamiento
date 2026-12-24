'use strict';

// Racha, logros y celebraciones. Usa `state` y las utilidades de app.js.

// Para agregar un logro: nombre, qué hay que hacer, cuánto se lleva y la meta.
const BADGES = [
  ['Debut', 'Registra tu primer entrenamiento', (d) => d.sessions, 1],
  ['Día de partido', 'Registra un partido', (d) => d.matches, 1],
  ['Semana redonda', 'Cumple la meta de una semana', (d) => d.goodWeeks, 1],
  ['Titular', 'Registra 10 entrenamientos', (d) => d.sessions, 10],
  ['Imparable', 'Cumple la meta 4 semanas seguidas', (d) => d.bestStreak, 4],
  ['Todoterreno', 'Registra 5 tipos de entrenamiento distintos', (d) => d.types, 5],
  ['Motor', 'Suma 1.000 minutos', (d) => d.minutes, 1000],
  ['Goleador', 'Haz 21 puntos en el partido', (d) => d.best, 21],
  ['Primera línea', 'Gana 5 scrums en un juego', (d) => d.mini.scrum, 5],
  ['Torre', 'Gana 8 line-outs en un juego', (d) => d.mini.lineout, 8],
  ['Botín de oro', 'Mete 6 patadas en un juego', (d) => d.mini.palos, 6],
];

function progressSnapshot() {
  const perWeek = new Map();
  for (const s of state.sessions) {
    const key = toISO(weekStart(parseDate(s.date)));
    perWeek.set(key, (perWeek.get(key) || 0) + 1);
  }
  const met = (date) => (perWeek.get(toISO(date)) || 0) >= state.goal;
  const thisWeek = weekStart(new Date());

  // La semana en curso suma si ya se cumplió, pero no corta la racha si aún falta.
  let streak = met(thisWeek) ? 1 : 0;
  for (let week = addDays(thisWeek, -7); met(week); week = addDays(week, -7)) streak += 1;

  let bestStreak = 0;
  const goodWeeks = [...perWeek.keys()].filter((key) => met(parseDate(key)));
  for (const key of goodWeeks) {
    let run = 1;
    for (let week = addDays(parseDate(key), -7); met(week); week = addDays(week, -7)) run += 1;
    bestStreak = Math.max(bestStreak, run);
  }

  const data = {
    sessions: state.sessions.length,
    matches: state.sessions.filter((s) => s.type === 'Partido').length,
    types: new Set(state.sessions.map((s) => s.type)).size,
    minutes: state.sessions.reduce((sum, s) => sum + s.minutes, 0),
    goodWeeks: goodWeeks.length,
    best: state.best || 0,
    mini: cleanMini(state.mini),
    bestStreak,
  };
  return { ...data, streak, weekMet: met(thisWeek), unlocked: BADGES.filter(([, , value, goal]) => value(data) >= goal).map(([name]) => name) };
}

function renderProgress() {
  const data = progressSnapshot();
  $('stat-streak').textContent = data.streak === 1 ? '1 semana' : `${data.streak} semanas`;
  $('stat-streak-note').textContent = data.weekMet ? 'Seguidas cumpliendo la meta'
    : data.streak ? 'Cumple la meta para no perderla' : 'Cumple la meta y empieza una';
  $('badge-count').textContent = `${data.unlocked.length} de ${BADGES.length}`;
  $('badges').replaceChildren(...BADGES.map(([name, task, value, goal], i) => {
    const now = Math.min(value(data), goal);
    const done = now >= goal;
    const item = el('li', done ? 'badge on' : 'badge');
    const shirt = svgEl('svg', { viewBox: '0 0 64 60', 'aria-hidden': 'true' });
    shirt.append(
      svgEl('path', { d: 'M22 4 4 14l6 16 8-4v30h28V26l8 4 6-16L42 4c-3 6-17 6-20 0Z' }),
      svgEl('text', { x: 32, y: 45, 'text-anchor': 'middle' }, i + 1),
    );
    const body = el('div');
    body.append(el('strong', '', name), el('span', '', task), el('small', '', done ? 'Conseguido' : `${fmt(now)} de ${fmt(goal)}`));
    item.append(shirt, body);
    return item;
  }));
}

// Compara con lo que había antes, celebra lo nuevo y devuelve el mensaje, si lo hay.
function celebrate(before) {
  const now = progressSnapshot();
  const fresh = now.unlocked.filter((name) => !before.unlocked.includes(name));
  const lines = [];
  if (now.weekMet && !before.weekMet) lines.push('¡Try! Cumpliste la meta de la semana.');
  if (fresh.length) lines.push(`${fresh.length === 1 ? 'Nuevo logro' : 'Nuevos logros'}: ${fresh.join(', ')}.`);
  if (!lines.length) return '';
  throwConfetti();
  showMessage(lines.join(' '));
  return lines.join(' ');
}

function throwConfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = el('div', 'confetti');
  box.setAttribute('aria-hidden', 'true');
  const colors = ['#8f1e3d', '#ffffff', '#141112', '#ecccd4'];
  for (let i = 0; i < 70; i += 1) {
    const piece = el('i');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.animate([
      { transform: 'translateY(-20px) rotate(0deg)' },
      { transform: `translate(${(Math.random() - 0.5) * 200}px, 105vh) rotate(${360 + Math.random() * 900}deg)` },
    ], { duration: 1800 + Math.random() * 1500, delay: Math.random() * 300, easing: 'cubic-bezier(.3, .2, .7, 1)', fill: 'both' });
    box.append(piece);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3800);
}
