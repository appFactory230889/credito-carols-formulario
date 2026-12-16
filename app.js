import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, update, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "./config.js";
import { DEPARTAMENTOS, validarSolicitud, comprimirImagen, normalizarDui, normalizarTelefono } from "./validacion.js";

const VERSION_FORMULARIO = "1.0";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const form = document.getElementById("form");
const estado = document.getElementById("estado");
const boton = document.getElementById("enviar");

// Departamentos
const sel = document.getElementById("departamento");
for (const d of DEPARTAMENTOS) sel.add(new Option(d, d));

// Referencias
const refs = document.getElementById("refs");
for (const i of [1, 2]) {
  refs.insertAdjacentHTML("beforeend", `
    <div class="campo"><label for="ref${i}_nombre">Referencia ${i}: nombre completo</label>
      <input type="text" id="ref${i}_nombre" name="ref${i}_nombre"><div class="err"></div></div>
    <div class="fila">
      <div class="campo"><label for="ref${i}_telefono">Teléfono</label>
        <input type="tel" id="ref${i}_telefono" name="ref${i}_telefono" inputmode="tel" placeholder="7000-0000"><div class="err"></div></div>
      <div class="campo"><label for="ref${i}_relacion">¿De dónde la conoce?</label>
        <input type="text" id="ref${i}_relacion" name="ref${i}_relacion" placeholder="amiga, vecina, familiar…"><div class="err"></div></div>
    </div>`);
}

// Formato al salir del campo
document.getElementById("dui").addEventListener("blur", (e) => { e.target.value = normalizarDui(e.target.value); });
for (const id of ["telefono", "ref1_telefono", "ref2_telefono"]) {
  document.getElementById(id).addEventListener("blur", (e) => { e.target.value = normalizarTelefono(e.target.value); });
}

// Vista previa de fotos
for (const input of form.querySelectorAll('input[type=file]')) {
  input.addEventListener("change", () => {
    const img = input.parentElement.querySelector(".preview");
    const f = input.files[0];
    if (f && /^image\//.test(f.type)) { img.src = URL.createObjectURL(f); img.hidden = false; } else { img.hidden = true; }
  });
}

// Al corregir un campo, se borra su mensaje de error
function limpiarError(e) {
  const input = e.target;
  input.classList.remove("invalido");
  const caja = input.type === "checkbox" ? input.closest("label").nextElementSibling : input.parentElement.querySelector(".err");
  if (caja && caja.classList.contains("err")) caja.textContent = "";
}
form.addEventListener("input", limpiarError);
form.addEventListener("change", limpiarError);

function mostrarErrores(errores) {
  for (const el of form.querySelectorAll(".err")) el.textContent = "";
  for (const el of form.querySelectorAll(".invalido")) el.classList.remove("invalido");
  let primero = null;
  for (const [campo, msg] of Object.entries(errores)) {
    const input = document.getElementById(campo);
    if (!input) continue;
    const caja = input.type === "checkbox" ? input.closest("label").nextElementSibling : input.parentElement.querySelector(".err");
    if (caja) caja.textContent = msg;
    input.classList.add("invalido");
    primero = primero || input;
  }
  if (primero) primero.focus();
}

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const valores = Object.fromEntries(new FormData(form).entries());
  for (const c of ["consentimiento_datos", "declaracion_veracidad", "acepta_publicidad"]) valores[c] = document.getElementById(c).checked;
  const { datos, errores } = validarSolicitud(valores);
  const frente = document.getElementById("dui_frente").files[0];
  const reverso = document.getElementById("dui_reverso").files[0];
  const comprobante = document.getElementById("comprobante_domicilio").files[0];
  if (!frente) errores.dui_frente = "Suba la foto del frente de su DUI.";
  if (!reverso) errores.dui_reverso = "Suba la foto del reverso de su DUI.";
  mostrarErrores(errores);
  if (Object.keys(errores).length) { estado.textContent = "Revise los campos marcados en rojo."; return; }

  boton.disabled = true;
  estado.textContent = "Preparando fotos…";
  try {
    const docs = {
      dui_frente: await comprimirImagen(frente),
      dui_reverso: await comprimirImagen(reverso),
    };
    if (comprobante) docs.comprobante_domicilio = await comprimirImagen(comprobante);

    estado.textContent = "Enviando…";
    const { user } = await signInAnonymously(auth);
    const uid = user.uid;
    await update(ref(db), {
      [`solicitudes/${uid}`]: {
        ...datos,
        estado: "pendiente",
        fecha_registro: serverTimestamp(),
        version_formulario: VERSION_FORMULARIO,
        navegador: navigator.userAgent.slice(0, 300),
      },
      [`documentos/${uid}`]: { ...docs, fecha_registro: serverTimestamp() },
    });
    form.style.display = "none";
    document.getElementById("folio").textContent = uid.slice(0, 8).toUpperCase();
    document.getElementById("exito").style.display = "block";
    window.scrollTo(0, 0);
  } catch (err) {
    console.error(err);
    estado.textContent = /PERMISSION_DENIED/i.test(String(err))
      ? "Ya recibimos una solicitud desde este dispositivo, o los datos no son válidos. Escríbanos por WhatsApp."
      : "No se pudo enviar. Revise su conexión e intente de nuevo.";
    boton.disabled = false;
  }
});
