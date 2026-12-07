// Configurador visual de trámites (#/admin/tramites y #/admin/tramites/:id).
import * as store from '../store.js';
import { html, montar, icono, mensajeError, confirmar, toast, descargar, slug, crudo } from '../ui.js';
import { normalizar } from '../validation/rules.js';

const enc = encodeURIComponent;
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const AVISO = 'Para hacer permanentes los cambios, exporta el archivo y reemplaza data/tramites.json.';

const TIPOS_REGLA = {
  campo: { nombre: 'El documento debe traer un dato', explica: 'Busca en el texto leído la CURP, una fecha o un monto. Si no lo encuentra, se aplica el nivel que elijas.' },
  curp_valida: { nombre: 'La CURP debe ser válida', explica: 'Comprueba el formato y el dígito verificador de la CURP encontrada. Si algo no cuadra, siempre pasa a revisión de una persona, porque suele ser un error de lectura.' },
  nombre_coincide: { nombre: 'El nombre debe coincidir', explica: 'Compara el nombre del solicitante con el texto del documento. Si coincide casi todo, pasa; si coincide en parte, va a revisión; si no coincide, se aplica el nivel que elijas.' },
  fecha_reciente: { nombre: 'La fecha debe ser reciente', explica: 'Toma la fecha más reciente del documento y revisa que no tenga más antigüedad que los días que indiques.' },
  texto_contiene: { nombre: 'Debe aparecer un texto', explica: 'Pide que aparezca al menos uno de los textos que escribas, sin importar acentos ni mayúsculas.' },
};
const NIVELES = { rechazo: 'Rechazar el documento', revision: 'Enviar a revisión de una persona' };
const reglaNueva = (tipo) => ({
  campo: { tipo, campo: 'curp', nivel: 'rechazo' }, curp_valida: { tipo }, nombre_coincide: { tipo, nivel: 'rechazo' },
  fecha_reciente: { tipo, dias: 30, nivel: 'rechazo' }, texto_contiene: { tipo, textos: [], nivel: 'rechazo' },
}[tipo]);

const clon = (o) => JSON.parse(JSON.stringify(o));
const get = (o, ruta) => ruta.split('.').reduce((a, k) => a?.[k], o);
function set(o, ruta, v) { const ks = ruta.split('.'); const u = ks.pop(); ks.reduce((a, k) => a[k], o)[u] = v; }

