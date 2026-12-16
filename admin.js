import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut, setPersistence, browserSessionPersistence }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, get, update } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "./config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const $ = (id) => document.getElementById(id);

let solicitudes = {};       // uid -> datos
let filtro = "pendiente";
let seleccion = null;
let dejarDeEscuchar = null;

// Escapa texto que viene de la clienta antes de ponerlo en la página.
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fecha = (ms) => (typeof ms === "number" ? new Date(ms).toLocaleString("es-SV", { dateStyle: "medium", timeStyle: "short" }) : "—");
const wa = (tel) => "https://wa.me/503" + String(tel || "").replace(/\D/g, "");

// ---------- Sesión ----------
$("formLogin").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("errLogin").textContent = ""; $("entrar").disabled = true;
  try {
    await setPersistence(auth, browserSessionPersistence);   // la sesión se cierra al cerrar el navegador
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("clave").value);
  } catch (err) {
    $("errLogin").textContent = /invalid|wrong|not-found|credential/i.test(String(err.code || err))
      ? "Correo o contraseña incorrectos." : "No se pudo entrar. Revise su conexión.";
  } finally { $("entrar").disabled = false; $("clave").value = ""; }
});
$("salir").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  if (dejarDeEscuchar) { dejarDeEscuchar(); dejarDeEscuchar = null; }
  solicitudes = {}; seleccion = null;
  const dentro = !!user && !user.isAnonymous;
  $("login").hidden = dentro; $("panel").hidden = !dentro; $("salir").hidden = !dentro;
  $("usuario").textContent = dentro ? user.email : "";
  if (!dentro) { $("detalle").innerHTML = '<div class="vacio">Elija una solicitud de la lista.</div>'; return; }
  dejarDeEscuchar = onValue(ref(db, "solicitudes"), (snap) => {
    solicitudes = snap.val() || {};
    pintarLista();
    if (seleccion && solicitudes[seleccion]) pintarDetalle(seleccion, false);
    else if (seleccion) { seleccion = null; $("detalle").innerHTML = '<div class="vacio">La solicitud ya no existe.</div>'; }
  }, (err) => {
    signOut(auth);
    $("errLogin").textContent = /permission/i.test(String(err))
      ? "Esta cuenta no tiene permiso para ver las solicitudes." : "Error al leer los datos.";
  });
});

// ---------- Lista ----------
$("filtros").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-f]"); if (!b) return;
  filtro = b.dataset.f;
  for (const x of $("filtros").querySelectorAll("button")) x.classList.toggle("activo", x === b);
  pintarLista();
});
$("buscar").addEventListener("input", pintarLista);

function pintarLista() {
  const q = $("buscar").value.trim().toLowerCase();
  const items = Object.entries(solicitudes)
    .filter(([, s]) => filtro === "todas" || (s.estado || "pendiente") === filtro)
    .filter(([, s]) => !q || [s.nombre_completo, s.dui, s.telefono].some((v) => String(v || "").toLowerCase().includes(q)))
    .sort((a, b) => (b[1].fecha_registro || 0) - (a[1].fecha_registro || 0));
  $("lista").innerHTML = items.length ? items.map(([uid, s]) => `
    <li data-uid="${esc(uid)}" class="${uid === seleccion ? "sel" : ""}">
      <div class="n">${esc(s.nombre_completo)}</div>
      <div class="m">DUI ${esc(s.dui)} · ${esc(fecha(s.fecha_registro))}</div>
      <span class="chip ${esc(s.estado)}">${esc(s.estado)}</span>
    </li>`).join("") : '<li class="vacio" style="cursor:default">No hay solicitudes aquí.</li>';
}
$("lista").addEventListener("click", (e) => {
  const li = e.target.closest("li[data-uid]"); if (!li) return;
  seleccion = li.dataset.uid; pintarLista(); pintarDetalle(seleccion, true);
});

