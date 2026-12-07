// Guía, captura y resultado de un documento (#/tramite/:tramiteId/documento/:docId).
import * as store from '../store.js';
import { procesarDocumento } from '../validation/pipeline.js';
import { html, montar, icono, insignia, mensajeError, toast, confirmar, fmtFecha, tamanoLegible, crudo } from '../ui.js';

const enc = encodeURIComponent;
const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

const ILUSTRACION_EJEMPLO = html`<svg viewBox="0 0 240 170" role="img" aria-label="Hoja con marcas en las cuatro esquinas">
  <rect width="240" height="170" rx="12" fill="#EEF0FF"/>
  <rect x="62" y="16" width="116" height="138" rx="6" fill="#fff" stroke="#C9CEDF" stroke-width="2"/>
  <rect x="76" y="34" width="60" height="7" rx="3.5" fill="#4338CA"/>
  <rect x="76" y="52" width="88" height="5" rx="2.5" fill="#C9CEDF"/><rect x="76" y="64" width="88" height="5" rx="2.5" fill="#C9CEDF"/>
  <rect x="76" y="76" width="70" height="5" rx="2.5" fill="#C9CEDF"/><rect x="76" y="96" width="88" height="5" rx="2.5" fill="#C9CEDF"/>
  <rect x="76" y="108" width="52" height="5" rx="2.5" fill="#C9CEDF"/>
  <g fill="none" stroke="#0F766E" stroke-width="4" stroke-linecap="round">
    <path d="M52 34V22a6 6 0 0 1 6-6h12"/><path d="M188 16h12a6 6 0 0 1 6 6v12" transform="translate(-16 0)"/>
    <path d="M52 136v12a6 6 0 0 0 6 6h12"/><path d="M172 154h12a6 6 0 0 0 6-6v-12"/>
  </g>
  <path d="M138 128l8 8 16-17" fill="none" stroke="#15803D" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export function render(cont, { tramiteId, docId }) {
  const tramite = store.getTramite(tramiteId);
  const doc = tramite?.documentos.find((d) => d.id === docId);
  const exp = tramite ? store.expedienteDe(tramiteId) : null;
  if (!tramite || !doc) return 'no-encontrado';
  if (!exp) { location.replace(`#/tramite/${enc(tramiteId)}`); return; }

  let archivo = null;
  let urlPrevia = null;
  let procesando = false;
  let mostrarCaptura = !exp.docs[docId] || exp.docs[docId].estado === 'pendiente';
  let ultimasMetricas = null;
  let vivo = true;
  const camara = { accept: 'image/*,application/pdf' };
  const formatos = (doc.formatos || ['JPG', 'PNG', 'PDF']).join(', ');
  const maxMb = store.getConfig().max_mb ?? 10;

  const siguiente = () => {
    const docs = tramite.documentos;
    const i = docs.findIndex((d) => d.id === docId);
    const pend = (d) => (exp.docs[d.id]?.estado || 'pendiente') === 'pendiente';
    return [...docs.slice(i + 1), ...docs.slice(0, i)].find(pend) || null;
  };

  function revocar() { if (urlPrevia) { URL.revokeObjectURL(urlPrevia); urlPrevia = null; } }

  /* ---------- Pantalla completa ---------- */
  function pintar() {
    const guardado = store.getExpediente(exp.id).docs[docId];
    const verResultado = !!guardado && guardado.estado !== 'pendiente' && !mostrarCaptura && !procesando;
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><span class="kicker">${tramite.nombre}</span><h1>${doc.nombre}</h1>
        <p class="nota">Solicitante: <strong class="cortar">${exp.solicitante}</strong></p></div>
      <div id="zona-resultado" aria-live="polite">${verResultado ? tarjetaResultado(guardado) : ''}</div>
      ${!verResultado ? guia() : ''}
      <div id="zona-captura">${!verResultado && !procesando ? '' : ''}</div>
      <div id="zona-proceso" aria-live="polite"></div>
      ${guardado?.intentos?.length ? historial(guardado) : ''}
      ${guardado && guardado.estado !== 'pendiente' ? html`<button type="button" class="boton boton-riesgo" id="quitar">${icono('papelera')} Quitar este documento</button>` : ''}
      ${DEBUG ? html`<div class="depuracion" id="depuracion">Modo diagnóstico (?debug=1). Aún no hay mediciones.</div>` : ''}
    </section>`);
    if (!verResultado) pintarCaptura(); else enlazarResultado(guardado);
    cont.querySelector('#quitar')?.addEventListener('click', quitar);
    pintarDepuracion();
  }

  function guia() {
    return html`
      <div class="tarjeta pila">
        <h2>Cómo tomarlo</h2>
        <p>${doc.ayuda}</p>
        <ul class="consejos pila-s">${(doc.consejos?.length ? doc.consejos : ['Que se vean los cuatro bordes', 'Sin sombras ni reflejos', 'Texto legible', 'Sin dedos tapando']).map((c) => html`<li>${icono('palomita')}<span>${c}</span></li>`)}</ul>
        <p class="nota">Formatos aceptados: ${formatos}. Tamaño máximo: ${maxMb} MB.</p>
      </div>
      <div class="tarjeta ejemplo-visual">
        ${doc.ejemplo ? html`<img src="${doc.ejemplo}" alt="Ejemplo de ${doc.nombre} bien tomado">` : ILUSTRACION_EJEMPLO}
        <p class="nota">Así debe verse: completo, recto y con buena luz</p>
      </div>`;
  }

  /* ---------- Zona de captura ---------- */
  function pintarCaptura() {
    const z = cont.querySelector('#zona-captura');
    if (!z) return;
    const esImagen = archivo && /^image\//.test(archivo.type);
    montar(z, html`<div class="pila">
      <div class="captura-botones">
        <button type="button" class="boton" id="btn-foto">${icono('camara')} Tomar foto</button>
        <button type="button" class="boton boton-secundario" id="btn-archivo">${icono('subir')} Elegir archivo</button>
      </div>
      <input type="file" id="in-foto" class="sr-only" accept="${camara.accept}" capture="environment" tabindex="-1" aria-label="Tomar foto del documento">
      <input type="file" id="in-archivo" class="sr-only" accept="image/*,application/pdf" tabindex="-1" aria-label="Elegir archivo del documento">
      ${archivo ? html`<div class="tarjeta pila">
        <h2>Tu archivo</h2>
        ${esImagen && urlPrevia ? html`<img class="vista-previa" src="${urlPrevia}" alt="Vista previa del archivo elegido">`
          : html`<div class="fila">${icono('archivo', 'icono-l')}<span class="cortar"><strong>${archivo.name}</strong></span></div>`}
        <p class="nota cortar">${archivo.name} · ${tamanoLegible(archivo.size)}</p>
        <div class="botones">
          <button type="button" class="boton" id="btn-validar">Validar documento</button>
          <button type="button" class="boton boton-secundario" id="btn-cambiar">Cambiar archivo</button>
        </div></div>` : ''}
    </div>`);
    const elegir = (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      revocar(); archivo = f;
      if (/^image\//.test(f.type)) urlPrevia = URL.createObjectURL(f);
      pintarCaptura();
      cont.querySelector('#btn-validar')?.focus();
    };
    z.querySelector('#btn-foto').addEventListener('click', () => z.querySelector('#in-foto').click());
    z.querySelector('#btn-archivo').addEventListener('click', () => z.querySelector('#in-archivo').click());
    z.querySelector('#in-foto').addEventListener('change', elegir);
    z.querySelector('#in-archivo').addEventListener('change', elegir);
    z.querySelector('#btn-validar')?.addEventListener('click', validar);
    z.querySelector('#btn-cambiar')?.addEventListener('click', () => z.querySelector('#in-archivo').click());
  }

  /* ---------- Validación ---------- */
  async function validar() {
    if (!archivo || procesando) return;
    procesando = true;
    const z = cont.querySelector('#zona-captura');
    z.hidden = true;
    const p = cont.querySelector('#zona-proceso');
    montar(p, html`<div class="tarjeta pila" id="tarjeta-proceso">
      <h2>Validando tu documento</h2>
      <div class="etapa"><span class="cargando" aria-hidden="true"></span><p id="texto-etapa" role="status">Revisando la calidad de la imagen…</p></div>
      <div class="progreso" role="progressbar" aria-label="Avance de la validación" aria-valuemin="0" aria-valuemax="100" aria-valuenow="5" id="barra-proceso"><span data-w="5"></span></div>
    </div>`);
    cont.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const texto = p.querySelector('#texto-etapa');
    const barra = p.querySelector('#barra-proceso');
    const poner = (t, pct) => {
      texto.textContent = t;
      barra.setAttribute('aria-valuenow', String(pct));
      barra.firstElementChild.style.width = `${pct}%`;
    };

    let r;
    try {
      r = await procesarDocumento({
        archivo, doc, solicitante: exp.solicitante, config: store.getConfig(),
        alProgreso: ({ etapa, valor }) => {
          if (!vivo) return;
          if (etapa === 'calidad') poner('Revisando la calidad de la imagen…', 8);
          else if (etapa === 'ocr') {
            const v = Math.round((valor || 0) * 100);
            poner(`Leyendo el documento… la primera vez puede tardar un poco (${v} %)`, 10 + Math.round(v * 0.8));
          } else poner('Validando el contenido…', 95);
        },
      });
    } catch (e) {
      console.error(e);
      r = { estado: 'revision', motivos: ['No se pudo leer el documento automáticamente. Una persona lo revisará.'], campos: { curp: null, fecha: null, monto: null }, confianza: null, miniatura: null, archivo: { nombre: archivo.name, tipo: archivo.type, tamano: archivo.size }, calidad: false, conImagen: false, metricas: null };
    }
    store.guardarResultado(exp.id, docId, doc.nombre, r);
    ultimasMetricas = r.metricas;
    procesando = false;
    if (!vivo) return;
    archivo = null; revocar(); mostrarCaptura = false;
    pintar();
    const titulo = cont.querySelector('#titulo-resultado');
    if (titulo) titulo.focus();
  }

  /* ---------- Resultado ---------- */
  function datosLeidos(c) {
    const items = [];
    if (c?.curp) items.push(['CURP', c.curp]);
    if (c?.fecha) items.push(['Fecha', fmtFecha(c.fecha + 'T12:00:00', false)]);
    if (c?.monto !== null && c?.monto !== undefined) items.push(['Monto', new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(c.monto)]);
    return items.length ? html`<dl class="datos">${items.map(([k, v]) => html`<div class="dato"><dt>${k}</dt><dd class="cortar mono">${v}</dd></div>`)}</dl>` : '';
  }

  function listaMotivos(motivos, icon) {
    return html`<ul class="lista-motivos">${motivos.map((m) => html`<li>${icono(icon)}<span>${m}</span></li>`)}</ul>`;
  }

  function tarjetaResultado(g) {
    const sig = siguiente();
    const manual = g.manual && g.decision ? html`<p class="nota">Decisión de ${g.decision.por} el ${fmtFecha(g.decision.fecha)}${g.decision.comentario ? `: ${g.decision.comentario}` : ''}</p>` : '';
    const mini = g.miniatura ? html`<img class="miniatura" src="${g.miniatura}" alt="Miniatura de ${doc.nombre}">` : '';
    if (g.estado === 'validado') {
      return html`<div class="tarjeta tarjeta-exito pila">
        <div class="fila-entre"><h2 id="titulo-resultado" tabindex="-1">Documento validado</h2>${insignia('validado')}</div>
        <p>Listo, tu documento quedó validado.</p>
        <div class="fila">${mini}${datosLeidos(g.campos)}</div>${manual}
        <div class="botones">
          <a class="boton" href="${sig ? `#/tramite/${enc(tramiteId)}/documento/${enc(sig.id)}` : `#/tramite/${enc(tramiteId)}`}">${sig ? 'Siguiente documento' : 'Ver mi expediente'}</a>
          <button type="button" class="boton boton-secundario" id="resubir">Volver a subir</button>
        </div></div>`;
    }
    if (g.estado === 'rechazado') {
      return html`<div class="tarjeta tarjeta-error pila">
        <div class="fila-entre"><h2 id="titulo-resultado" tabindex="-1">No pudimos validar este documento</h2>${insignia('rechazado')}</div>
        ${listaMotivos(g.motivos, 'alerta')}${mini}${manual}
        <button type="button" class="boton" id="resubir">Intentar de nuevo</button></div>`;
    }
    return html`<div class="tarjeta tarjeta-revision pila">
      <div class="fila-entre"><h2 id="titulo-resultado" tabindex="-1">Tu documento está en revisión</h2>${insignia('revision')}</div>
      <p>Una persona lo revisará; puedes seguir con los demás documentos.</p>
      ${listaMotivos(g.motivos, 'reloj')}${mini}
      <div class="botones">
        <a class="boton" href="${sig ? `#/tramite/${enc(tramiteId)}/documento/${enc(sig.id)}` : `#/tramite/${enc(tramiteId)}`}">Continuar</a>
        <button type="button" class="boton boton-secundario" id="resubir">Volver a subir</button>
      </div></div>`;
  }

  function enlazarResultado() {
    cont.querySelector('#resubir')?.addEventListener('click', () => { mostrarCaptura = true; archivo = null; revocar(); pintar(); cont.querySelector('#btn-foto')?.focus(); });
  }

  function historial(g) {
    return html`<details class="plegable"><summary>Historial de intentos (${g.intentos.length})</summary>
      <div class="contenido"><ol class="pila-s">${g.intentos.map((i, n) => html`<li class="fila-entre">
        <span><strong>Intento ${n + 1}</strong> · <span class="nota">${fmtFecha(i.fecha)}</span></span>${insignia(i.estado)}</li>`)}</ol></div></details>`;
  }

  async function quitar() {
    const ok = await confirmar({ titulo: '¿Quitar este documento?', mensaje: 'El documento volverá a estar pendiente y se borrarán los datos leídos.', textoOk: 'Quitar', peligro: true });
    if (!ok) return;
    store.quitarDocumento(exp.id, docId, doc.nombre);
    toast('Documento quitado.', 'exito');
    archivo = null; revocar(); mostrarCaptura = true; pintar();
    cont.querySelector('h1').focus();
  }

  function pintarDepuracion() {
    const d = cont.querySelector('#depuracion');
    if (!d) return;
    const g = store.getExpediente(exp.id).docs[docId];
    const m = ultimasMetricas;
    d.textContent = m
      ? `Diagnóstico — lado menor: ${Math.round(m.ladoMenor)} px · brillo: ${m.brillo.toFixed(1)} · nitidez: ${m.nitidez.toFixed(1)} · confianza OCR: ${m.confianza !== undefined ? Math.round(m.confianza) + ' %' : 'sin OCR'}`
      : `Modo diagnóstico (?debug=1). ${g?.confianza != null ? `Última confianza OCR guardada: ${g.confianza} %.` : 'Aún no hay mediciones.'}`;
  }

  pintar();
  return () => { vivo = false; revocar(); };
}
