'use strict';

// Cuenta de Google y sincronización con Firestore. Usa `state`, `render` y las
// utilidades de app.js, que se carga después y llama a startAccount().

const SITE = 'https://simonpedro-r.github.io/mejorar_entrenamiento/';
// Comparte proyecto, dominio y sesión con la ticketera: usa la misma versión del SDK
// en ambas, porque también comparten la copia sin conexión guardada en el navegador.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';
// Identifica el proyecto; no es secreta. El acceso lo limitan las reglas de Firestore.
const FIREBASE = {
  apiKey: 'AIzaSyDzitZnezbk70vm9gHxlWZjC9iOrgJ4hpo',
  authDomain: 'tickets-ab351.firebaseapp.com',
  projectId: 'tickets-ab351',
  appId: '1:461507877220:web:b9cd60893a1ba8273e0271',
};
const ACCOUNT_KEY = 'rugby-cuenta'; // indica que este navegador ya entró con una cuenta
const IS_FILE = location.protocol === 'file:';

let fb = null;     // módulos de Firebase ya cargados
let cloud = null;  // sesión abierta
let locked = !IS_FILE && !!localStorage.getItem(ACCOUNT_KEY); // esperando los datos de la cuenta
let accountState = IS_FILE ? 'file' : 'connecting';
let accountError = '';

async function startAccount() {
  renderAccount();
  if (IS_FILE) return;
  try {
    const [app, auth, store] = await Promise.all(['app', 'auth', 'firestore'].map((m) => import(`${SDK}${m}.js`)));
    const instance = app.initializeApp(FIREBASE);
    const localCache = store.persistentLocalCache({ tabManager: store.persistentMultipleTabManager() });
    fb = { auth, store, session: auth.getAuth(instance), db: store.initializeFirestore(instance, { localCache }) };
    fb.session.languageCode = 'es';
    auth.onAuthStateChanged(fb.session, (user) => (user ? openAccount(user) : closeAccount()));
  } catch (error) {
    console.error(error);
    accountState = 'offline';
    renderAccount();
    render();
  }
}

// ---------- Datos de la cuenta ----------

function cleanSession(s) {
  if (!s || !isValidDate(s.date) || typeof s.type !== 'string' || !(s.minutes > 0) || !(s.effort > 0)) return null;
  return {
    id: typeof s.id === 'string' && /^[\w-]{1,64}$/.test(s.id) ? s.id : newId(),
    date: s.date, type: s.type, minutes: Number(s.minutes), effort: Number(s.effort), notes: String(s.notes ?? ''),
  };
}
const cleanSessions = (list) => list.map(cleanSession).filter(Boolean);

function openAccount(user) {
  if (cloud?.user.uid === user.uid) return;
  cloud?.stop();
  localStorage.setItem(ACCOUNT_KEY, '1');
  locked = true;
  accountState = 'in';
  const { collection, doc, onSnapshot } = fb.store;
  cloud = {
    user,
    status: 'loading',
    hasGoal: false,
    sessions: collection(fb.db, 'users', user.uid, 'entrenamientos'),
    settings: doc(fb.db, 'users', user.uid, 'ajustes', 'rugby'),
  };
  replaceState({ goal: 3, sessions: [] });
  renderAccount();

  const stopSessions = onSnapshot(cloud.sessions, { includeMetadataChanges: true }, (snap) => {
    const { fromCache, hasPendingWrites } = snap.metadata;
    cloud.status = fromCache ? 'offline' : hasPendingWrites ? 'saving' : 'saved';
    // Una lista vacía sin conexión puede ser solo que aún no se ha descargado.
    if (!(fromCache && snap.empty)) locked = false;
    if (!locked) replaceState({ ...state, sessions: cleanSessions(snap.docs.map((d) => ({ ...d.data(), id: d.id }))) });
    renderAccount();
  }, accountFailed);
  const stopSettings = onSnapshot(cloud.settings, (snap) => {
    const { goal, best, mini } = snap.data() || {};
    cloud.hasGoal = isValidGoal(goal);
    replaceState({ ...state, goal: cloud.hasGoal ? goal : state.goal, best: isValidBest(best) ? best : 0, mini: cleanMini(mini) });
  }, accountFailed);
  cloud.stop = () => { stopSessions(); stopSettings(); };
}

function closeAccount() {
  cloud?.stop();
  cloud = null;
  localStorage.removeItem(ACCOUNT_KEY);
  locked = false;
  accountState = 'out';
  replaceState(loadState());
  renderAccount();
}

function accountFailed(error) {
  console.error(error);
  locked = true;
  accountState = 'error';
  accountError = error.code === 'permission-denied'
    ? 'Firebase no dio acceso a tus entrenamientos. Revisa que las reglas de Firestore estén publicadas.'
    : 'No se pudieron cargar los entrenamientos de tu cuenta.';
  replaceState({ goal: 3, sessions: [] });
  renderAccount();
}

// Muestra datos que llegan de la cuenta solo si son distintos, para no perder el foco.
function replaceState(next) {
  const flat = (s) => JSON.stringify([locked, s.goal, s.best || 0, cleanMini(s.mini), cleanSessions(s.sessions).sort((a, b) => (a.id < b.id ? -1 : 1))]);
  const changed = flat(state) !== flat(next) || locked !== replaceState.locked;
  replaceState.locked = locked;
  state = next;
  if (changed) render();
}

