// Panel administrativo (#/admin).
import * as store from '../store.js';
import { html, montar, icono, barra, insignia, estadoVacio, fmtFecha, descargar, sinAcentos, hoyISO, toast, T } from '../ui.js';

const enc = encodeURIComponent;
const ACCIONES = ['inicio de sesión', 'expediente creado', 'validación', 'revisión manual', 'documento eliminado', 'expediente eliminado', 'trámite editado', 'exportación', 'importación'];

function csv(filas) {
  const celda = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // evita fórmulas al abrir en hojas de cálculo
    return `"${s.replace(/"/g, '""')}"`;
  };
  return filas.map((f) => f.map(celda).join(',')).join('\r\n');
}

export function render(cont) {
  const filtro = { tramite: '', estado: '', q: '', accion: '' };

  function pintar() {
    const ind = store.indicadores();
    const tramites = store.getTramites();
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><span class="kicker">Personal administrativo</span><h1>Panel</h1></div>
      <div class="aviso-destello">${T.soloDispositivo}</div>

      <h2 class="sr-only">Indicadores</h2>
      <div class="rejilla rejilla-5">
        ${[
          ['Expedientes', ind.total, 'Total de expedientes guardados en este dispositivo.'],
          ['Completos', ind.completos, 'Expedientes con todos sus documentos obligatorios validados.'],
          ['Documentos en revisión', ind.enRevision, 'Documentos que esperan una decisión de una persona.'],
          ['Validados automáticamente', ind.pctAuto === null ? '—' : `${ind.pctAuto} %`, 'Documentos validados sin decisión manual, entre todos los que ya tienen resultado.'],
          ['Rechazos por calidad', ind.pctCalidad === null ? '—' : `${ind.pctCalidad} %`, 'Intentos rechazados por calidad de imagen, entre todos los intentos con imagen.'],
        ].map(([n, v, c]) => html`<div class="tarjeta indicador"><span class="numero">${v}</span><span class="nombre">${n}</span><span class="como">${c}</span></div>`)}
      </div>

      <div class="pila-s"><h2>Para revisar</h2>
        ${ind.cola.length ? html`<ul class="lista-docs">${ind.cola.map((c) => html`<li><a class="fila-doc" href="#/admin/expediente/${enc(c.exp.id)}">
          <span class="icono-circulo">${icono('reloj')}</span>
          <span class="cuerpo"><span class="nombre">${c.nombre}</span><span class="nota cortar">${c.exp.solicitante} · ${fmtFecha(c.fecha)}</span></span>
          <span class="flecha">${icono('flecha-der')}</span></a></li>`)}</ul>`
        : html`<div class="tarjeta"><p class="suave">No hay documentos esperando revisión.</p></div>`}
      </div>

      <div class="pila-s"><h2>Expedientes</h2>
        <div class="filtros">
          <div class="campo"><label for="f-q">Buscar por solicitante</label><input class="entrada" id="f-q" type="search" value="${filtro.q}" autocomplete="off"></div>
          <div class="campo"><label for="f-tramite">Trámite</label><select id="f-tramite"><option value="">Todos</option>${tramites.map((t) => html`<option value="${t.id}" ${filtro.tramite === t.id ? 'selected' : ''}>${t.nombre}</option>`)}</select></div>
          <div class="campo"><label for="f-estado">Estado</label><select id="f-estado"><option value="">Todos</option>${Object.entries(T.estadoExp).map(([k, v]) => html`<option value="${k}" ${filtro.estado === k ? 'selected' : ''}>${v}</option>`)}</select></div>
        </div>
        <div id="lista-exp"></div>
      </div>

      <div class="pila-s"><div class="fila-entre"><h2>Bitácora</h2>
        <button type="button" class="boton boton-secundario boton-s" id="csv">${icono('descargar')} Exportar CSV</button></div>
        <div class="campo"><label for="f-accion">Tipo de acción</label><select id="f-accion"><option value="">Todas</option>${ACCIONES.map((a) => html`<option value="${a}" ${filtro.accion === a ? 'selected' : ''}>${a}</option>`)}</select></div>
        <div id="lista-bit"></div>
      </div>
    </section>`);
    pintarLista(); pintarBitacora();

    const q = cont.querySelector('#f-q');
    q.addEventListener('input', () => { filtro.q = q.value; pintarLista(); });
    cont.querySelector('#f-tramite').addEventListener('change', (e) => { filtro.tramite = e.target.value; pintarLista(); });
    cont.querySelector('#f-estado').addEventListener('change', (e) => { filtro.estado = e.target.value; pintarLista(); });
    cont.querySelector('#f-accion').addEventListener('change', (e) => { filtro.accion = e.target.value; pintarBitacora(); });
    cont.querySelector('#csv').addEventListener('click', exportarCsv);
  }

  function pintarLista() {
    const q = sinAcentos(filtro.q.trim());
    const filas = store.todosLosExpedientes().map((e) => ({ e, i: store.infoExpediente(e) }))
      .filter(({ e, i }) => (!filtro.tramite || e.tramiteId === filtro.tramite) && (!filtro.estado || i.estado === filtro.estado)
        && (!q || sinAcentos(e.solicitante).includes(q)))
      .sort((a, b) => (b.e.actualizado || '').localeCompare(a.e.actualizado || ''));
    const dest = cont.querySelector('#lista-exp');
    if (!filas.length) {
      montar(dest, html`<div class="tarjeta"><p class="suave">${store.todosLosExpedientes().length ? 'Ningún expediente coincide con los filtros.' : 'Todavía no hay expedientes en este dispositivo.'}</p></div>`);
      return;
    }
    const conteos = (c) => html`<div class="conteos"><span class="insignia insignia-validado">${icono('palomita')} ${c.validado}</span><span class="insignia insignia-revision">${icono('reloj')} ${c.revision}</span><span class="insignia insignia-rechazado">${icono('equis')} ${c.rechazado}</span><span class="insignia insignia-pendiente">${icono('archivo')} ${c.pendiente}</span></div>`;
    montar(dest, html`
      <div class="solo-movil pila">${filas.map(({ e, i }) => html`<article class="tarjeta tarjeta-exp">
        <div class="fila-entre"><h3 class="cortar">${e.solicitante}</h3>${insignia(i.estado, true)}</div>
        <p class="nota">${i.tramite?.nombre || e.tramiteId} · ${fmtFecha(e.actualizado)}</p>
        ${barra(i.progreso.validados, i.progreso.total, 'Avance')}
        <span class="nota">${i.progreso.validados} de ${i.progreso.total} obligatorios validados</span>
        ${conteos(i.conteos)}
        <a class="boton boton-secundario" href="#/admin/expediente/${enc(e.id)}">Revisar</a></article>`)}</div>
      <div class="solo-escritorio tabla-caja"><table class="tabla"><thead><tr><th scope="col">Solicitante</th><th scope="col">Trámite</th><th scope="col">Estado</th><th scope="col">Progreso</th><th scope="col">Documentos</th><th scope="col">Actualizado</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead>
      <tbody>${filas.map(({ e, i }) => html`<tr><td class="cortar">${e.solicitante}</td><td>${i.tramite?.nombre || e.tramiteId}</td><td>${insignia(i.estado, true)}</td>
        <td class="celda-progreso">${barra(i.progreso.validados, i.progreso.total, 'Avance')}<span class="nota">${i.progreso.validados}/${i.progreso.total}</span></td>
        <td>${conteos(i.conteos)}</td><td>${fmtFecha(e.actualizado)}</td><td><a class="boton boton-secundario boton-s" href="#/admin/expediente/${enc(e.id)}">Revisar</a></td></tr>`)}</tbody></table></div>`);
  }

  const bitFiltrada = () => store.bitacora().filter((b) => !filtro.accion || b.accion === filtro.accion);

  function pintarBitacora() {
    const filas = bitFiltrada().slice(0, 50);
    const dest = cont.querySelector('#lista-bit');
    if (!filas.length) { montar(dest, html`<div class="tarjeta"><p class="suave">Sin movimientos para mostrar.</p></div>`); return; }
    montar(dest, html`
      <div class="solo-movil pila-s">${filas.map((b) => html`<article class="tarjeta pila-s">
        <div class="fila-entre"><strong>${b.accion}</strong><span class="nota">${fmtFecha(b.fecha)}</span></div>
        <p class="nota cortar">${b.usuario}${b.solicitante ? ` · ${b.solicitante}` : ''}${b.documento ? ` · ${b.documento}` : ''}</p>
        ${b.resultado ? html`<p class="nota">Resultado: ${b.resultado}</p>` : ''}</article>`)}</div>
      <div class="solo-escritorio tabla-caja"><table class="tabla"><thead><tr><th scope="col">Fecha</th><th scope="col">Usuario</th><th scope="col">Solicitante</th><th scope="col">Documento</th><th scope="col">Acción</th><th scope="col">Resultado</th></tr></thead>
      <tbody>${filas.map((b) => html`<tr><td>${fmtFecha(b.fecha)}</td><td class="cortar">${b.usuario}</td><td class="cortar">${b.solicitante}</td><td>${b.documento}</td><td>${b.accion}</td><td>${b.resultado}</td></tr>`)}</tbody></table></div>`);
  }

  function exportarCsv() {
    const filas = [['Fecha', 'Usuario', 'Rol', 'Solicitante', 'Documento', 'Acción', 'Resultado', 'Detalle'],
      ...bitFiltrada().map((b) => [b.fecha, b.usuario, b.rol, b.solicitante, b.documento, b.accion, b.resultado, b.detalle])];
    descargar(`tramio-bitacora-${hoyISO()}.csv`, '﻿' + csv(filas), 'text/csv');
    store.registrar('exportación', { resultado: 'bitácora CSV' });
    toast('Descargamos la bitácora.', 'exito');
  }

  pintar();
}
