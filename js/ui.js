// Utilidades de interfaz: escape seguro, plantillas, componentes, avisos y diálogos.
import { normalizar } from './validation/rules.js';

/* ---------- Texto centralizado (español de México) ---------- */
export const T = {
  app: 'Tramio',
  tagline: 'Tus trámites, claros desde el primer paso.',
  version: '1.0.0',
  sinConexion: 'Sin conexión. La lectura automática puede no funcionar; tus documentos pasarán a revisión.',
  conexionVuelve: 'Volvió la conexión.',
  errorPantalla: 'Algo salió mal en esta pantalla',
  errorPantallaAyuda: 'Puedes volver al inicio e intentarlo de nuevo.',
  volverInicio: 'Volver al inicio',
  demo: 'Demostración. No subas documentos reales; usa los de ejemplo.',
  demoPin: 'Esta es una versión de demostración: el PIN no protege información real y tus datos se quedan en este dispositivo.',
  soloDispositivo: 'En esta versión solo ves las solicitudes guardadas en este dispositivo.',
  cuotaLlena: 'No hay espacio en el navegador para guardar más. Borra expedientes que ya no uses e inténtalo de nuevo.',
  configFalla: 'No pudimos cargar los trámites. Abre la app con Live Server, no con doble clic en el archivo.',
  estadoDoc: { pendiente: 'Pendiente', validado: 'Validado', revision: 'En revisión', rechazado: 'Rechazado' },
  estadoExp: { completo: 'Completo', rechazado: 'Con documentos rechazados', revision: 'En revisión', incompleto: 'Incompleto' },
};

/* ---------- Escape y plantillas seguras ---------- */
export class Seguro { constructor(s) { this.s = s; } toString() { return this.s; } }
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const crudo = (s) => new Seguro(s);
function unir(v) {
  if (v instanceof Seguro) return v.s;
  if (Array.isArray(v)) return v.map(unir).join('');
  if (v === false || v === null || v === undefined) return '';
  return esc(v);
}
// Plantilla etiquetada: todo valor interpolado se escapa, salvo otro html``.
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += unir(vals[i]); });
  return new Seguro(out);
}
// Los anchos dinámicos van en data-w y se aplican por CSSOM (compatible con la política CSP).
export function aplicarAnchos(raiz) {
  raiz.querySelectorAll('[data-w]').forEach((e) => { e.style.width = `${e.dataset.w}%`; });
}
export function montar(el, seguro) { el.innerHTML = seguro.s; aplicarAnchos(el); return el; }
export function crear(seguro) { const t = document.createElement('template'); t.innerHTML = seguro.s; aplicarAnchos(t.content); return t.content.firstElementChild; }

/* ---------- Componentes ---------- */
export const icono = (nombre, clase = '') =>
  html`<svg class="icono ${clase}" aria-hidden="true" focusable="false"><use href="assets/icons.svg#i-${nombre}"></use></svg>`;

const ICONO_ESTADO = { pendiente: 'archivo', validado: 'palomita', revision: 'reloj', rechazado: 'equis', completo: 'palomita', incompleto: 'lista' };
export function insignia(estado, esExpediente = false) {
  const texto = esExpediente ? T.estadoExp[estado] : T.estadoDoc[estado];
  return html`<span class="insignia insignia-${estado}">${icono(ICONO_ESTADO[estado] || 'archivo')}<span>${texto}</span></span>`;
}

export function barra(valor, total, etiqueta = 'Progreso') {
  const pct = total ? Math.round((valor / total) * 100) : 0;
  return html`<div class="progreso ${total && valor >= total ? 'completo' : ''}" role="progressbar" aria-label="${etiqueta}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${valor}"><span data-w="${pct}"></span></div>`;
}

export function estadoVacio({ texto, boton, href, id }) {
  return html`<div class="vacio">
    <svg viewBox="0 0 200 120" role="img" aria-label="Ilustración de una ruta con pasos">
      <path d="M20 90 C60 90 60 40 100 40 S140 90 180 60" fill="none" stroke="#4338CA" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round"/>
      <circle cx="20" cy="90" r="10" fill="#0F766E"/>
      <circle cx="100" cy="40" r="14" fill="#4338CA"/>
      <path d="M94 40l4.5 4.5L107 35" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="180" cy="60" r="10" fill="#FBBF24"/>
    </svg>
    <p>${texto}</p>
    ${boton ? (href ? html`<a class="boton" href="${href}">${boton}</a>` : html`<button type="button" class="boton" id="${id || 'vacio-accion'}">${boton}</button>`) : ''}
  </div>`;
}

export function mensajeError(id, texto) {
  return html`<p class="mensaje-error" id="${id}" ${texto ? '' : crudo('hidden')}>${icono('alerta')}<span>${texto || ''}</span></p>`;
}