/* =====================  LISTA  ===================== */
export function render(cont) {
  function pintar() {
    const tramites = store.getTramites();
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><span class="kicker">Personal administrativo</span><h1>Configurar trámites</h1>
        <p>Crea o edita los documentos y las reglas sin tocar código.</p></div>
      <div class="aviso-destello">${AVISO}</div>
      <a class="boton" href="#/admin/tramites/nuevo">${icono('mas')} Nuevo trámite</a>
      <div class="pila">${tramites.map((t) => html`<article class="tarjeta pila" data-id="${t.id}">
        <div><h2>${t.nombre}</h2><p class="nota">${t.documentos.length} documento(s) · <span class="mono">${t.id}</span></p></div>
        <div class="botones-fila">
          <a class="boton boton-secundario" href="#/admin/tramites/${enc(t.id)}">${icono('lapiz')} Editar</a>
          <button type="button" class="boton boton-secundario" data-duplicar="${t.id}">${icono('copiar')} Duplicar</button>
          <button type="button" class="boton boton-riesgo" data-eliminar="${t.id}">${icono('papelera')} Eliminar</button>
        </div></article>`)}</div>
      <div class="tarjeta pila">
        <h2>Archivo de trámites</h2>
        <button type="button" class="boton boton-secundario" id="exportar">${icono('descargar')} Exportar tramites.json</button>
        <button type="button" class="boton boton-secundario" id="importar">${icono('subir')} Importar tramites.json</button>
        <input type="file" id="in-importar" class="sr-only" accept="application/json,.json" tabindex="-1" aria-label="Elegir archivo tramites.json">
        <button type="button" class="boton boton-riesgo" id="restaurar">Restaurar trámites de ejemplo</button>
      </div>
    </section>`);

    cont.querySelectorAll('[data-duplicar]').forEach((b) => b.addEventListener('click', () => {
      const cfg = clon(store.getConfig());
      const t = clon(cfg.tramites.find((x) => x.id === b.dataset.duplicar));
      let id = `${t.id}-copia`, n = 2;
      while (cfg.tramites.some((x) => x.id === id)) id = `${t.id}-copia-${n++}`;
      t.id = id; t.nombre = `${t.nombre} (copia)`;
      cfg.tramites.push(t);
      if (store.guardarTramites(cfg)) { store.registrar('trámite editado', { resultado: 'duplicado', detalle: t.nombre }); toast('Trámite duplicado.', 'exito'); pintar(); }
    }));
    cont.querySelectorAll('[data-eliminar]').forEach((b) => b.addEventListener('click', async () => {
      const t = store.getTramite(b.dataset.eliminar);
      const usados = store.todosLosExpedientes().filter((e) => e.tramiteId === t.id).length;
      const ok = await confirmar({ titulo: '¿Eliminar este trámite?', mensaje: `Se quitará “${t.nombre}” del catálogo.${usados ? ` Hay ${usados} expediente(s) de este trámite que dejarán de poder abrirse.` : ''}`, textoOk: 'Eliminar', peligro: true });
      if (!ok) return;
      const cfg = clon(store.getConfig());
      cfg.tramites = cfg.tramites.filter((x) => x.id !== t.id);
      if (store.guardarTramites(cfg)) { store.registrar('trámite editado', { resultado: 'eliminado', detalle: t.nombre }); toast('Trámite eliminado.', 'exito'); pintar(); cont.querySelector('h1').focus(); }
    }));
    cont.querySelector('#exportar').addEventListener('click', () => {
      descargar('tramites.json', JSON.stringify(store.getConfig(), null, 2));
      store.registrar('exportación', { resultado: 'tramites.json' });
      toast('Descargamos tramites.json.', 'exito');
    });
    const entrada = cont.querySelector('#in-importar');
    cont.querySelector('#importar').addEventListener('click', () => entrada.click());
    entrada.addEventListener('change', async () => {
      const f = entrada.files[0]; entrada.value = ''; if (!f) return;
      let datos;
      try { datos = JSON.parse(await f.text()); } catch { toast('No pudimos leer ese archivo. Elige un tramites.json válido.', 'error', 5000); return; }
      const v = store.validarConfig(datos);
      if (!v.ok) { toast(`Archivo no válido: ${v.error}`, 'error', 6000); return; }
      const ok = await confirmar({ titulo: '¿Reemplazar los trámites?', mensaje: `El archivo trae ${datos.tramites.length} trámite(s) y reemplazará los actuales.`, textoOk: 'Reemplazar', peligro: true });
      if (!ok) return;
      const base = { ...clon(store.getConfig()), ...datos };
      if (store.guardarTramites(base)) { store.registrar('importación', { resultado: 'tramites.json' }); toast('Trámites importados.', 'exito'); pintar(); }
    });
    cont.querySelector('#restaurar').addEventListener('click', async () => {
      const ok = await confirmar({ titulo: '¿Restaurar los trámites de ejemplo?', mensaje: 'Se descartarán los cambios que hiciste en el configurador.', textoOk: 'Restaurar', peligro: true });
      if (!ok) return;
      store.restaurarTramites();
      store.registrar('trámite editado', { resultado: 'restaurados' });
      toast('Volvimos a los trámites de ejemplo.', 'exito'); pintar();
    });
  }
  pintar();
}

/* =====================  EDITOR  ===================== */
export function renderEditor(cont, { tramiteId }) {
  const esNuevo = tramiteId === 'nuevo';
  const original = esNuevo ? null : store.getTramite(tramiteId);
  if (!esNuevo && !original) return 'no-encontrado';
  const borrador = esNuevo
    ? { id: '', nombre: '', descripcion: '', costo: '', tiempo_estimado: '', presencial: false, instrucciones_finales: '', campos_solicitante: [], documentos: [docNuevo()] }
    : clon(original);
  let errores = {};
  let claveNueva = {}; // texto en curso de cada campo de palabras clave

  function docNuevo() { return { id: '', nombre: '', obligatorio: true, ayuda: '', consejos: [], formatos: ['JPG', 'PNG', 'PDF'], palabras_clave: [], reglas: [] }; }
  const idCampo = (ruta) => `c-${ruta.replace(/\./g, '-')}`;
  const err = (ruta) => (errores[ruta] ? mensajeError(`e-${idCampo(ruta)}`, errores[ruta]) : '');

  const texto = (ruta, etiqueta, { tipo = 'text', ayuda = '', area = false, lineas = false, numero = false, solo = false } = {}) => {
    let v = get(borrador, ruta);
    if (lineas) v = (v || []).join('\n');
    const attrs = html`id="${idCampo(ruta)}" data-k="${ruta}" ${lineas ? crudo('data-conv="lineas"') : ''} ${numero ? crudo('data-conv="numero"') : ''} ${solo ? crudo('readonly') : ''} ${errores[ruta] ? crudo('aria-invalid="true"') : ''}`;
    return html`<div class="campo ${errores[ruta] ? 'campo-error' : ''}"><label for="${idCampo(ruta)}">${etiqueta}</label>
      ${area ? html`<textarea ${attrs}>${v}</textarea>` : html`<input class="entrada" type="${tipo}" ${attrs} value="${v}">`}
      ${ayuda ? html`<span class="ayuda">${ayuda}</span>` : ''}${err(ruta)}</div>`;
  };
  const casilla = (ruta, etiqueta) => html`<div class="casilla"><input type="checkbox" id="${idCampo(ruta)}" data-k="${ruta}" data-conv="bool" ${get(borrador, ruta) ? crudo('checked') : ''}><label for="${idCampo(ruta)}">${etiqueta}</label></div>`;
  const selector = (ruta, etiqueta, opciones) => html`<div class="campo"><label for="${idCampo(ruta)}">${etiqueta}</label><select id="${idCampo(ruta)}" data-k="${ruta}">${Object.entries(opciones).map(([k, v]) => html`<option value="${k}" ${get(borrador, ruta) === k ? crudo('selected') : ''}>${v}</option>`)}</select></div>`;

  function seccionCampos() {
    return html`<div class="seccion-editor"><h2>Campos extra del solicitante</h2>
      <p class="explica">Datos que se piden además del nombre. Puede quedar vacío.</p>
      ${borrador.campos_solicitante.map((c, i) => html`<div class="bloque-doc">
        <header><h3>Campo ${i + 1}</h3><button type="button" class="boton boton-riesgo boton-s" data-act="campo-del" data-i="${i}">${icono('papelera')} Quitar</button></header>
        ${texto(`campos_solicitante.${i}.etiqueta`, 'Etiqueta (lo que ve la persona)')}
        ${texto(`campos_solicitante.${i}.id`, 'Identificador', { ayuda: 'Minúsculas y guiones. Si lo dejas vacío se genera de la etiqueta.' })}
        ${selector(`campos_solicitante.${i}.tipo`, 'Tipo', { texto: 'Texto', fecha: 'Fecha', opciones: 'Opciones' })}
        ${c.tipo === 'opciones' ? texto(`campos_solicitante.${i}.opciones`, 'Opciones (una por línea)', { area: true, lineas: true }) : ''}
        ${casilla(`campos_solicitante.${i}.obligatorio`, 'Es obligatorio')}
        ${texto(`campos_solicitante.${i}.ayuda`, 'Texto de ayuda (opcional)')}
      </div>`)}
      <button type="button" class="boton boton-secundario" data-act="campo-add">${icono('mas')} Agregar campo</button></div>`;
  }

  function constructorReglas(i, d) {
    return html`<div class="pila"><h4>Reglas de contenido</h4>
      ${d.reglas.length ? '' : html`<p class="explica">Sin reglas: el documento se valida si pasa la calidad de imagen y la clasificación.</p>`}
      ${d.reglas.map((r, j) => {
        const p = `documentos.${i}.reglas.${j}`;
        return html`<div class="bloque-regla">
          <div class="campo"><label for="${idCampo(p + '.tipo')}">Regla ${j + 1}</label>
            <select id="${idCampo(p + '.tipo')}" data-regla-tipo="${i}:${j}">${Object.entries(TIPOS_REGLA).map(([k, v]) => html`<option value="${k}" ${r.tipo === k ? crudo('selected') : ''}>${v.nombre}</option>`)}</select></div>
          <p class="explica">${TIPOS_REGLA[r.tipo]?.explica}</p>
          ${r.tipo === 'campo' ? selector(`${p}.campo`, 'Dato que debe aparecer', { curp: 'CURP', fecha: 'Una fecha', monto: 'Un monto' }) : ''}
          ${r.tipo === 'fecha_reciente' ? texto(`${p}.dias`, 'Antigüedad máxima (días)', { tipo: 'number', numero: true }) : ''}
          ${r.tipo === 'texto_contiene' ? texto(`${p}.textos`, 'Textos buscados (uno por línea)', { area: true, lineas: true }) : ''}
          ${r.tipo !== 'curp_valida' ? selector(`${p}.nivel`, 'Si no se cumple', NIVELES) : ''}
          <button type="button" class="boton boton-riesgo boton-s boton-auto" data-act="regla-del" data-i="${i}" data-j="${j}">${icono('papelera')} Quitar regla</button>
        </div>`;
      })}
      <button type="button" class="boton boton-secundario" data-act="regla-add" data-i="${i}">${icono('mas')} Agregar regla</button></div>`;
  }

  function bloqueDoc(d, i) {
    const n = borrador.documentos.length;
    return html`<div class="bloque-doc" data-bloque-doc="${i}">
      <header><h3>${d.nombre || `Documento ${i + 1}`}</h3>
        <div class="fila">
          <button type="button" class="boton boton-secundario boton-s boton-icono" data-act="doc-up" data-i="${i}" aria-label="Subir documento ${i + 1}" ${i === 0 ? crudo('disabled') : ''}>${icono('flecha-arriba')}</button>
          <button type="button" class="boton boton-secundario boton-s boton-icono" data-act="doc-down" data-i="${i}" aria-label="Bajar documento ${i + 1}" ${i === n - 1 ? crudo('disabled') : ''}>${icono('flecha-abajo')}</button>
          <button type="button" class="boton boton-riesgo boton-s boton-icono" data-act="doc-del" data-i="${i}" aria-label="Quitar documento ${i + 1}">${icono('papelera')}</button>
        </div></header>
      ${texto(`documentos.${i}.nombre`, 'Nombre del documento')}
      ${texto(`documentos.${i}.id`, 'Identificador', { ayuda: 'Minúsculas y guiones. Si lo dejas vacío se genera del nombre.' })}
      ${casilla(`documentos.${i}.obligatorio`, 'Es obligatorio')}
      ${texto(`documentos.${i}.ayuda`, 'Cómo tomarlo (ayuda para la persona)', { area: true })}
      ${texto(`documentos.${i}.consejos`, 'Consejos (uno por línea)', { area: true, lineas: true })}
      <fieldset class="campo"><legend class="etiqueta-campo">Formatos aceptados</legend>
        <div class="fila">${['JPG', 'PNG', 'PDF'].map((f) => html`<div class="casilla"><input type="checkbox" id="fmt-${i}-${f}" data-formato="${i}:${f}" ${d.formatos.includes(f) ? crudo('checked') : ''}><label for="fmt-${i}-${f}">${f}</label></div>`)}</div>${err(`documentos.${i}.formatos`)}</fieldset>
      ${texto(`documentos.${i}.ejemplo`, 'Imagen de ejemplo (ruta, opcional)', { ayuda: 'Por ejemplo: assets/ejemplo-acta.png' })}
      <div class="campo"><label for="clave-${i}">Palabras clave</label>
        <div class="fichas">${d.palabras_clave.map((k, j) => html`<span class="ficha">${k}<button type="button" data-act="clave-del" data-i="${i}" data-j="${j}" aria-label="Quitar palabra ${k}">${icono('equis')}</button></span>`)}</div>
        <div class="fila"><input class="entrada" id="clave-${i}" data-clave="${i}" value="${claveNueva[i] || ''}" autocomplete="off" placeholder="Escribe y presiona Enter"><button type="button" class="boton boton-secundario boton-s boton-auto" data-act="clave-add" data-i="${i}">Agregar</button></div>
        <span class="ayuda">Basta con que aparezca una para reconocer el documento. Se guardan sin acentos ni mayúsculas.</span></div>
      ${constructorReglas(i, d)}
    </div>`;
  }

  function formulario() {
    return html`<div class="pila-l">
      <div class="seccion-editor"><h2>Datos generales</h2>
        ${texto('nombre', 'Nombre del trámite')}
        ${texto('id', 'Identificador', { ayuda: esNuevo ? 'Minúsculas y guiones. Si lo dejas vacío se genera del nombre.' : 'No se puede cambiar en un trámite existente.', solo: !esNuevo })}
        ${texto('descripcion', 'Descripción', { area: true })}
        ${texto('costo', 'Costo', { ayuda: 'Texto libre. No inventes cifras: “Por definir por la escuela”.' })}
        ${texto('tiempo_estimado', 'Tiempo estimado')}
        ${casilla('presencial', 'Al final requiere acudir en persona')}
        ${texto('instrucciones_finales', 'Instrucciones finales (se muestran con el expediente completo)', { area: true })}
      </div>
      ${seccionCampos()}
      <div class="seccion-editor"><h2>Documentos</h2>
        ${err('documentos')}
        ${borrador.documentos.map(bloqueDoc)}
        <button type="button" class="boton boton-secundario" data-act="doc-add">${icono('mas')} Agregar documento</button></div>
      <details class="plegable"><summary>Vista previa del JSON</summary><div class="contenido"><pre class="json" id="json"></pre></div></details>
    </div>`;
  }

  function limpio() {
    const t = clon(borrador);
    t.id = (t.id || '').trim() || slug(t.nombre);
    ['nombre', 'descripcion', 'costo', 'tiempo_estimado', 'instrucciones_finales'].forEach((k) => { t[k] = String(t[k] || '').trim(); });
    t.presencial = !!t.presencial;
    t.campos_solicitante = t.campos_solicitante.map((c) => {
      const o = { id: (c.id || '').trim() || slug(c.etiqueta), etiqueta: c.etiqueta.trim(), tipo: c.tipo, obligatorio: !!c.obligatorio, ayuda: (c.ayuda || '').trim() };
      if (c.tipo === 'opciones') o.opciones = c.opciones || [];
      return o;
    });
    const usados = new Set();
    t.documentos = t.documentos.map((d) => {
      let id = (d.id || '').trim() || slug(d.nombre) || 'documento';
      const base = id; let n = 2; while (usados.has(id) && !(d.id || '').trim()) id = `${base}-${n++}`;
      usados.add(id);
      const o = { id, nombre: d.nombre.trim(), obligatorio: !!d.obligatorio, ayuda: (d.ayuda || '').trim(), consejos: d.consejos || [], formatos: d.formatos, palabras_clave: d.palabras_clave, reglas: d.reglas };
      if ((d.ejemplo || '').trim()) o.ejemplo = d.ejemplo.trim();
      return o;
    });
    return t;
  }

  function validar() {
    const e = {}; const t = limpio();
    if (!t.nombre) e.nombre = 'Escribe el nombre del trámite.';
    if (!ID_RE.test(t.id) || t.id === 'nuevo') e.id = 'Usa minúsculas, números y guiones (por ejemplo: alta-proveedor).';
    else if (esNuevo && store.getTramites().some((x) => x.id === t.id)) e.id = 'Ya existe un trámite con este identificador.';
    if (!t.documentos.length) e.documentos = 'Agrega al menos un documento.';
    const ids = new Map();
    t.campos_solicitante.forEach((c, i) => {
      if (!c.etiqueta) e[`campos_solicitante.${i}.etiqueta`] = 'Escribe la etiqueta del campo.';
      if (!ID_RE.test(c.id)) e[`campos_solicitante.${i}.id`] = 'Usa minúsculas, números y guiones.';
      if (c.tipo === 'opciones' && !(c.opciones || []).length) e[`campos_solicitante.${i}.opciones`] = 'Escribe al menos una opción.';
    });
    t.documentos.forEach((d, i) => {
      if (!d.nombre) e[`documentos.${i}.nombre`] = 'Escribe el nombre del documento.';
      if (!ID_RE.test(d.id)) e[`documentos.${i}.id`] = 'Usa minúsculas, números y guiones.';
      else if (ids.has(d.id)) e[`documentos.${i}.id`] = 'Este identificador ya se usa en otro documento.';
      ids.set(d.id, true);
      if (!d.formatos.length) e[`documentos.${i}.formatos`] = 'Elige al menos un formato.';
      d.reglas.forEach((r, j) => {
        const dias = Number(r.dias);
        if (r.tipo === 'fecha_reciente' && !(Number.isInteger(dias) && dias > 0)) e[`documentos.${i}.reglas.${j}.dias`] = 'Escribe un número de días entero y mayor que 0.';
        if (r.tipo === 'texto_contiene' && !(r.textos || []).length) e[`documentos.${i}.reglas.${j}.textos`] = 'Escribe al menos un texto.';
      });
    });
    return e;
  }

  function jsonVista() {
    const pre = cont.querySelector('#json');
    if (pre) { try { pre.textContent = JSON.stringify(limpio(), null, 2); } catch { pre.textContent = ''; } }
  }

  function pintar(foco) {
    const y = window.scrollY;
    montar(cont, html`<section class="pantalla">
      <div class="cabecera-pantalla"><span class="kicker">${esNuevo ? 'Nuevo trámite' : 'Editar trámite'}</span><h1>${borrador.nombre || 'Trámite sin nombre'}</h1></div>
      <div class="aviso-destello">${AVISO}</div>
      <div id="formulario">${formulario()}</div>
      <div class="barra-guardar"><button type="button" class="boton" id="guardar">Guardar trámite</button><a class="boton boton-secundario" href="#/admin/tramites">Cancelar</a></div>
    </section>`);
    jsonVista();
    window.scrollTo(0, y);
    if (foco) cont.querySelector(foco)?.focus();
  }

  const insertar = (arr, i, v) => arr.splice(i, 0, v);

  const alClic = (ev) => {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const i = Number(b.dataset.i), j = Number(b.dataset.j);
    const d = borrador.documentos[i];
    switch (b.dataset.act) {
      case 'doc-add': borrador.documentos.push(docNuevo()); errores = {}; pintar(`[data-bloque-doc="${borrador.documentos.length - 1}"] input`); break;
      case 'doc-del': borrador.documentos.splice(i, 1); errores = {}; pintar('[data-act="doc-add"]'); break;
      case 'doc-up': if (i > 0) { insertar(borrador.documentos, i - 1, borrador.documentos.splice(i, 1)[0]); errores = {}; pintar(`[data-act="doc-up"][data-i="${i - 1}"]:not([disabled]), [data-act="doc-down"][data-i="${i - 1}"]`); } break;
      case 'doc-down': if (i < borrador.documentos.length - 1) { insertar(borrador.documentos, i + 1, borrador.documentos.splice(i, 1)[0]); errores = {}; pintar(`[data-act="doc-down"][data-i="${i + 1}"]:not([disabled]), [data-act="doc-up"][data-i="${i + 1}"]`); } break;
      case 'campo-add': borrador.campos_solicitante.push({ id: '', etiqueta: '', tipo: 'texto', obligatorio: false, ayuda: '' }); pintar(`#${idCampo(`campos_solicitante.${borrador.campos_solicitante.length - 1}.etiqueta`)}`); break;
      case 'campo-del': borrador.campos_solicitante.splice(i, 1); errores = {}; pintar('[data-act="campo-add"]'); break;
      case 'regla-add': d.reglas.push(reglaNueva('campo')); pintar(`#${idCampo(`documentos.${i}.reglas.${d.reglas.length - 1}.tipo`)}`); break;
      case 'regla-del': d.reglas.splice(j, 1); errores = {}; pintar(`[data-act="regla-add"][data-i="${i}"]`); break;
      case 'clave-add': agregarClave(i); break;
      case 'clave-del': d.palabras_clave.splice(j, 1); pintar(`#clave-${i}`); break;
      default: break;
    }
  };

  function agregarClave(i) {
    const input = cont.querySelector(`#clave-${i}`);
    const v = normalizar(input.value.trim()).toLowerCase();
    if (!v) return;
    const d = borrador.documentos[i];
    if (!d.palabras_clave.includes(v)) d.palabras_clave.push(v);
    claveNueva[i] = '';
    pintar(`#clave-${i}`);
  }

  const alEntrar = (ev) => {
    const t = ev.target;
    if (t.dataset.clave !== undefined) { claveNueva[t.dataset.clave] = t.value; return; }
    if (t.dataset.formato) {
      const [i, f] = t.dataset.formato.split(':'); const fm = borrador.documentos[i].formatos;
      const k = fm.indexOf(f);
      if (t.checked && k < 0) fm.push(f); else if (!t.checked && k >= 0) fm.splice(k, 1);
      jsonVista(); return;
    }
    if (t.dataset.reglaTipo) return; // se maneja en "change"
    const ruta = t.dataset.k; if (!ruta) return;
    let v = t.value;
    const conv = t.dataset.conv;
    if (conv === 'bool') v = t.checked;
    else if (conv === 'lineas') v = t.value.split('\n').map((x) => x.trim()).filter(Boolean);
    else if (conv === 'numero') v = t.value === '' ? '' : Number(t.value);
    set(borrador, ruta, v);
    if (ruta === 'nombre') cont.querySelector('h1').textContent = String(v).trim() || 'Trámite sin nombre';
    if (/^documentos\.\d+\.nombre$/.test(ruta)) {
      const i = ruta.split('.')[1];
      const h = cont.querySelector(`[data-bloque-doc="${i}"] header h3`); if (h) h.textContent = String(v).trim() || `Documento ${Number(i) + 1}`;
    }
    if (ruta.endsWith('.tipo') && ruta.startsWith('campos_solicitante')) { pintar(`#${idCampo(ruta)}`); return; }
    jsonVista();
  };

  const alCambiar = (ev) => {
    const t = ev.target;
    if (t.dataset.reglaTipo) {
      const [i, j] = t.dataset.reglaTipo.split(':').map(Number);
      borrador.documentos[i].reglas[j] = reglaNueva(t.value);
      pintar(`#${idCampo(`documentos.${i}.reglas.${j}.tipo`)}`);
    }
  };

  const alTecla = (ev) => {
    if (ev.key === 'Enter' && ev.target.dataset.clave !== undefined) { ev.preventDefault(); agregarClave(Number(ev.target.dataset.clave)); }
  };

  function guardar() {
    errores = validar();
    if (Object.keys(errores).length) {
      pintar();
      const primera = Object.keys(errores)[0];
      toast('Revisa los campos marcados.', 'error', 4000);
      cont.querySelector(`#${idCampo(primera)}`)?.focus();
      return;
    }
    const t = limpio();
    const cfg = clon(store.getConfig());
    if (esNuevo) cfg.tramites.push(t);
    else cfg.tramites = cfg.tramites.map((x) => (x.id === original.id ? { ...t, id: original.id } : x));
    if (!store.guardarTramites(cfg)) return;
    store.registrar('trámite editado', { resultado: esNuevo ? 'creado' : 'editado', detalle: t.nombre });
    toast('Trámite guardado.', 'exito');
    location.hash = '#/admin/tramites';
  }

  pintar();
  cont.addEventListener('click', alClic);
  cont.addEventListener('input', alEntrar);
  cont.addEventListener('change', alCambiar);
  cont.addEventListener('keydown', alTecla);
  const alGuardar = (ev) => { if (ev.target.closest('#guardar')) guardar(); };
  cont.addEventListener('click', alGuardar);
  return () => {
    cont.removeEventListener('click', alClic);
    cont.removeEventListener('click', alGuardar);
    cont.removeEventListener('input', alEntrar);
    cont.removeEventListener('change', alCambiar);
    cont.removeEventListener('keydown', alTecla);
  };
}
