// Mis expedientes (#/mis).
import * as store from '../store.js';
import { html, montar, barra, insignia, estadoVacio, fmtFecha, confirmar, toast, T } from '../ui.js';

export function render(cont) {
  function pintar() {
    const exps = store.expedientesVisibles();
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><h1>Mis expedientes</h1><p>Aquí están los trámites que has iniciado en este dispositivo.</p></div>
      ${exps.length ? html`<div class="pila">${exps.map((e) => {
        const i = store.infoExpediente(e);
        return html`<article class="tarjeta pila" data-exp="${e.id}">
          <div class="fila-entre"><h2>${i.tramite?.nombre || 'Trámite que ya no existe'}</h2>${insignia(i.estado, true)}</div>
          <dl class="datos">
            <div class="dato"><dt>Solicitante</dt><dd class="cortar">${e.solicitante}</dd></div>
            <div class="dato"><dt>Última actualización</dt><dd>${fmtFecha(e.actualizado)}</dd></div>
          </dl>
          ${barra(i.progreso.validados, i.progreso.total, 'Avance del expediente')}
          <p class="nota">${i.progreso.validados} de ${i.progreso.total} documentos obligatorios validados</p>
          <div class="botones-fila">
            ${i.tramite ? html`<a class="boton" href="#/tramite/${encodeURIComponent(e.tramiteId)}">Abrir</a>` : ''}
            <button type="button" class="boton boton-riesgo" data-eliminar="${e.id}">Eliminar</button>
          </div>
        </article>`;
      })}</div>`
      : html`<div class="tarjeta">${estadoVacio({ texto: 'Aún no has iniciado ningún trámite', boton: 'Ver trámites', href: '#/catalogo' })}</div>`}
    </section>`);
    cont.querySelectorAll('[data-eliminar]').forEach((b) => b.addEventListener('click', async () => {
      const exp = store.getExpediente(b.dataset.eliminar);
      const ok = await confirmar({ titulo: '¿Eliminar este expediente?', mensaje: `Se borrarán el expediente de ${exp.solicitante} y los datos leídos de sus documentos. No se puede deshacer.`, textoOk: 'Eliminar', peligro: true });
      if (!ok) return;
      store.eliminarExpediente(exp.id);
      toast('Expediente eliminado.', 'exito');
      pintar();
      cont.querySelector('h1').focus();
    }));
  }
  pintar();
}
