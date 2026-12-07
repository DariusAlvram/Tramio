// Lógica pura de validación: sin DOM ni window. Se prueba en Node con tests/test_rules.mjs.

/* ---------- Mensajes exactos para la persona (sección 7.3) ---------- */
export const MENSAJES = {
  formato: 'Formato no aceptado. Usa JPG, PNG o PDF.',
  pesado: (n) => `El archivo pesa más de ${n} MB. Reduce su tamaño e inténtalo de nuevo.`,
  pdf: 'Los PDF se revisan manualmente en esta versión.',
  noAbre: 'No pudimos abrir tu archivo. Prueba con otra foto o captura.',
  resolucion: 'La imagen tiene muy poca resolución. Acércate más o usa la cámara trasera.',
  oscura: 'La imagen está muy oscura. Busca más luz y evita sombras.',
  brillo: 'La imagen tiene demasiado brillo o reflejos. Evita el flash directo.',
  borrosa: 'La imagen está borrosa. Mantén firme el celular y enfoca el documento.',
  sinTexto: 'No pudimos leer texto en la imagen. Vuelve a tomar la foto con buena luz y el documento completo.',
  equivocado: (doc) => `No parece ser “${doc}”. Verifica que subiste el documento correcto.`,
  falta: (que) => `No encontramos ${que} en el documento.`,
  curpFormato: (v) => `La CURP leída (${v}) no parece válida. Una persona la revisará.`,
  curpDigito: 'El dígito verificador de la CURP no coincide; puede ser un error de lectura. Una persona la revisará.',
  nombreDistinto: 'El nombre del documento no coincide con el del solicitante.',
  nombreParcial: 'El nombre del documento coincide solo en parte con el del solicitante. Una persona lo revisará.',
  sinFecha: 'No pudimos leer la fecha del documento. Una persona la revisará.',
  vencido: (n) => `El documento tiene más de ${n} días de antigüedad y no se acepta.`,
  futura: 'La fecha del documento es futura. Una persona la revisará.',
  bajaConfianza: (n) => `La lectura del documento tiene baja confianza (${n}%). Una persona lo revisará.`,
  ocrNoCargo: 'No se pudo cargar el lector (OCR). Revisa tu conexión; una persona revisará el documento.',
  ocrFallo: 'No se pudo leer el documento automáticamente. Una persona lo revisará.',
  textoFaltante: (doc) => `No parece ser “${doc}”. Verifica que subiste el documento correcto.`,
};

/* ---------- Normalizar: mayúsculas y sin acentos ---------- */
export function normalizar(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

/* ---------- CURP: formato y dígito verificador ---------- */
const CURP_RE = /^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z0-9]\d$/;
const DICCIONARIO_CURP = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';

export function digitoVerificadorCurp(c17) {
  let suma = 0;
  for (let i = 0; i < 17; i++) {
    const valor = DICCIONARIO_CURP.indexOf(c17[i]);
    if (valor < 0) return -1;
    suma += valor * (18 - i);
  }
  const d = 10 - (suma % 10);
  return d === 10 ? 0 : d;
}

export function validarCurp(curp) {
  const c = String(curp || '').toUpperCase();
  const formatoValido = CURP_RE.test(c);
  const digitoValido = c.length === 18 && digitoVerificadorCurp(c.slice(0, 17)) === Number(c[17]);
  return { formatoValido, digitoValido };
}

// El OCR confunde 0/O, 1/I, 5/S, 8/B y 2/Z. Cada posición de la CURP tiene un tipo conocido,
// así que se corrige según si debe ser letra o dígito (la posición 16 se prueba de ambas formas).
const A_DIGITO = { O: '0', Q: '0', I: '1', L: '1', Z: '2', S: '5', B: '8' };
const A_LETRA = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 8: 'B' };
function corregirCurp(c, homoclave) {
  return [...c].map((ch, i) => {
    if ((i >= 4 && i <= 9) || i === 17) return A_DIGITO[ch] || ch;
    if (i <= 3 || (i >= 10 && i <= 15)) return A_LETRA[ch] || ch;
    return homoclave ? (A_DIGITO[ch] && homoclave === 'd' ? A_DIGITO[ch] : A_LETRA[ch] && homoclave === 'l' ? A_LETRA[ch] : ch) : ch;
  }).join('');
}