/* ---------- Fechas ---------- */
export function fmtFecha(iso, conHora = true) {
  if (!iso) return '—';
  const f = new Date(iso);
  if (isNaN(f)) return '—';
  return new Intl.DateTimeFormat('es-MX', conHora ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(f);
}
export function fmtFechaCorta(iso) { return fmtFecha(iso, false); }
export function hoyISO() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/* ---------- Texto ---------- */
export const sinAcentos = (t) => normalizar(t).toLowerCase();
export const primerNombre = (n) => String(n || '').trim().split(/\s+/)[0] || '';
export function slug(t) {
  return normalizar(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
}
export function tamanoLegible(bytes) {
  if (!bytes && bytes !== 0) return '';
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* ---------- Descargas ---------- */
export function descargar(nombre, contenido, tipo = 'application/json') {
  const blob = new Blob([contenido], { type: `${tipo};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Aviso emergente (toast) ---------- */
const ICONO_TOAST = { exito: 'palomita', error: 'alerta', aviso: 'alerta', info: 'ayuda' };
export function toast(mensaje, tipo = 'info', ms = 4000) {
  const zona = document.getElementById('toasts');
  const el = crear(html`<div class="toast toast-${tipo}">${icono(ICONO_TOAST[tipo] || 'ayuda')}<span>${mensaje}</span></div>`);
  zona.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

/* ---------- Diálogo (atrapa el foco, Escape cierra) ---------- */
let contador = 0;
export function dialogo({ titulo, mensaje = '', contenido = null, acciones, ancho = false }) {
  const acc = acciones || [
    { id: 'cancelar', texto: 'Cancelar', clase: 'boton-secundario' },
    { id: 'ok', texto: 'Aceptar', clase: '' },
  ];
  const n = ++contador;
  const cont = document.getElementById('dialogos');
  const previo = document.activeElement;
  const fondo = crear(html`<div class="dialogo-fondo">
    <div class="dialogo ${ancho ? 'dialogo-ancho' : ''}" role="dialog" aria-modal="true" aria-labelledby="dlg-t-${n}" ${mensaje ? crudo(`aria-describedby="dlg-m-${n}"`) : ''}>
      <h2 id="dlg-t-${n}">${titulo}</h2>
      ${mensaje ? html`<p id="dlg-m-${n}">${mensaje}</p>` : ''}
      ${contenido}
      <div class="acciones">${acc.map((a) => html`<button type="button" class="boton ${a.clase || ''}" data-accion="${a.id}">${a.texto}</button>`)}</div>
    </div></div>`);
  cont.appendChild(fondo);
  const caja = fondo.querySelector('.dialogo');
  const interactivos = () => [...caja.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled);
  (caja.querySelector('[data-accion]:last-child') || caja).focus();
  document.body.style.overflow = 'hidden';
  return new Promise((resolver) => {
    const cerrar = (valor) => {
      document.removeEventListener('keydown', teclas, true);
      fondo.remove();
      document.body.style.overflow = '';
      if (previo && previo.focus && document.contains(previo)) previo.focus();
      resolver(valor);
    };
    function teclas(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(null); }
      else if (e.key === 'Tab') {
        const lista = interactivos(); if (!lista.length) return;
        const primero = lista[0], ultimo = lista[lista.length - 1];
        if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
        else if (!caja.contains(document.activeElement)) { e.preventDefault(); primero.focus(); }
      }
    }
    document.addEventListener('keydown', teclas, true);
    fondo.addEventListener('click', (e) => {
      if (e.target === fondo) cerrar(null);
      const b = e.target.closest('[data-accion]');
      if (b) cerrar(b.dataset.accion);
    });
  });
}

export async function confirmar({ titulo, mensaje, textoOk = 'Aceptar', peligro = false }) {
  const r = await dialogo({
    titulo, mensaje,
    acciones: [
      { id: 'cancelar', texto: 'Cancelar', clase: 'boton-secundario' },
      { id: 'ok', texto: textoOk, clase: peligro ? 'boton-riesgo' : '' },
    ],
  });
  return r === 'ok';
}

export function verImagen(src, titulo) {
  return dialogo({
    titulo, ancho: true,
    contenido: html`<img src="${src}" alt="Vista ampliada de ${titulo}">`,
    acciones: [{ id: 'cerrar', texto: 'Cerrar', clase: 'boton-secundario' }],
  });
}

/* ---------- Formularios ---------- */
export function mostrarErrorCampo(raiz, id, texto) {
  const campo = raiz.querySelector(`#${CSS.escape(id)}`);
  const msg = raiz.querySelector(`#err-${CSS.escape(id)}`);
  const caja = campo?.closest('.campo');
  if (caja) caja.classList.toggle('campo-error', !!texto);
  if (campo) { if (texto) { campo.setAttribute('aria-invalid', 'true'); campo.setAttribute('aria-describedby', `err-${id}`); } else { campo.removeAttribute('aria-invalid'); } }
  if (msg) { msg.hidden = !texto; msg.querySelector('span').textContent = texto || ''; }
}
