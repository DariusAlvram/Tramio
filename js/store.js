// Estado de la app, configuración de trámites y persistencia en localStorage.
import { estadoExpediente, progresoExpediente } from './validation/rules.js';
import { uuid, toast, T } from './ui.js';

const CLAVE = 'tramio:v1:estado';
const CLAVE_RESPALDO = 'tramio:v1:estado:respaldo';
const CLAVE_TRAMITES = 'tramio:v1:tramites';
const VERSION = 1;
const TOPE_BITACORA = 300;

let estado = null;
let config = null;
let configArchivo = null;

/* ---------- Estado ---------- */
const estadoNuevo = () => ({ version: VERSION, usuario: null, ultimoNombre: '', avisoDemoVisto: false, expedientes: [], bitacora: [] });

// Lleva cualquier versión anterior del estado a la actual.
export function migrar(e) {
  const s = e && typeof e === 'object' ? e : estadoNuevo();
  if (!s.version) s.version = 1;
  if (!Array.isArray(s.expedientes)) s.expedientes = [];
  if (!Array.isArray(s.bitacora)) s.bitacora = [];
  s.expedientes.forEach((x) => { x.docs ||= {}; x.datosExtra ||= {}; x.notaInterna ||= ''; });
  s.ultimoNombre ||= '';
  s.usuario ||= null;
  return s;
}

// Devuelve { recuperado: true } si el JSON estaba dañado y se creó un estado nuevo.
export function cargarEstado() {
  let recuperado = false;
  try {
    const raw = localStorage.getItem(CLAVE);
    if (!raw) estado = estadoNuevo();
    else {
      try { estado = migrar(JSON.parse(raw)); }
      catch {
        try { localStorage.setItem(CLAVE_RESPALDO, raw); } catch { /* sin espacio para el respaldo */ }
        estado = estadoNuevo(); recuperado = true; guardar();
      }
    }
  } catch { estado = estadoNuevo(); }
  return { recuperado };
}

export function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); return true; }
  catch (e) {
    toast(T.cuotaLlena, 'error', 6000);
    return false;
  }
}

export const getEstado = () => estado;

/* ---------- Sesión ---------- */
export const usuario = () => estado.usuario;
export const esAdmin = () => estado.usuario?.rol === 'admin';
export const ultimoNombre = () => estado.ultimoNombre || '';

export function iniciarSesion({ nombre, rol }) {
  estado.usuario = { nombre: nombre.trim(), rol };
  estado.ultimoNombre = nombre.trim();
  guardar();
  registrar('inicio de sesión', { resultado: rol === 'admin' ? 'personal administrativo' : 'persona' });
}
export function cerrarSesion() { estado.usuario = null; guardar(); }
export function marcarAvisoDemoVisto() { estado.avisoDemoVisto = true; guardar(); }
export const avisoDemoVisto = () => !!estado.avisoDemoVisto;

/* ---------- Configuración de trámites ---------- */
export async function cargarConfig() {
  let respuesta;
  try { respuesta = await fetch('data/tramites.json', { cache: 'no-store' }); }
  catch { throw new Error(T.configFalla); }
  if (!respuesta.ok) throw new Error(T.configFalla);
  try { configArchivo = await respuesta.json(); } catch { throw new Error(T.configFalla); }
  config = configArchivo;
  try {
    const raw = localStorage.getItem(CLAVE_TRAMITES);
    if (raw) {
      const editado = JSON.parse(raw);
      if (validarConfig(editado).ok) config = editado;
    }
  } catch { /* se usa el archivo */ }
  return config;
}
export const getConfig = () => config;
export const getTramites = () => config?.tramites || [];
export const getTramite = (id) => getTramites().find((t) => t.id === id) || null;

export function validarConfig(c) {
  if (!c || typeof c !== 'object') return { ok: false, error: 'El archivo no tiene el formato de trámites.' };
  if (!Array.isArray(c.tramites)) return { ok: false, error: 'Falta la lista “tramites”.' };
  for (const t of c.tramites) {
    if (!t || typeof t.id !== 'string' || typeof t.nombre !== 'string') return { ok: false, error: 'Hay un trámite sin “id” o sin “nombre”.' };
    if (!Array.isArray(t.documentos)) return { ok: false, error: `El trámite “${t.nombre}” no tiene lista de documentos.` };
    for (const d of t.documentos) {
      if (!d || typeof d.id !== 'string' || typeof d.nombre !== 'string') return { ok: false, error: `Un documento de “${t.nombre}” no tiene “id” o “nombre”.` };
    }
  }
  return { ok: true };
}

