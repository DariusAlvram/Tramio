// Catálogo de trámites (#/catalogo).
import * as store from '../store.js';
import { html, montar, icono, barra, estadoVacio, primerNombre, sinAcentos, T } from '../ui.js';

export function render(cont) {
  const u = store.usuario();
  const tramites = store.getTramites();
  montar(cont, html`<section class="pantalla">
    <div class="cabecera-pantalla">
      <h1>Hola, ${primerNombre(u.nombre)}</h1>
      <p>Elige el trámite que vas a realizar.</p>
    </div>
    <div class="campo">
      <label for="buscar">Buscar trámite</label>
      <input class="entrada" id="buscar" type="search" placeholder="Por ejemplo: inscripción" autocomplete="off">
    </div>
    <div id="lista" class="catalogo-rejilla"></div>
  </section>`);

  const lista = cont.querySelector('#lista');
  const buscar = cont.querySelector('#buscar');

  function tarjeta(t) {
    const exp = store.expedienteDe(t.id);
    const info = exp ? store.infoExpediente(exp) : null;
    return html`<article class="tarjeta tarjeta-tramite">
      <div class="pila-s">
        <h2>${t.nombre}</h2>
        <p class="suave">${t.descripcion}</p>
      </div>
      <div class="meta">
        <span>${icono('archivo')}${t.documentos.length} documentos</span>
        <span>${icono('reloj')}${t.tiempo_estimado}</span>
        <span>${icono('lista')}Costo: ${t.costo}</span>
      </div>
      ${info ? html`
        ${barra(info.progreso.validados, info.progreso.total, `Avance de ${t.nombre}`)}
        <p class="nota">${info.progreso.validados} de ${info.progreso.total} documentos validados · Estado: <strong>${T.estadoExp[info.estado]}</strong></p>
        <a class="boton" href="#/tramite/${encodeURIComponent(t.id)}">Continuar</a>`
      : html`<a class="boton boton-secundario" href="#/tramite/${encodeURIComponent(t.id)}">Ver documentos</a>`}
    </article>`;
  }

  function pintar() {
    const q = sinAcentos(buscar.value.trim());
    const filtrados = tramites.filter((t) => !q || sinAcentos(`${t.nombre} ${t.descripcion}`).includes(q));
    if (!filtrados.length) {
      montar(lista, estadoVacio({ texto: 'No encontramos trámites con esa palabra', boton: 'Limpiar búsqueda', id: 'limpiar' }));
      lista.querySelector('#limpiar').addEventListener('click', () => { buscar.value = ''; pintar(); buscar.focus(); });
      return;
    }
    montar(lista, html`${filtrados.map(tarjeta)}`);
  }
  buscar.addEventListener('input', pintar);
  pintar();
}