// ---------- Detalle ----------
async function pintarDetalle(uid, cargarFotos) {
  const s = solicitudes[uid]; if (!s) return;
  const r = (s.referencias || [])[0] || {};
  $("detalle").innerHTML = `
    <h2>${esc(s.nombre_completo)} <span class="chip ${esc(s.estado)}">${esc(s.estado)}</span></h2>
    <dl>
      <dt>Folio</dt><dd>${esc(uid.slice(0, 8).toUpperCase())}</dd>
      <dt>DUI</dt><dd>${esc(s.dui)}</dd>
      <dt>Teléfono</dt><dd>${esc(s.telefono)} · <a href="${wa(s.telefono)}" target="_blank" rel="noopener">WhatsApp</a></dd>
      <dt>Correo</dt><dd>${esc(s.correo)}</dd>
      <dt>Dirección</dt><dd>${esc(s.direccion)}</dd>
      <dt>Municipio</dt><dd>${esc(s.municipio)}, ${esc(s.departamento)}</dd>
      <dt>Recibida</dt><dd>${esc(fecha(s.fecha_registro))}</dd>
      <dt>Consentimiento</dt><dd>${s.consentimiento_datos ? "Sí" : "No"} · Declaración: ${s.declaracion_veracidad ? "Sí" : "No"}</dd>
      ${s.estado === "aprobada" ? `<dt>Crédito</dt><dd>Límite US$${esc(Number(s.limite_credito).toFixed(2))} · plazo ${esc(s.plazo_dias)} días</dd>` : ""}
      ${s.notas_admin ? `<dt>Notas</dt><dd>${esc(s.notas_admin)}</dd>` : ""}
    </dl>
    <h3>Referencia</h3>
    <dl>
      <dt>Nombre</dt><dd>${esc(r.nombre)}</dd>
      <dt>Teléfono</dt><dd>${esc(r.telefono)} · <a href="${wa(r.telefono)}" target="_blank" rel="noopener">WhatsApp</a></dd>
      <dt>La conoce de</dt><dd>${esc(r.relacion)}</dd>
    </dl>
    <h3>Documentos</h3>
    <div class="fotos" id="fotos"><div class="vacio">Cargando fotos…</div></div>
    <h3>Decisión</h3>
    <div class="fila">
      <div><label for="limite">Límite (US$)</label><input id="limite" type="number" min="1" step="1" value="${esc(s.limite_credito ?? 100)}"></div>
      <div><label for="plazo">Plazo (días)</label><input id="plazo" type="number" min="1" step="1" value="${esc(s.plazo_dias ?? 5)}"></div>
    </div>
    <label for="notas">Notas internas (opcional)</label>
    <textarea id="notas" rows="2">${esc(s.notas_admin || "")}</textarea>
    <div class="acciones">
      <button class="ok" id="aprobar">Aprobar</button>
      <button class="mal" id="rechazar">Rechazar</button>
      ${s.estado !== "pendiente" ? '<button class="sec" id="pendiente">Volver a pendiente</button>' : ""}
      <button class="sec" id="exportar">Descargar para el script</button>
      <button class="sec" id="borrar" style="margin-left:auto;color:var(--rojo)">Borrar solicitud</button>
    </div>
    <div class="err" id="errAccion" role="alert"></div>`;

  $("aprobar").onclick = () => {
    const limite = Number($("limite").value), plazo = Number($("plazo").value);
    if (!(limite > 0) || !(plazo > 0)) { $("errAccion").textContent = "Escriba un límite y un plazo mayores que cero."; return; }
    guardar(uid, { estado: "aprobada", limite_credito: limite, plazo_dias: plazo, notas_admin: $("notas").value.trim() });
  };
  $("rechazar").onclick = () => guardar(uid, { estado: "rechazada", notas_admin: $("notas").value.trim() });
  if ($("pendiente")) $("pendiente").onclick = () => guardar(uid, { estado: "pendiente" });
  $("exportar").onclick = () => exportar(uid);
  $("borrar").onclick = () => borrar(uid);

  if (cargarFotos || !$("fotos").dataset.listo) cargarDocumentos(uid);
}

async function cargarDocumentos(uid) {
  try {
    const d = (await get(ref(db, "documentos/" + uid))).val() || {};
    if (seleccion !== uid || !$("fotos")) return;
    const nombres = { dui_frente: "DUI frente", dui_reverso: "DUI reverso", comprobante_domicilio: "Comprobante de domicilio" };
    const dui = (solicitudes[uid] || {}).dui || uid;
    const html = Object.entries(nombres).filter(([k]) => typeof d[k] === "string" && d[k].startsWith("data:image/jpeg;base64,"))
      .map(([k, t]) => `<figure><img src="${d[k]}" alt="${t}" data-zoom>
        <figcaption>${t} <a href="${d[k]}" download="${esc(dui)}_${k}.jpg">Descargar</a></figcaption></figure>`).join("");
    $("fotos").innerHTML = html || '<div class="vacio">Esta solicitud no tiene fotos.</div>';
    $("fotos").dataset.listo = "1";
  } catch (err) {
    if ($("fotos")) $("fotos").innerHTML = '<div class="vacio">No se pudieron cargar las fotos.</div>';
  }
}

async function guardar(uid, cambios) {
  if (!cambios.notas_admin) delete cambios.notas_admin;
  const botones = $("detalle").querySelectorAll("button"); botones.forEach((b) => (b.disabled = true));
  try { await update(ref(db, "solicitudes/" + uid), cambios); }
  catch (err) { $("errAccion").textContent = "No se pudo guardar: " + (err.code || err.message || err); }
  finally { botones.forEach((b) => (b.disabled = false)); }
}

async function borrar(uid) {
  const s = solicitudes[uid] || {};
  if (!confirm(`¿Borrar la solicitud de ${s.nombre_completo} (DUI ${s.dui}) y sus fotos? No se puede deshacer.`)) return;
  try { await update(ref(db), { ["solicitudes/" + uid]: null, ["documentos/" + uid]: null }); }
  catch (err) { $("errAccion").textContent = "No se pudo borrar: " + (err.code || err.message || err); }
}

// Descarga dos archivos con el formato que espera generar_documentos.py
async function exportar(uid) {
  const s = solicitudes[uid];
  const d = (await get(ref(db, "documentos/" + uid))).val() || {};
  const bajar = (nombre, obj) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  bajar(`solicitud_${s.dui}.json`, { [uid]: s });
  bajar(`documentos_${s.dui}.json`, { [uid]: d });
}

// Ver foto en grande
document.addEventListener("click", (e) => {
  const img = e.target.closest("img[data-zoom]");
  if (img) { $("visor").querySelector("img").src = img.src; $("visor").style.display = "flex"; }
});
$("visor").addEventListener("click", () => { $("visor").style.display = "none"; $("visor").querySelector("img").src = ""; });