export function guardarTramites(nuevo) {
  config = nuevo;
  try { localStorage.setItem(CLAVE_TRAMITES, JSON.stringify(nuevo)); return true; }
  catch { toast(T.cuotaLlena, 'error', 6000); return false; }
}
export function restaurarTramites() {
  try { localStorage.removeItem(CLAVE_TRAMITES); } catch { /* nada */ }
  config = configArchivo;
}
export const hayTramitesEditados = () => { try { return !!localStorage.getItem(CLAVE_TRAMITES); } catch { return false; } };

/* ---------- Bitácora ---------- */
export function registrar(accion, { exp = null, solicitante = '', documento = '', resultado = '', detalle = '' } = {}) {
  const u = estado.usuario;
  estado.bitacora.unshift({
    id: uuid(), fecha: new Date().toISOString(),
    usuario: u?.nombre || '—', rol: u?.rol === 'admin' ? 'personal administrativo' : 'persona',
    expediente: exp, solicitante, documento, accion, resultado, detalle,
  });
  if (estado.bitacora.length > TOPE_BITACORA) estado.bitacora.length = TOPE_BITACORA;
  guardar();
}
export const bitacora = () => estado.bitacora;

/* ---------- Expedientes ---------- */
export function expedientesVisibles() {
  const lista = esAdmin() ? estado.expedientes : estado.expedientes.filter((e) => e.propietario === estado.usuario?.nombre);
  return [...lista].sort((a, b) => (b.actualizado || '').localeCompare(a.actualizado || ''));
}
export const todosLosExpedientes = () => estado.expedientes;
export const getExpediente = (id) => estado.expedientes.find((e) => e.id === id) || null;
export const expedienteDe = (tramiteId) => expedientesVisibles().find((e) => e.tramiteId === tramiteId) || null;

export function crearExpediente({ tramiteId, solicitante, datosExtra }) {
  const ahora = new Date().toISOString();
  const exp = {
    id: uuid(), tramiteId, propietario: estado.usuario.nombre, solicitante: solicitante.trim(),
    datosExtra: datosExtra || {}, creado: ahora, actualizado: ahora, notaInterna: '', docs: {},
  };
  estado.expedientes.push(exp);
  guardar();
  registrar('expediente creado', { exp: exp.id, solicitante: exp.solicitante, resultado: 'creado' });
  return exp;
}

export function actualizarSolicitante(expId, solicitante, datosExtra) {
  const exp = getExpediente(expId);
  exp.solicitante = solicitante.trim();
  exp.datosExtra = datosExtra;
  exp.actualizado = new Date().toISOString();
  guardar();
}

export function eliminarExpediente(expId) {
  const exp = getExpediente(expId);
  if (!exp) return;
  estado.expedientes = estado.expedientes.filter((e) => e.id !== expId);
  guardar();
  registrar('expediente eliminado', { exp: expId, solicitante: exp.solicitante, resultado: 'eliminado' });
}

// Guarda el resultado del motor de validación y agrega el intento al historial.
export function guardarResultado(expId, docId, nombreDoc, r) {
  const exp = getExpediente(expId);
  const previo = exp.docs[docId] || {};
  const ahora = new Date().toISOString();
  const intentos = [...(previo.intentos || []), {
    fecha: ahora, estado: r.estado, resumen: r.motivos[0] || (r.estado === 'validado' ? 'Documento validado.' : ''),
    calidad: !!r.calidad, imagen: !!r.conImagen,
  }];
  exp.docs[docId] = {
    estado: r.estado, motivos: r.motivos, campos: r.campos || { curp: null, fecha: null, monto: null },
    archivo: r.archivo?.nombre || '', tipoArchivo: r.archivo?.tipo || '', tamano: r.archivo?.tamano || 0,
    fecha: ahora, miniatura: r.miniatura || previo.miniatura || null, confianza: r.confianza ?? null,
    manual: false, intentos,
  };
  exp.actualizado = ahora;
  guardar();
  registrar('validación', { exp: expId, solicitante: exp.solicitante, documento: nombreDoc, resultado: r.estado, detalle: r.motivos.join(' ') });
}

export function quitarDocumento(expId, docId, nombreDoc) {
  const exp = getExpediente(expId);
  delete exp.docs[docId];
  exp.actualizado = new Date().toISOString();
  guardar();
  registrar('documento eliminado', { exp: expId, solicitante: exp.solicitante, documento: nombreDoc, resultado: 'pendiente' });
}

export function revisionManual(expId, docId, nombreDoc, { aprobar, motivo }) {
  const exp = getExpediente(expId);
  const d = exp.docs[docId];
  const ahora = new Date().toISOString();
  d.estado = aprobar ? 'validado' : 'rechazado';
  d.motivos = aprobar ? [] : [motivo.trim()];
  d.manual = true;
  d.decision = { por: estado.usuario.nombre, fecha: ahora, comentario: (motivo || '').trim() };
  exp.actualizado = ahora;
  guardar();
  registrar('revisión manual', {
    exp: expId, solicitante: exp.solicitante, documento: nombreDoc,
    resultado: aprobar ? 'validado' : 'rechazado', detalle: (motivo || '').trim(),
  });
}

