'use strict';

// Para agregar o quitar tipos de entrenamiento, edita esta lista.
const TYPES = ['Entrenamiento de equipo', 'Técnica individual', 'Gimnasio', 'Velocidad y resistencia', 'Partido', 'Recuperación'];
const STORAGE_KEY = 'rugby-entrenamientos';
const WEEKS = 8;

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('es');

let editingId = null;
let state = loadState();

// ---------- Datos ----------

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parseDate(value);
  return !isNaN(d) && toISO(d) === value;
}

function isValidSession(s) {
  return s && typeof s === 'object' && isValidDate(s.date) && TYPES.includes(s.type)
    && Number.isInteger(s.minutes) && s.minutes >= 1 && s.minutes <= 600
    && Number.isInteger(s.effort) && s.effort >= 1 && s.effort <= 10
    && typeof s.notes === 'string';
}

function isValidGoal(goal) {
  return Number.isInteger(goal) && goal >= 1 && goal <= 14;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.sessions)) return saved;
  } catch (error) {
    console.error('No se pudieron leer los datos guardados', error);
  }
  return { goal: 3, sessions: [] };
}

// Solo cambia el estado en memoria si se pudo guardar.
function commit(next) {
  if (locked) {
    showMessage('Espera a que carguen los entrenamientos de tu cuenta.');
    return false;
  }
  if (cloud) {
    pushToCloud(state, next);
    state = next;
    render();
    return true;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (error) {
    console.error(error);
    showMessage('No se pudo guardar: el navegador bloqueó el almacenamiento.');
    return false;
  }
  state = next;
  render();
  return true;
}

// ---------- Fechas (siempre en hora local, semanas de lunes a domingo) ----------

function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toISO(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function weekStart(date) {
  return addDays(date, -((date.getDay() + 6) % 7));
}

function weeklyTotals() {
  const current = weekStart(new Date());
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const start = addDays(current, (i - WEEKS + 1) * 7);
    return { key: toISO(start), start, sessions: 0, minutes: 0, load: 0 };
  });
  const byKey = new Map(weeks.map((w) => [w.key, w]));
  for (const s of state.sessions) {
    const week = byKey.get(toISO(weekStart(parseDate(s.date))));
    if (!week) continue;
    week.sessions += 1;
    week.minutes += s.minutes;
    week.load += s.minutes * s.effort;
  }
  return weeks;
}

// ---------- Interfaz ----------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

let messageTimer;
function showMessage(text) {
  $('message').textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $('message').textContent = ''; }, 4000);
}

function duration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function difference(now, before, format) {
  if (now === before) return 'Igual que la semana pasada';
  return `${format(Math.abs(now - before))} ${now > before ? 'más' : 'menos'} que la semana pasada`;
}

function shortDate(date) {
  return date.toLocaleDateString('es', { day: 'numeric', month: 'short' });
}

function render() {
  const weeks = weeklyTotals();
  renderStats(weeks);
  renderChart(weeks);
  renderHistory();
  renderProgress();
}

function renderStats(weeks) {
  const [previous, current] = weeks.slice(-2);
  $('goal').value = state.goal;
  $('stat-sessions').textContent = `${current.sessions} de ${state.goal}`;
  const done = Math.min(current.sessions, state.goal);
  const left = state.goal - done;
  $('field').setAttribute('aria-valuemax', state.goal);
  $('field').setAttribute('aria-valuenow', done);
  $('field').style.setProperty('--progress', done / state.goal);
  $('field').classList.toggle('done', left === 0);
  $('goal-note').textContent = left === 0
    ? '¡Try! Cumpliste la meta de la semana.'
    : `Te ${left === 1 ? 'falta 1 sesión' : `faltan ${left} sesiones`} para llegar al try.`;
  $('stat-minutes').textContent = duration(current.minutes);
  $('stat-minutes-diff').textContent = difference(current.minutes, previous.minutes, duration);
  $('stat-load').textContent = fmt(current.load);
  $('stat-load-diff').textContent = difference(current.load, previous.load, fmt);
}

function niceMax(value) {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 6, 8, 10].map((n) => n * power).find((n) => n >= value);
}