// Envía solo lo que cambió. Sin conexión queda en cola y se sube al reconectar.
function pushToCloud(before, after) {
  const { doc, writeBatch } = fb.store;
  const old = new Map(cleanSessions(before.sessions).map((s) => [s.id, JSON.stringify(s)]));
  const ops = [];
  for (const s of cleanSessions(after.sessions)) {
    if (old.get(s.id) !== JSON.stringify(s)) ops.push((b) => b.set(doc(cloud.sessions, s.id), s));
    old.delete(s.id);
  }
  for (const id of old.keys()) ops.push((b) => b.delete(doc(cloud.sessions, id)));
  const settings = {};
  if (before.goal !== after.goal) settings.goal = after.goal;
  if ((before.best || 0) !== (after.best || 0)) settings.best = after.best || 0;
  if (JSON.stringify(cleanMini(before.mini)) !== JSON.stringify(cleanMini(after.mini))) settings.mini = cleanMini(after.mini);
  if (Object.keys(settings).length) ops.push((b) => b.set(cloud.settings, settings, { merge: true }));

  const commits = [];
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(fb.db);
    ops.slice(i, i + 400).forEach((op) => op(batch));
    commits.push(batch.commit());
  }
  cloud.lastSave = Promise.all(commits);
  cloud.lastSave.catch((error) => {
    console.error(error);
    showMessage('Tu cuenta no aceptó el último cambio y se deshizo. Inténtalo de nuevo.');
  });
}

// Pasa a la cuenta los datos de este navegador; solo los quita de aquí cuando ya están guardados.
async function uploadLocal() {
  const local = loadState();
  const have = new Set(state.sessions.map((s) => s.id));
  const goal = !cloud.hasGoal && isValidGoal(local.goal) ? local.goal : state.goal;
  if (!commit({ goal, ...mergeRecords(state, local), sessions: [...state.sessions, ...cleanSessions(local.sessions).filter((s) => !have.has(s.id))] })) return;
  showMessage('Subiendo los entrenamientos a tu cuenta');
  try { await cloud.lastSave; } catch { return; }
  localStorage.removeItem(STORAGE_KEY);
  renderAccount();
  showMessage('Tus entrenamientos ya están en tu cuenta');
}

// ---------- Entrar y salir ----------

async function signIn() {
  const provider = new fb.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await fb.auth.signInWithPopup(fb.session, provider);
  } catch (error) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code)) return;
    console.error(error);
    showMessage(error.code === 'auth/popup-blocked' ? 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes e inténtalo de nuevo.'
      : error.code === 'auth/network-request-failed' ? 'No hay conexión con Google. Inténtalo de nuevo.'
      : `No se pudo entrar con Google (${error.code || 'error desconocido'}).`);
  }
}

async function signOut() {
  const { waitForPendingWrites, terminate, clearIndexedDbPersistence } = fb.store;
  if (accountState === 'in') {
    const saved = await Promise.race([
      waitForPendingWrites(fb.db).then(() => true, () => false),
      new Promise((done) => { setTimeout(done, 5000, false); }),
    ]);
    if (!saved) {
      showMessage('Hay cambios sin subir. Conéctate a internet antes de salir para no perderlos.');
      return;
    }
  }
  cloud?.stop();
  await fb.auth.signOut(fb.session);
  // Borra la copia de la cuenta guardada en este dispositivo.
  try {
    await terminate(fb.db);
    await clearIndexedDbPersistence(fb.db);
  } catch (error) {
    console.warn(error);
  }
  location.reload();
}

// ---------- Barra de la cuenta ----------

function renderAccount() {
  const button = (label, onClick, className) => {
    const node = el('button', className, label);
    node.addEventListener('click', onClick);
    return node;
  };
  const reload = () => location.reload();
  let nodes;
  if (accountState === 'file') {
    const link = el('a', '', 'Abrir en línea');
    link.href = SITE;
    nodes = [el('p', '', 'Estos entrenamientos están solo en este navegador. Para verlos en todos tus dispositivos, usa la versión en línea.'), link];
  } else if (accountState === 'connecting') {
    nodes = [el('p', '', locked ? 'Conectando con tu cuenta…' : 'Tus entrenamientos se guardan en este navegador.')];
  } else if (accountState === 'offline') {
    nodes = [el('p', '', locked ? 'No se pudo conectar con tu cuenta. Revisa tu conexión.'
      : 'Tus entrenamientos se guardan solo en este navegador. No se pudo conectar con Google.'), button('Reintentar', reload)];
  } else if (accountState === 'out') {
    nodes = [el('p', '', 'Tus entrenamientos se guardan solo en este navegador. Entra para verlos en todos tus dispositivos.'),
      button('Entrar con Google', signIn, 'primary')];
  } else if (accountState === 'error') {
    nodes = [el('p', '', accountError), button('Reintentar', reload), button('Salir', signOut)];
  } else {
    const status = {
      loading: 'Cargando tus entrenamientos',
      saving: 'Guardando',
      saved: 'Guardado en tu cuenta',
      offline: locked ? 'Sin conexión, tus entrenamientos aparecerán al reconectar' : 'Sin conexión, los cambios se subirán al reconectar',
    }[cloud.status];
    nodes = [el('p', '', `${status} (${cloud.user.email})`)];
    const local = locked ? 0 : cleanSessions(loadState().sessions).length;
    if (local) nodes.push(button(local === 1 ? 'Subir 1 entrenamiento de este navegador' : `Subir ${local} entrenamientos de este navegador`, uploadLocal, 'primary'));
    nodes.push(button('Salir', signOut));
  }
  const box = $('account');
  if (box.textContent !== nodes.map((n) => n.textContent).join('')) box.replaceChildren(...nodes);
}
