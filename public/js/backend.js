/* Capa de datos: conecta la app con Firebase (login con Google + Firestore).
   Expone window.backend.use('db' | 'user') con la misma forma que usa app.js. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, signOut, connectAuthEmulator
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, connectFirestoreEmulator,
  getDocFromServer, writeBatch
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLES = [['admin', 'Administrador (todo, incluye sueldos y deudas)'], ['editor', 'Editor (registra viajes, gastos, etc.)'], ['lector', 'Solo lectura']];

/* ---------- configuración ---------- */
async function loadConfig() {
  // En Firebase Hosting la configuración se sirve sola en /__/firebase/init.json.
  try {
    const r = await fetch('/__/firebase/init.json', { cache: 'no-cache' });
    if (r.ok) return await r.json();
  } catch (e) { /* sin hosting de Firebase: usar archivo local */ }
  const m = await import('./firebase-config.js');
  return m.default;
}

let ready; const whenReady = new Promise(r => { ready = r; });
let fs = null, auth = null, me = null; // me = {email, nombre, rol}

/* ---------- adaptador estilo "colección / documento" ---------- */
// Escribe en local al instante y no deja colgado el botón si no hay señal:
// Firestore sincroniza solo cuando vuelve la conexión.
function soft(p) {
  p.catch(e => { console.error(e); if (e && e.code === 'permission-denied') alert('No tienes permiso para guardar este cambio.'); });
  return Promise.race([p, new Promise(r => setTimeout(r, navigator.onLine ? 4000 : 300))]);
}
const wrapDocSnap = s => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata });
function wrapDoc(ref) {
  return {
    id: ref.id,
    set: d => soft(setDoc(ref, d)),
    update: d => soft(updateDoc(ref, d)),
    delete: () => soft(deleteDoc(ref)),
    onSnapshot: (ok, err) => onSnapshot(ref, { includeMetadataChanges: true }, s => ok(wrapDocSnap(s)), err)
  };
}
function wrapCol(ref) {
  return {
    doc: id => wrapDoc(id ? doc(ref, id) : doc(ref)),
    onSnapshot: (ok, err) => onSnapshot(ref, { includeMetadataChanges: true },
      s => ok({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })), metadata: s.metadata }), err)
  };
}
const dbApi = {
  collection: name => wrapCol(collection(fs, name)),
  doc: path => wrapDoc(doc(fs, path))
};
const userApi = {
  canEdit: async () => me.rol === 'admin',
  can: async perm => perm === 'data.write' ? me.rol !== 'lector' : null,
  email: () => me.email,
  rol: () => me.rol
};

window.backend = {
  use: async name => {
    await whenReady;
    if (name === 'db') return dbApi;
    if (name === 'user') return userApi;
    return null;
  }
};

/* ---------- pantalla de acceso ---------- */
function gate(html) {
  let g = $('#gate');
  if (!html) { if (g) g.remove(); return; }
  if (!g) { g = document.createElement('div'); g.id = 'gate'; document.body.appendChild(g); }
  g.innerHTML = `<div class="gate-card"><img src="logo.png" alt="Logo de la empresa" class="gate-logo"><h1>Control de Flota</h1>${html}</div>`;
}
function showLogin(msg) {
  gate(`<p class="muted">Entra con tu cuenta de Google para ver y registrar los datos.</p>
    <button type="button" class="btn primary" id="loginBtn">Entrar con Google</button>
    ${msg ? `<p class="err">${esc(msg)}</p>` : ''}`);
  $('#loginBtn').onclick = login;
}
async function login() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) {
      await signInWithRedirect(auth, p);
    } else if (e.code !== 'auth/popup-closed-by-user') showLogin('No se pudo iniciar sesión. Intenta de nuevo.');
  }
}

/* ---------- menú de usuario y administración de accesos ---------- */
function renderUserBox() {
  const box = $('#userBox'); if (!box) return;
  box.hidden = !me;
  if (!me) return;
  box.innerHTML = `${me.rol === 'admin' ? '<button type="button" class="hbtn" id="usersBtn">Usuarios</button>' : ''}
    <button type="button" class="hbtn" id="logoutBtn" title="${esc(me.email)}">Salir</button>`;
  $('#logoutBtn').onclick = async () => { if (confirm('¿Cerrar sesión de ' + me.email + '?')) { await signOut(auth); location.reload(); } };
  const ub = $('#usersBtn'); if (ub) ub.onclick = openUsers;
}