// Buscar algo con forma de CURP dentro del texto del OCR
export function buscarCurp(texto) {
  const limpio = normalizar(texto).replace(/[^A-Z0-9]/g, '');
  const m = limpio.match(/[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z0-9]\d/);
  // Nacidos entre 1927 y 1999 llevan un dígito en la posición 16: ahí una "O" es un 0 mal leído
  // (el dígito verificador no distingue 0 de O en esa posición).
  const ajustar = (c) => (Number(c.slice(4, 6)) > 26 && A_DIGITO[c[16]] ? c.slice(0, 16) + A_DIGITO[c[16]] + c[17] : c);
  const directo = m ? { valor: ajustar(m[0]), ...validarCurp(ajustar(m[0])) } : null;
  if (directo && directo.formatoValido && directo.digitoValido) return directo;
  // Segundo intento: ventanas de 18 caracteres con corrección de confusiones del OCR
  for (let i = 0; i + 18 <= limpio.length; i++) {
    for (const h of ['d', 'l', '']) {
      const w = corregirCurp(limpio.slice(i, i + 18), h);
      const v = validarCurp(w);
      if (v.formatoValido && v.digitoValido) return { valor: w, ...v };
    }
  }
  // Tercer intento: el OCR a veces agrega un carácter de más (por ejemplo "RRLO04")
  for (let i = 0; i + 19 <= limpio.length; i++) {
    const w19 = limpio.slice(i, i + 19);
    for (let j = 12; j < 19; j++) {
      const base = w19.slice(0, j) + w19.slice(j + 1);
      for (const h of ['d', 'l', '']) {
        const w = corregirCurp(base, h);
        const v = validarCurp(w);
        if (v.formatoValido && v.digitoValido) return { valor: w, ...v };
      }
    }
  }
  return directo;
}

/* ---------- Fechas: dd/mm/aaaa, dd-mm-aaaa, dd.mm.aaaa y "12 de marzo de 2026" ---------- */
const MESES = { ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6, JULIO: 7, AGOSTO: 8,
  SEPTIEMBRE: 9, SETIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12 };

function fechaValida(d, m, a) {
  if (a < 1900 || a > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f : null;
}

export function extraerFechas(texto) {
  const t = normalizar(texto), fechas = [];
  let m;
  const numerica = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/g;
  while ((m = numerica.exec(t))) { const f = fechaValida(+m[1], +m[2], +m[3]); if (f) fechas.push(f); }
  const larga = /\b(\d{1,2})\s+DE\s+([A-Z]+)\s+(?:DE|DEL)\s+(\d{4})\b/g;
  while ((m = larga.exec(t))) { const mes = MESES[m[2]]; if (mes) { const f = fechaValida(+m[1], mes, +m[3]); if (f) fechas.push(f); } }
  return fechas;
}
export const fechaMasReciente = (t) => {
  const fs = extraerFechas(t);
  return fs.length ? new Date(Math.max(...fs.map((f) => f.getTime()))) : null;
};

/* ---------- Monto: el mayor valor con signo $ ---------- */
export function extraerMonto(texto) {
  const re = /\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g;
  let m, max = null;
  while ((m = re.exec(String(texto || '')))) {
    const v = parseFloat(m[1].replace(/,/g, ''));
    if (!isNaN(v) && (max === null || v > max)) max = v;
  }
  return max;
}

/* ---------- Nombre: proporción de palabras del nombre que aparecen en el texto ---------- */
const PARTICULAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'E']);
export function nombreCoincide(texto, nombre) {
  const palabras = new Set(normalizar(texto).split(/[^A-Z0-9]+/).filter(Boolean));
  const tokens = normalizar(nombre).split(/[^A-Z0-9]+/).filter((t) => t.length >= 2 && !PARTICULAS.has(t));
  return tokens.length ? tokens.filter((t) => palabras.has(t)).length / tokens.length : 0;
}

