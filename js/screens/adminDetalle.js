// Detalle y revisión manual de un expediente (#/admin/expediente/:expId).
import * as store from '../store.js';
import { html, montar, icono, insignia, mensajeError, fmtFecha, tamanoLegible, verImagen, descargar, toast, T } from '../ui.js';

export function render(cont, { expId }) {
  const exp = store.getExpediente(expId);
  if (!exp) return 'no-encontrado';
  const tramite = store.getTramite(exp.tramiteId);
  if (!tramite) {
    montar(cont, html`<section class="pantalla"><div class="tarjeta tarjeta-error pila"><h1>Trámite no disponible</h1><p>El trámite de este expediente ya no existe en la configuración.</p><a class="boton boton-secundario" href="#/admin">Volver al panel</a></div></section>`);
    return;
  }

  function pintar() {
    const info = store.infoExpediente(exp);
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><span class="kicker">${tramite.nombre}</span><h1 class="cortar">${exp.solicitante}</h1></div>
      <div class="tarjeta pila">
        <div class="fila-entre"><strong>Estado</strong>${insignia(info.estado, true)}</div>
        <dl class="datos">
          <div class="dato"><dt>Propietario</dt><dd class="cortar">${exp.propietario}</dd></div>
          <div class="dato"><dt>Creado</dt><dd>${fmtFecha(exp.creado)}</dd></div>
          <div class="dato"><dt>Actualizado</dt><dd>${fmtFecha(exp.actualizado)}</dd></div>
          ${Object.entries(exp.datosExtra || {}).filter(([, v]) => v).map(([k, v]) => html`<div class="dato"><dt>${tramite.campos_solicitante.find((c) => c.id === k)?.etiqueta || k}</dt><dd>${v}</dd></div>`)}
        </dl>
      </div>
      <div class="pila">${tramite.documentos.map((d) => tarjetaDoc(d, exp.docs[d.id]))}</div>
      <div class="tarjeta pila">
        <h2>Nota interna</h2>
        <div class="campo"><label for="nota">Solo la ve el personal administrativo</label><textarea id="nota">${exp.notaInterna}</textarea></div>
        <button type="button" class="boton boton-secundario" id="guardar-nota">Guardar nota</button>
      </div>
      <button type="button" class="boton boton-secundario" id="exportar">${icono('descargar')} Exportar expediente</button>
    </section>`);
    enlazar();
  }

  function tarjetaDoc(d, g) {
    if (!g || g.estado === 'pendiente') {
      return html`<article class="tarjeta pila-s"><div class="fila-entre"><h2>${d.nombre}</h2>${insignia('pendiente')}</div><p class="suave">La persona todavía no sube este documento.</p></article>`;
    }
    const c = g.campos || {};
    return html`<article class="tarjeta pila" data-doc="${d.id}">
      <div class="fila-entre"><h2>${d.nombre}</h2>${insignia(g.estado)}</div>
      <div class="doc-revision">
        ${g.miniatura ? html`<button type="button" class="miniatura-boton" data-ampliar="${d.id}" aria-label="Ampliar la miniatura de ${d.nombre}"><img class="miniatura" src="${g.miniatura}" alt="Miniatura de ${d.nombre}"></button>` : html`<div class="miniatura" role="img" aria-label="Sin miniatura">${icono('archivo', 'icono-l')}</div>`}
        <div class="pila-s">
          <p class="nota cortar">${g.archivo || 'Archivo'}${g.tamano ? ` · ${tamanoLegible(g.tamano)}` : ''}</p>
          <p class="nota">${fmtFecha(g.fecha)} · ${g.intentos?.length || 0} intento(s)${g.confianza != null ? ` · confianza ${g.confianza} %` : ''}</p>
        </div>
      </div>
      ${g.motivos?.length ? html`<ul class="lista-motivos">${g.motivos.map((m) => html`<li>${icono(g.estado === 'validado' ? 'palomita' : 'alerta')}<span>${m}</span></li>`)}</ul>` : ''}
      ${c.curp || c.fecha || c.monto != null ? html`<dl class="datos">
        ${c.curp ? html`<div class="dato"><dt>CURP leída</dt><dd class="mono">${c.curp}</dd></div>` : ''}
        ${c.fecha ? html`<div class="dato"><dt>Fecha leída</dt><dd>${fmtFecha(c.fecha + 'T12:00:00', false)}</dd></div>` : ''}
        ${c.monto != null ? html`<div class="dato"><dt>Monto leído</dt><dd>${new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(c.monto)}</dd></div>` : ''}</dl>` : ''}
      ${g.manual && g.decision ? html`<p class="nota">Revisión manual de ${g.decision.por} el ${fmtFecha(g.decision.fecha)}${g.decision.comentario ? `: ${g.decision.comentario}` : ''}</p>` : ''}
      <div class="acciones-revision">
        <div class="campo"><label for="motivo-${d.id}">Motivo (obligatorio para rechazar, mínimo 5 letras)</label>
          <textarea id="motivo-${d.id}" data-motivo="${d.id}"></textarea>${mensajeError(`err-motivo-${d.id}`, '')}</div>
        <div class="botones-fila">
          <button type="button" class="boton" data-aprobar="${d.id}">${icono('palomita')} Aprobar</button>
          <button type="button" class="boton boton-riesgo" data-rechazar="${d.id}">${icono('equis')} Rechazar</button>
        </div>
      </div>
    </article>`;
  }

  function enlazar() {
    cont.querySelectorAll('[data-ampliar]').forEach((b) => b.addEventListener('click', () => {
      const d = tramite.documentos.find((x) => x.id === b.dataset.ampliar);
      verImagen(exp.docs[d.id].miniatura, d.nombre);
    }));
    const decidir = (docId, aprobar) => {
      const d = tramite.documentos.find((x) => x.id === docId);
      const campo = cont.querySelector(`#motivo-${CSS.escape(docId)}`);
      const err = cont.querySelector(`#err-motivo-${CSS.escape(docId)}`);
      const motivo = campo.value.trim();
      if (!aprobar && motivo.length < 5) {
        err.hidden = false; err.querySelector('span').textContent = 'Escribe un motivo de al menos 5 letras; la persona lo verá.';
        campo.setAttribute('aria-invalid', 'true'); campo.focus(); return;
      }
      store.revisionManual(exp.id, docId, d.nombre, { aprobar, motivo });
      toast(aprobar ? 'Documento aprobado.' : 'Documento rechazado. La persona verá tu motivo.', 'exito');
      pintar();
      cont.querySelector(`[data-doc="${CSS.escape(docId)}"] h2`)?.setAttribute('tabindex', '-1');
      cont.querySelector(`[data-doc="${CSS.escape(docId)}"] h2`)?.focus();
    };
    cont.querySelectorAll('[data-aprobar]').forEach((b) => b.addEventListener('click', () => decidir(b.dataset.aprobar, true)));
    cont.querySelectorAll('[data-rechazar]').forEach((b) => b.addEventListener('click', () => decidir(b.dataset.rechazar, false)));
    cont.querySelector('#guardar-nota').addEventListener('click', () => { store.guardarNota(exp.id, cont.querySelector('#nota').value); toast('Nota guardada.', 'exito'); });
    cont.querySelector('#exportar').addEventListener('click', () => {
      descargar(`tramio-expediente-${exp.id.slice(0, 8)}.json`, JSON.stringify(store.expedienteParaExportar(exp.id), null, 2));
      store.registrar('exportación', { exp: exp.id, solicitante: exp.solicitante, resultado: 'expediente' });
      toast('Descargamos el expediente.', 'exito');
    });
  }

  pintar();
}