let unsubUsers = null;
function openUsers() {
  const host = document.createElement('div'); host.id = 'usersSheet'; document.body.appendChild(host);
  const close = () => { if (unsubUsers) unsubUsers(); unsubUsers = null; host.remove(); };
  let list = [];
  const draw = () => {
    host.innerHTML = `<div class="backdrop" data-x="1"></div><div class="sheet" role="dialog" aria-label="Usuarios">
      <div class="sheet-h"><h2>Usuarios</h2><button type="button" class="btn sm" data-x="1">Cerrar</button></div>
      <p class="note">Solo las personas de esta lista pueden entrar. Usa el correo de Google con el que inician sesión.</p>
      <div class="card flush">${list.length ? list.map(u => `<div class="row two"><div class="main"><div class="t">${esc(u.nombre || u.id)}</div><div class="s">${esc(u.id)} · ${esc((ROLES.find(r => r[0] === u.rol) || [0, u.rol])[1])}</div></div>
        ${u.id === me.email ? '<span class="pill">Tú</span>' : `<button type="button" class="btn sm danger" data-del="${esc(u.id)}">Quitar</button>`}</div>`).join('') : '<div class="empty">Cargando…</div>'}</div>
      <form id="userForm" class="form" style="margin-top:16px">
        <h4 class="fh">Dar acceso</h4>
        <div class="field full"><label for="u_email">Correo de Google <i>*</i></label><input id="u_email" type="email" required autocomplete="off"></div>
        <div class="field full"><label for="u_nombre">Nombre</label><input id="u_nombre" type="text" autocomplete="off"></div>
        <div class="field full"><label for="u_rol">Permiso</label><select id="u_rol">${ROLES.map(r => `<option value="${r[0]}"${r[0] === 'editor' ? ' selected' : ''}>${r[1]}</option>`).join('')}</select></div>
        <p class="err" id="u_err" hidden></p>
        <div class="field full"><button type="submit" class="btn primary">Guardar acceso</button></div>
      </form></div>`;
    host.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
    host.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (confirm('¿Quitar el acceso de ' + b.dataset.del + '?')) await soft(deleteDoc(doc(fs, 'usuarios', b.dataset.del)));
    });
    $('#userForm').onsubmit = async e => {
      e.preventDefault();
      const email = $('#u_email').value.trim().toLowerCase(), err = $('#u_err');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'Escribe un correo válido.'; err.hidden = false; return; }
      await soft(setDoc(doc(fs, 'usuarios', email), { nombre: $('#u_nombre').value.trim(), rol: $('#u_rol').value, creado: Date.now() }));
    };
  };
  draw();
  unsubUsers = onSnapshot(collection(fs, 'usuarios'), s => {
    list = s.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.nombre || a.id).localeCompare(b.nombre || b.id));
    const keep = $('#userForm') && [$('#u_email').value, $('#u_nombre').value, $('#u_rol').value];
    draw();
    if (keep) { $('#u_email').value = keep[0]; $('#u_nombre').value = keep[1]; $('#u_rol').value = keep[2]; }
  }, () => {});
}

/* Sin acceso. Si la app todavía no tiene administrador, el primero que entra puede reclamarlo (una sola vez). */
async function noAccess(user, email) {
  let libre = false;
  try { libre = !(await getDocFromServer(doc(fs, 'sistema', 'arranque'))).exists(); } catch (e) { /* sin señal */ }
  if (libre) {
    gate(`<p>Todavía no hay administrador en esta app.</p><p class="muted">Si eres el dueño, quédate como administrador con <b>${esc(email)}</b>. Solo el primero puede hacerlo.</p>
      <button type="button" class="btn primary" id="claimBtn">Ser el administrador</button>
      <button type="button" class="btn" id="otherBtn">Usar otra cuenta</button><p class="err" id="claimErr" hidden></p>`);
    $('#claimBtn').onclick = async () => {
      $('#claimBtn').disabled = true;
      try {
        const b = writeBatch(fs);
        b.set(doc(fs, 'usuarios', email), { rol: 'admin', nombre: user.displayName || email, creado: Date.now() });
        b.set(doc(fs, 'sistema', 'arranque'), { admin: email, fecha: Date.now() });
        await b.commit();
      } catch (e) {
        const er = $('#claimErr'); er.textContent = 'No se pudo. Puede que otra persona ya sea el administrador.'; er.hidden = false;
      }
    };
  } else {
    gate(`<p>La cuenta <b>${esc(email)}</b> todavía no tiene acceso.</p><p class="muted">Pide al administrador que te agregue en «Usuarios».</p>
      <button type="button" class="btn" id="otherBtn">Usar otra cuenta</button>`);
  }
  $('#otherBtn').onclick = () => signOut(auth).then(() => location.reload());
}

/* ---------- arranque ---------- */
async function start() {
  let cfg;
  try { cfg = await loadConfig(); } catch (e) { gate('<p class="err">Falta la configuración de Firebase. Revisa el README.</p>'); return; }
  if (/\.(web\.app|firebaseapp\.com)$/.test(location.hostname)) cfg = Object.assign({}, cfg, { authDomain: location.hostname });
  const app = initializeApp(cfg);
  auth = getAuth(app);
  fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  // Desarrollo local con emuladores: abre http://localhost:5000/?emu
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emu')) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(fs, '127.0.0.1', 8080);
  }
  getRedirectResult(auth).catch(() => {});

  let started = false;
  onAuthStateChanged(auth, user => {
    if (!user) { me = null; renderUserBox(); showLogin(); return; }
    const email = (user.email || '').toLowerCase();
    gate('<p class="muted">Revisando tu acceso…</p>');
    const unsub = onSnapshot(doc(fs, 'usuarios', email), s => {
      if (!s.exists()) {
        if (s.metadata.fromCache) return; // esperar respuesta del servidor
        me = null; renderUserBox();
        noAccess(user, email);
        return;
      }
      const d = s.data(), prevRol = me && me.rol;
      me = { email, nombre: d.nombre || user.displayName || email, rol: ROLES.some(r => r[0] === d.rol) ? d.rol : 'lector' };
      renderUserBox(); gate(null);
      if (!started) { started = true; ready(); }
      else if (prevRol && prevRol !== me.rol) location.reload(); // cambió el permiso: recargar vistas
    }, () => {
      gate(`<p class="err">No se pudo comprobar el acceso de ${esc(email)}.</p><button type="button" class="btn" id="otherBtn">Usar otra cuenta</button>`);
      $('#otherBtn').onclick = () => signOut(auth).then(() => location.reload());
    });
    void unsub;
  });
}
start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