/* ---------- Calidad de imagen: brillo medio y nitidez (varianza del Laplaciano) ---------- */
// img = { data RGBA, width, height }
export function medirImagen(img) {
  const { width: w, height: h, data: d } = img;
  const gris = new Float32Array(w * h);
  let suma = 0;
  for (let i = 0, p = 0; i < gris.length; i++, p += 4) {
    gris[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
    suma += gris[i];
  }
  let n = 0, media = 0, m2 = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const lap = 4 * gris[i] - gris[i - 1] - gris[i + 1] - gris[i - w] - gris[i + w];
    n++; const delta = lap - media; media += delta / n; m2 += delta * (lap - media);
  }
  return { brillo: suma / gris.length, nitidez: n > 1 ? m2 / (n - 1) : 0 };
}

/* ---------- Decisiones sobre las medidas de calidad ---------- */
// medidas = { ladoMenor, brillo, nitidez }. Devuelve un motivo por problema (todos juntos).
export function evaluarCalidad(medidas, cfgCalidad) {
  const c = { lado_minimo_px: 500, brillo_min: 60, brillo_max: 235, nitidez_min: 40, ...(cfgCalidad || {}) };
  const motivos = [];
  if (medidas.ladoMenor < c.lado_minimo_px) motivos.push({ texto: MENSAJES.resolucion, nivel: 'rechazo', calidad: true });
  if (medidas.brillo < c.brillo_min) motivos.push({ texto: MENSAJES.oscura, nivel: 'rechazo', calidad: true });
  if (medidas.brillo > c.brillo_max) motivos.push({ texto: MENSAJES.brillo, nivel: 'rechazo', calidad: true });
  if (medidas.nitidez < c.nitidez_min) motivos.push({ texto: MENSAJES.borrosa, nivel: 'rechazo', calidad: true });
  return motivos;
}

/* ---------- Estado final a partir de los motivos ---------- */
export function estadoDeMotivos(motivos) {
  if (motivos.some((m) => m.nivel === 'rechazo')) return 'rechazado';
  if (motivos.some((m) => m.nivel === 'revision')) return 'revision';
  return 'validado';
}

/* ---------- Reglas de contenido ---------- */
const NOMBRES_CAMPO = { curp: 'la CURP', fecha: 'una fecha', monto: 'el monto' };
const nivelDe = (r) => (r.nivel === 'revision' ? 'revision' : 'rechazo');
const aISO = (f) => (f ? f.toISOString().slice(0, 10) : null);

