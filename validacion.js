// Validaciones puras (sin Firebase) para poder probarlas por separado.

export const DEPARTAMENTOS = [
  "Ahuachapán", "Cabañas", "Chalatenango", "Cuscatlán", "La Libertad", "La Paz", "La Unión",
  "Morazán", "San Miguel", "San Salvador", "San Vicente", "Santa Ana", "Sonsonate", "Usulután",
];

// DUI: 8 dígitos + dígito verificador. Pesos 9..2; dv = (10 - suma % 10) % 10.
export function normalizarDui(v) {
  const d = String(v || "").replace(/\D/g, "");
  return d.length === 9 ? `${d.slice(0, 8)}-${d[8]}` : String(v || "").trim();
}
export function duiValido(v) {
  const m = /^(\d{8})-(\d)$/.exec(normalizarDui(v));
  if (!m) return false;
  const suma = [...m[1]].reduce((s, c, i) => s + Number(c) * (9 - i), 0);
  return (10 - (suma % 10)) % 10 === Number(m[2]);
}

// Teléfono de El Salvador: 8 dígitos que empiezan con 2, 6 o 7 (se acepta el prefijo 503).
export function normalizarTelefono(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("503")) d = d.slice(3);
  return d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4)}` : String(v || "").trim();
}
export function telefonoValido(v) {
  return /^[267]\d{3}-\d{4}$/.test(normalizarTelefono(v));
}

// Explica por qué un teléfono no es válido.
export function mensajeTelefono(v) {
  const d = String(v || "").replace(/\D/g, "");
  if (d.length !== 8) return "Debe tener 8 dígitos (sin el 503).";
  return "Debe ser un número de El Salvador: los fijos empiezan con 2 y los celulares con 6 o 7.";
}

export function correoValido(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());
}

export function textoValido(v, min = 3, max = 200) {
  const t = String(v || "").trim();
  return t.length >= min && t.length <= max;
}

// Devuelve { datos, errores } a partir de un objeto plano con los valores del formulario.
export function validarSolicitud(f) {
  const e = {};
  const datos = {
    nombre_completo: String(f.nombre_completo || "").trim().replace(/\s+/g, " "),
    dui: normalizarDui(f.dui),
    telefono: normalizarTelefono(f.telefono),
    correo: String(f.correo || "").trim().toLowerCase(),
    direccion: String(f.direccion || "").trim(),
    municipio: String(f.municipio || "").trim(),
    departamento: f.departamento || "",
    referencias: [1].map((i) => ({
      nombre: String(f[`ref${i}_nombre`] || "").trim(),
      telefono: normalizarTelefono(f[`ref${i}_telefono`]),
      relacion: String(f[`ref${i}_relacion`] || "").trim(),
    })),
    consentimiento_datos: !!f.consentimiento_datos,
    declaracion_veracidad: !!f.declaracion_veracidad,
  };
  if (!textoValido(datos.nombre_completo, 5, 120) || datos.nombre_completo.split(" ").length < 2) e.nombre_completo = "Escriba su nombre completo, como aparece en su DUI.";
  if (!duiValido(datos.dui)) e.dui = "El número de DUI no es válido. Revíselo (formato 00000000-0).";
  if (!telefonoValido(datos.telefono)) e.telefono = mensajeTelefono(datos.telefono);
  if (!correoValido(datos.correo)) e.correo = "Escriba un correo válido.";
  if (!textoValido(datos.direccion, 10, 250)) e.direccion = "Escriba su dirección completa (colonia, calle, número de casa).";
  if (!textoValido(datos.municipio, 3, 80)) e.municipio = "Escriba su municipio.";
  if (!DEPARTAMENTOS.includes(datos.departamento)) e.departamento = "Elija su departamento.";
  datos.referencias.forEach((r, i) => {
    const n = i + 1;
    if (!textoValido(r.nombre, 5, 120)) e[`ref${n}_nombre`] = "Escriba el nombre de la referencia.";
    if (!telefonoValido(r.telefono)) e[`ref${n}_telefono`] = mensajeTelefono(r.telefono);
    else if (r.telefono === datos.telefono) e[`ref${n}_telefono`] = "Debe ser distinto de su propio teléfono.";
    if (!textoValido(r.relacion, 3, 60)) e[`ref${n}_relacion`] = "¿De dónde la conoce? (amiga, vecina, familiar…)";
  });
  if (!datos.consentimiento_datos) e.consentimiento_datos = "Necesitamos su consentimiento para tratar sus datos.";
  if (!datos.declaracion_veracidad) e.declaracion_veracidad = "Debe confirmar que sus datos son verdaderos.";
  return { datos, errores: e };
}

// Reduce una foto a JPEG de máx. `lado` px. Devuelve un data URL (base64).
export async function comprimirImagen(file, lado = 1400, calidad = 0.72) {
  if (!file || !/^image\//.test(file.type)) throw new Error("El archivo debe ser una foto.");
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", calidad);
}