export function guardarNota(expId, texto) {
  const exp = getExpediente(expId);
  exp.notaInterna = texto;
  guardar();
}

/* ---------- Cálculos ---------- */
export function infoExpediente(exp) {
  const tramite = getTramite(exp.tramiteId);
  if (!tramite) return { tramite: null, estado: 'incompleto', progreso: { validados: 0, total: 0 }, conteos: {} };
  const conteos = { validado: 0, revision: 0, rechazado: 0, pendiente: 0 };
  tramite.documentos.forEach((d) => { conteos[exp.docs[d.id]?.estado || 'pendiente']++; });
  return { tramite, estado: estadoExpediente(tramite, exp), progreso: progresoExpediente(tramite, exp), conteos };
}

export function indicadores() {
  const exps = todosLosExpedientes();
  let completos = 0, enRevision = 0, conResultado = 0, autoValidados = 0, intentosImagen = 0, rechazosCalidad = 0;
  const cola = [];
  exps.forEach((e) => {
    const { tramite, estado: est } = infoExpediente(e);
    if (est === 'completo') completos++;
    Object.entries(e.docs || {}).forEach(([docId, d]) => {
      if (d.estado === 'revision') {
        enRevision++;
        cola.push({ exp: e, docId, nombre: tramite?.documentos.find((x) => x.id === docId)?.nombre || docId, fecha: d.fecha });
      }
      if (d.estado && d.estado !== 'pendiente') { conResultado++; if (d.estado === 'validado' && !d.manual) autoValidados++; }
      (d.intentos || []).forEach((i) => { if (i.imagen) { intentosImagen++; if (i.calidad) rechazosCalidad++; } });
    });
  });
  cola.sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  return {
    total: exps.length, completos, enRevision,
    pctAuto: pct(autoValidados, conResultado), pctCalidad: pct(rechazosCalidad, intentosImagen), cola,
  };
}

/* ---------- Exportar, importar y borrar ---------- */
function sinMiniaturas(e) {
  const copia = JSON.parse(JSON.stringify(e));
  Object.values(copia.docs || {}).forEach((d) => { delete d.miniatura; });
  return copia;
}
export function datosParaExportar() {
  return {
    version: VERSION, exportado: new Date().toISOString(), aplicacion: 'tramio',
    expedientes: expedientesVisibles().map(sinMiniaturas), bitacora: estado.bitacora,
  };
}
export const expedienteParaExportar = (id) => sinMiniaturas(getExpediente(id));

export function validarImportacion(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, error: 'El archivo no es un respaldo de Tramio.' };
  if (typeof o.version !== 'number') return { ok: false, error: 'Falta el número de versión. ¿Es un archivo de Tramio?' };
  if (o.version > VERSION) return { ok: false, error: 'El archivo es de una versión más nueva de Tramio.' };
  if (!Array.isArray(o.expedientes)) return { ok: false, error: 'Falta la lista de expedientes.' };
  for (const e of o.expedientes) {
    if (!e || typeof e.id !== 'string' || typeof e.tramiteId !== 'string' || typeof e.docs !== 'object' || e.docs === null) {
      return { ok: false, error: 'Hay un expediente con datos incompletos.' };
    }
  }
  if (o.bitacora !== undefined && !Array.isArray(o.bitacora)) return { ok: false, error: 'La bitácora no tiene el formato esperado.' };
  return { ok: true };
}

export function importar(o, modo) {
  const nuevos = migrar({ ...o, usuario: null }).expedientes;
  const bit = Array.isArray(o.bitacora) ? o.bitacora : [];
  if (modo === 'reemplazar') {
    estado.expedientes = nuevos; estado.bitacora = bit.slice(0, TOPE_BITACORA);
  } else {
    const ids = new Set(estado.expedientes.map((e) => e.id));
    nuevos.forEach((e) => { if (!ids.has(e.id)) estado.expedientes.push(e); });
    const idsB = new Set(estado.bitacora.map((b) => b.id));
    estado.bitacora = [...estado.bitacora, ...bit.filter((b) => !idsB.has(b.id))]
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')).slice(0, TOPE_BITACORA);
  }
  guardar();
  registrar('importación', { resultado: modo, detalle: `${nuevos.length} expedientes en el archivo` });
}

export function borrarTodo() {
  try { localStorage.removeItem(CLAVE); } catch { /* nada */ }
  estado = estadoNuevo();
}