function renderChart(weeks) {
  const metric = $('metric').value;
  const label = $('metric').selectedOptions[0].text;
  const box = $('chart');
  const width = Math.max(box.clientWidth, 260);
  const height = width < 420 ? 260 : 340;
  const area = { left: 44, right: width - 4, top: 24, bottom: height - 28 };
  const max = niceMax(Math.max(...weeks.map((w) => w[metric])));
  const y = (v) => area.bottom - (v / max) * (area.bottom - area.top);
  const slot = (area.right - area.left) / WEEKS;
  const barWidth = Math.min(40, slot * 0.6);

  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${label} por semana, últimas ${WEEKS} semanas` });
  for (const tick of [0, max / 2, max]) {
    svg.append(
      svgEl('line', { class: 'grid', x1: area.left, x2: area.right, y1: y(tick), y2: y(tick) }),
      svgEl('text', { x: area.left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, fmt(tick)),
    );
  }

  const tooltip = el('div', 'tooltip');
  tooltip.hidden = true;

  weeks.forEach((week, i) => {
    const center = area.left + slot * (i + 0.5);
    const value = week[metric];
    const group = svgEl('g', { class: i === WEEKS - 1 ? 'week now' : 'week' });
    if (value) {
      const top = y(value);
      const left = center - barWidth / 2;
      const r = Math.min(4, area.bottom - top);
      group.append(svgEl('path', {
        class: 'bar',
        d: `M${left},${area.bottom}V${top + r}q0,${-r} ${r},${-r}h${barWidth - 2 * r}q${r},0 ${r},${r}V${area.bottom}Z`,
      }));
    }
    // En pantallas angostas se muestra una fecha de cada dos.
    if (slot >= 48 || (WEEKS - 1 - i) % 2 === 0) {
      group.append(svgEl('text', { x: center, y: height - 8, 'text-anchor': 'middle' }, shortDate(week.start)));
    }
    if (i === WEEKS - 1 && value) {
      group.append(svgEl('text', { class: 'value', x: center, y: y(value) - 8, 'text-anchor': 'middle' }, fmt(value)));
    }
    group.append(svgEl('rect', { class: 'hit', x: center - slot / 2, y: 0, width: slot, height }));
    group.addEventListener('pointerenter', () => {
      tooltip.textContent = `Semana del ${shortDate(week.start)}: ${fmt(value)} (${label.toLowerCase()})`;
      tooltip.hidden = false;
      const half = tooltip.offsetWidth / 2;
      tooltip.style.left = `${Math.max(half, Math.min(center, width - half))}px`;
    });
    group.addEventListener('pointerleave', () => { tooltip.hidden = true; });
    svg.append(group);
  });
  box.replaceChildren(svg, tooltip);

  $('week-table').replaceChildren(...[...weeks].reverse().map((w) => {
    const row = el('tr');
    row.append(el('td', '', shortDate(w.start)), el('td', '', fmt(w.sessions)), el('td', '', fmt(w.minutes)), el('td', '', fmt(w.load)));
    return row;
  }));
}

function renderHistory() {
  const filter = $('filter').value;
  const sessions = state.sessions
    .filter((s) => !filter || s.type === filter)
    .sort((a, b) => b.date.localeCompare(a.date));

  $('history').replaceChildren(...sessions.map((s) => {
    const item = el('li');
    const entry = el('div', 'entry');
    const date = parseDate(s.date).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    entry.append(el('p', 'kind', s.type), el('p', 'detail', `${date}, ${duration(s.minutes)}`));
    if (s.notes) entry.append(el('p', 'notes', s.notes));

    const badge = el('div', 'date');
    badge.setAttribute('aria-hidden', 'true');
    badge.append(el('span', 'day', parseDate(s.date).getDate()), parseDate(s.date).toLocaleDateString('es', { month: 'short' }));

    const effort = el('div', 'detail', `Esfuerzo ${s.effort} de 10`);
    const meter = el('div', 'meter');
    meter.setAttribute('aria-hidden', 'true');
    for (let n = 1; n <= 10; n += 1) meter.append(el('i', n <= s.effort ? 'on' : ''));
    effort.append(meter);

    const actions = el('div', 'actions');
    const edit = el('button', '', 'Editar');
    const remove = el('button', '', 'Eliminar');
    edit.setAttribute('aria-label', `Editar ${s.type} del ${date}`);
    remove.setAttribute('aria-label', `Eliminar ${s.type} del ${date}`);
    edit.addEventListener('click', () => startEdit(s));
    remove.addEventListener('click', () => removeSession(s, date));
    actions.append(edit, remove);
    item.append(badge, entry, effort, actions);
    return item;
  }));

  $('empty').hidden = sessions.length > 0;
  $('empty').textContent = locked ? (['error', 'offline'].includes(accountState) ? 'Tus entrenamientos no están disponibles ahora.' : 'Cargando tus entrenamientos…')
    : state.sessions.length
    ? 'No hay entrenamientos de este tipo.'
    : 'Todavía no hay entrenamientos. Registra el primero en el formulario.';
}

// ---------- Formulario ----------

function resetForm() {
  editingId = null;
  $('form').reset();
  $('date').value = toISO(new Date());
  $('effort-value').textContent = $('effort').value;
  $('form-title').textContent = 'Registrar entrenamiento';
  $('submit').textContent = 'Guardar';
  $('cancel').hidden = true;
}

function startEdit(session) {
  editingId = session.id;
  for (const field of ['date', 'type', 'minutes', 'effort', 'notes']) $(field).value = session[field];
  $('effort-value').textContent = session.effort;
  $('form-title').textContent = 'Editar entrenamiento';
  $('submit').textContent = 'Guardar cambios';
  $('cancel').hidden = false;
  $('form-title').scrollIntoView({ block: 'center' });
  $('date').focus({ preventScroll: true });
}

function removeSession(session, date) {
  if (!confirm(`¿Eliminar "${session.type}" del ${date}? No se puede deshacer.`)) return;
  if (!commit({ ...state, sessions: state.sessions.filter((s) => s.id !== session.id) })) return;
  if (editingId === session.id) resetForm();
  showMessage('Entrenamiento eliminado');
}

$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const session = {
    id: editingId || newId(),
    date: $('date').value,
    type: $('type').value,
    minutes: Number($('minutes').value),
    effort: Number($('effort').value),
    notes: $('notes').value.trim(),
  };
  // Si se eliminó en otro dispositivo mientras se editaba, se vuelve a agregar.
  const sessions = state.sessions.some((s) => s.id === editingId)
    ? state.sessions.map((s) => (s.id === editingId ? session : s))
    : [...state.sessions, session];
  const before = progressSnapshot();
  if (!commit({ ...state, sessions })) return;
  if (!celebrate(before)) showMessage(editingId ? 'Cambios guardados' : 'Entrenamiento guardado');
  resetForm();
});

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

$('cancel').addEventListener('click', resetForm);
$('effort').addEventListener('input', () => { $('effort-value').textContent = $('effort').value; });
$('metric').addEventListener('change', render);
$('filter').addEventListener('change', renderHistory);
$('goal').addEventListener('change', () => {
  const goal = Number($('goal').value);
  if (isValidGoal(goal)) {
    if (!commit({ ...state, goal })) $('goal').value = state.goal;
  } else {
    $('goal').value = state.goal;
    showMessage('La meta debe ser un número entero entre 1 y 14.');
  }
});

// ---------- Copia de seguridad ----------

$('export').addEventListener('click', () => {
  if (locked) {
    showMessage('Espera a que carguen los entrenamientos de tu cuenta.');
    return;
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  const link = el('a');
  link.href = url;
  link.download = `entrenamientos-rugby-${toISO(new Date())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async () => {
  const file = $('import-file').files[0];
  $('import-file').value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    data = null;
  }
  if (!data || !isValidGoal(data.goal) || !Array.isArray(data.sessions) || !data.sessions.every(isValidSession)) {
    showMessage('Ese archivo no es una copia válida. Tus datos no cambiaron.');
    return;
  }
  if (state.sessions.length && !confirm(`La copia tiene ${data.sessions.length} entrenamientos y reemplazará los ${state.sessions.length} actuales. ¿Continuar?`)) return;
  const sessions = data.sessions.map(({ date, type, minutes, effort, notes }) => ({ id: newId(), date, type, minutes, effort, notes }));
  if (!commit({ goal: data.goal, sessions, ...mergeRecords(state, data) })) return;
  resetForm();
  showMessage('Copia restaurada');
});

// ---------- Inicio ----------

$('type').append(...TYPES.map((t) => new Option(t, t)));
$('filter').append(new Option('Todos los tipos', ''), ...TYPES.map((t) => new Option(t, t)));
resetForm();
initGame();
if (locked) state = { goal: 3, sessions: [] };
render();
startAccount();

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => renderChart(weeklyTotals()), 100);
});
// Mantiene sincronizadas dos pestañas abiertas.
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return;
  if (cloud || locked) {
    if (accountState === 'in') renderAccount();
    return;
  }
  state = loadState();
  render();
});
