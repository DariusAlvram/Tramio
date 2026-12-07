// Antes de empezar / checklist del expediente (#/tramite/:tramiteId).
import * as store from '../store.js';
import { html, montar, icono, barra, insignia, estadoVacio, mensajeError, mostrarErrorCampo, toast, T, crudo } from '../ui.js';

const enc = encodeURIComponent;

function campoExtra(c, valor = '') {
  const id = `extra-${c.id}`;
  const base = html`<label for="${id}">${c.etiqueta}${c.obligatorio ? '' : html` <span class="nota">(opcional)</span>`}</label>`;
  let control;
  if (c.tipo === 'opciones') {
    control = html`<select id="${id}" name="${c.id}"><option value="">Elige una opción</option>${(c.opciones || []).map((o) => html`<option value="${o}" ${o === valor ? crudo('selected') : ''}>${o}</option>`)}</select>`;
  } else {
    control = html`<input class="entrada" id="${id}" name="${c.id}" type="${c.tipo === 'fecha' ? 'date' : 'text'}" value="${valor}">`;
  }
  return html`<div class="campo">${base}${control}${c.ayuda ? html`<span class="ayuda">${c.ayuda}</span>` : ''}${mensajeError('err-' + id, '')}</div>`;
}

export function render(cont, { tramiteId }) {
  const tramite = store.getTramite(tramiteId);
  if (!tramite) return 'no-encontrado';
  let editando = false;

  const formulario = (exp) => html`<form id="form-solicitante" class="tarjeta pila" novalidate>
    <h2>${exp ? 'Datos del solicitante' : 'Datos de quien hace el trámite'}</h2>
    <div class="campo">
      <label for="solicitante">Nombre completo de quien hace el trámite</label>
      <input class="entrada" id="solicitante" name="solicitante" type="text" value="${exp ? exp.solicitante : store.usuario().nombre}" autocomplete="off" aria-required="true">
      <span class="ayuda">Escríbelo igual que en tus documentos; lo usamos para comprobar que coincidan.</span>
      ${mensajeError('err-solicitante', '')}
    </div>
    ${(tramite.campos_solicitante || []).map((c) => campoExtra(c, exp?.datosExtra?.[c.id] || ''))}
    <div class="botones-fila">
      <button class="boton" type="submit">${exp ? 'Guardar cambios' : 'Comenzar trámite'}</button>
      ${exp ? html`<button class="boton boton-secundario" type="button" id="cancelar-edicion">Cancelar</button>` : ''}
    </div>
  </form>`;

  function leerForm(form) {
    const solicitante = form.solicitante.value.trim();
    const datosExtra = {}; const errores = [];
    if (solicitante.length < 3) errores.push(['solicitante', 'Escribe el nombre completo (mínimo 3 letras).']);
    (tramite.campos_solicitante || []).forEach((c) => {
      const v = (form.elements[c.id]?.value || '').trim();
      datosExtra[c.id] = v;
      if (c.obligatorio && !v) errores.push([`extra-${c.id}`, `Completa “${c.etiqueta}”.`]);
    });
    return { solicitante, datosExtra, errores };
  }

  function enlazarForm(exp) {
    const form = cont.querySelector('#form-solicitante');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const { solicitante, datosExtra, errores } = leerForm(form);
      const ids = ['solicitante', ...(tramite.campos_solicitante || []).map((c) => `extra-${c.id}`)];
      ids.forEach((id) => mostrarErrorCampo(cont, id, errores.find((x) => x[0] === id)?.[1] || ''));
      if (errores.length) { form.querySelector(`#${errores[0][0]}`).focus(); return; }
      if (exp) {
        const cambio = solicitante !== exp.solicitante;
        store.actualizarSolicitante(exp.id, solicitante, datosExtra);
        editando = false;
        toast(cambio ? 'Datos guardados. Los documentos ya validados no se vuelven a revisar. Vuelve a subir los que dependan del nombre.' : 'Datos guardados.', cambio ? 'aviso' : 'exito', 4000);
      } else {
        store.crearExpediente({ tramiteId, solicitante, datosExtra });
        toast('Listo, empezamos tu trámite.', 'exito');
      }
      pintar();
    });
    cont.querySelector('#cancelar-edicion')?.addEventListener('click', () => { editando = false; pintar(); });
  }

  function pintar() {
    const exp = store.expedienteDe(tramiteId);
    if (!exp) return pintarAntes();
    const info = store.infoExpediente(exp);
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><span class="kicker">${tramite.nombre}</span><h1>Tu expediente</h1></div>
      <div class="tarjeta pila">
        <div class="fila-entre"><strong>Estado</strong>${insignia(info.estado, true)}</div>
        ${barra(info.progreso.validados, info.progreso.total, 'Avance del expediente')}
        <p>${info.progreso.validados} de ${info.progreso.total} documentos obligatorios validados</p>
        <p class="nota">Solicitante: <strong class="cortar">${exp.solicitante}</strong></p>
      </div>
      ${info.estado === 'completo' ? html`<div class="tarjeta tarjeta-exito pila" role="status">
        <h2>Expediente completo</h2><p>${tramite.instrucciones_finales}</p></div>` : ''}
      <div class="pila-s">
        <h2>Documentos</h2>
        <div class="lista-docs">${tramite.documentos.map((d) => {
          const est = exp.docs[d.id]?.estado || 'pendiente';
          return html`<a class="fila-doc" href="#/tramite/${enc(tramiteId)}/documento/${enc(d.id)}">
            <span class="icono-circulo">${icono('archivo')}</span>
            <span class="cuerpo"><span class="nombre">${d.nombre}</span>
              <span class="fila">${d.obligatorio === false ? html`<span class="etiqueta etiqueta-opcional">Opcional</span>` : ''}${insignia(est)}</span></span>
            <span class="flecha">${icono('flecha-der')}</span></a>`;
        })}</div>
      </div>
      ${editando ? formulario(exp) : html`<button type="button" class="boton boton-secundario" id="editar">Editar datos del solicitante</button>`}
    </section>`);
    if (editando) enlazarForm(exp);
    else cont.querySelector('#editar').addEventListener('click', () => { editando = true; pintar(); cont.querySelector('#solicitante').focus(); });
  }

  function pintarAntes() {
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><span class="kicker">Antes de empezar</span><h1>${tramite.nombre}</h1><p>${tramite.descripcion}</p></div>
      <div class="tarjeta pila-s">
        <div class="fila"><span class="fila">${icono('lista')} Costo: <strong>${tramite.costo}</strong></span></div>
        <div class="fila"><span class="fila">${icono('reloj')} Tiempo estimado: <strong>${tramite.tiempo_estimado}</strong></span></div>
        ${tramite.presencial ? html`<div class="fila"><span class="fila">${icono('usuario')} Al final deberás acudir en persona.</span></div>` : ''}
      </div>
      <div class="pila-s">
        <h2>Documentos que vas a necesitar</h2>
        <ul class="lista-docs">${tramite.documentos.map((d) => html`<li class="fila-doc"><span class="icono-circulo">${icono('archivo')}</span>
          <span class="cuerpo"><span class="nombre">${d.nombre}</span></span>
          <span class="etiqueta ${d.obligatorio === false ? 'etiqueta-opcional' : ''}">${d.obligatorio === false ? 'Opcional' : 'Obligatorio'}</span></li>`)}</ul>
      </div>
      ${formulario(null)}
    </section>`);
    enlazarForm(null);
  }

  pintar();
}