function aplicarRegla(regla, ctx) {
  const { texto, curp, fecha, monto, solicitante, ahora } = ctx;
  switch (regla.tipo) {
    case 'campo': {
      const hay = { curp: curp ? curp.valor : null, fecha, monto }[regla.campo];
      if (hay === null || hay === undefined) {
        return { texto: MENSAJES.falta(NOMBRES_CAMPO[regla.campo] || 'el dato'), nivel: nivelDe(regla) };
      }
      return null;
    }
    case 'curp_valida': {
      if (!curp) return null; // la ausencia la controla la regla "campo"
      if (!curp.formatoValido) return { texto: MENSAJES.curpFormato(curp.valor), nivel: 'revision' };
      if (!curp.digitoValido) return { texto: MENSAJES.curpDigito, nivel: 'revision' };
      return null;
    }
    case 'nombre_coincide': {
      const p = nombreCoincide(texto, solicitante);
      if (p >= 0.6) return null;
      if (p >= 0.3) return { texto: MENSAJES.nombreParcial, nivel: 'revision' };
      return { texto: MENSAJES.nombreDistinto, nivel: nivelDe(regla) };
    }
    case 'fecha_reciente': {
      const f = fechaMasReciente(texto);
      if (!f) return { texto: MENSAJES.sinFecha, nivel: 'revision' };
      const hoy = Date.UTC(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
      const dias = Math.floor((hoy - f.getTime()) / 86400000);
      if (dias < -1) return { texto: MENSAJES.futura, nivel: 'revision' };
      if (dias > Number(regla.dias)) return { texto: MENSAJES.vencido(regla.dias), nivel: nivelDe(regla) };
      return null;
    }
    case 'texto_contiene': {
      const t = normalizar(texto);
      const lista = (regla.textos || []).map(normalizar).filter(Boolean);
      if (lista.length && !lista.some((x) => t.includes(x))) {
        return { texto: MENSAJES.textoFaltante(ctx.nombreDoc), nivel: nivelDe(regla) };
      }
      return null;
    }
    default:
      return null;
  }
}

/**
 * Evalúa el texto leído por el OCR contra un documento del trámite.
 * Pasos 6 a 11 de la sección 7.1.
 * @returns {{estado, motivos:[{texto,nivel}], campos:{curp,fecha,monto}}}
 */
export function evaluarDocumento({ texto, confianza = 100, doc, solicitante, config = {}, ahora = new Date() }) {
  const campos = { curp: null, fecha: null, monto: null };

  // Paso 6: texto ilegible
  const soloAlfanum = normalizar(texto).replace(/[^A-Z0-9]/g, '');
  if (soloAlfanum.length < 15) {
    return { estado: 'rechazado', motivos: [{ texto: MENSAJES.sinTexto, nivel: 'rechazo' }], campos };
  }

  // Paso 7: clasificación por palabras clave
  const claves = (doc.palabras_clave || []).map(normalizar).filter(Boolean);
  const tn = normalizar(texto);
  if (claves.length && !claves.some((k) => tn.includes(k))) {
    return { estado: 'rechazado', motivos: [{ texto: MENSAJES.equivocado(doc.nombre), nivel: 'rechazo' }], campos };
  }

  // Paso 8: extracción
  const curp = buscarCurp(texto);
  const fecha = fechaMasReciente(texto);
  const monto = extraerMonto(texto);
  campos.curp = curp ? curp.valor : null;
  campos.fecha = aISO(fecha);
  campos.monto = monto;

  // Paso 9: reglas en orden
  const motivos = [];
  const ctx = { texto, curp, fecha: campos.fecha, monto, solicitante, ahora, nombreDoc: doc.nombre };
  for (const regla of doc.reglas || []) {
    const r = aplicarRegla(regla, ctx);
    if (r) motivos.push(r);
  }

  // Paso 10: confianza del OCR
  const umbral = config.umbral_confianza_ocr ?? 60;
  if (confianza < umbral) motivos.push({ texto: MENSAJES.bajaConfianza(Math.round(confianza)), nivel: 'revision' });

  // Paso 11: estado final
  return { estado: estadoDeMotivos(motivos), motivos, campos };
}

/* ---------- Estado calculado de un expediente ---------- */
export const ETIQUETAS_EXPEDIENTE = {
  completo: 'Completo',
  rechazado: 'Con documentos rechazados',
  revision: 'En revisión',
  incompleto: 'Incompleto',
};

export function documentosObligatorios(tramite) {
  const obl = (tramite.documentos || []).filter((d) => d.obligatorio !== false);
  return obl.length ? obl : tramite.documentos || [];
}

export function progresoExpediente(tramite, exp) {
  const obl = documentosObligatorios(tramite);
  const validados = obl.filter((d) => exp.docs?.[d.id]?.estado === 'validado').length;
  return { validados, total: obl.length };
}

export function estadoExpediente(tramite, exp) {
  const obl = documentosObligatorios(tramite);
  const est = (d) => exp.docs?.[d.id]?.estado || 'pendiente';
  if (obl.length && obl.every((d) => est(d) === 'validado')) return 'completo';
  const todos = tramite.documentos || [];
  if (todos.some((d) => est(d) === 'rechazado')) return 'rechazado';
  if (!obl.some((d) => est(d) === 'pendiente') && todos.some((d) => est(d) === 'revision')) return 'revision';
  return 'incompleto';
}
