// Ajustes (#/ajustes) y aviso de privacidad (#/aviso-privacidad).
import * as store from '../store.js';
import { html, montar, icono, toast, dialogo, confirmar, descargar, hoyISO, T } from '../ui.js';

export function renderAviso(cont) {
  montar(cont, html`<section class="pantalla">
    <div class="cabecera-pantalla"><span class="kicker">Tu privacidad</span><h1>Aviso de privacidad</h1></div>
    <div class="tarjeta pila">
      <p>Tramio procesa tus documentos en tu propio dispositivo. Las imágenes no se envían a ningún servidor.</p>
      <p>En este dispositivo se guardan tus datos de registro, los datos leídos de tus documentos (por ejemplo CURP, fechas y montos), una miniatura de cada imagen y una bitácora de acciones. Nunca guardamos el archivo original.</p>
      <p>Puedes exportar o borrar todo en <a href="#/ajustes">Ajustes</a>.</p>
      <p>Para leer los documentos, la app descarga el motor de lectura (OCR) y sus archivos de idioma desde internet. Tus imágenes no se envían durante esa descarga ni después.</p>
      <p><strong>Esta es una versión de demostración:</strong> no uses datos personales reales. El PIN y el inicio de sesión solo separan pantallas; no ofrecen seguridad real.</p>
    </div>
    <div class="aviso-destello">Este texto debe revisarlo asesoría legal antes de un uso real.</div>
    <a class="boton boton-secundario" href="${store.usuario() ? '#/ajustes' : '#/entrar'}">Volver</a>
  </section>`);
}

export function render(cont) {
  const u = store.usuario();
  montar(cont, html`<section class="pantalla">
    <div class="cabecera-pantalla"><h1>Ajustes</h1></div>
    <div class="tarjeta pila">
      <h2>Tu sesión</h2>
      <dl class="datos">
        <div class="dato"><dt>Nombre</dt><dd class="cortar">${u.nombre}</dd></div>
        <div class="dato"><dt>Rol</dt><dd>${u.rol === 'admin' ? 'Personal administrativo' : 'Persona'}</dd></div>
      </dl>
      <a class="boton boton-secundario" href="#/aviso-privacidad">${icono('candado')} Aviso de privacidad</a>
    </div>
    <div class="tarjeta pila">
      <h2>Tus datos</h2>
      <p class="suave">Todo se guarda solo en este dispositivo. Los respaldos no incluyen imágenes.</p>
      <button type="button" class="boton boton-secundario" id="exportar">${icono('descargar')} Exportar mis datos</button>
      <button type="button" class="boton boton-secundario" id="importar">${icono('subir')} Importar datos</button>
      <input type="file" id="in-importar" class="sr-only" accept="application/json,.json" tabindex="-1" aria-label="Elegir archivo de respaldo">
      <button type="button" class="boton boton-riesgo" id="borrar">${icono('papelera')} Borrar todos los datos de este dispositivo</button>
    </div>
    <button type="button" class="boton boton-secundario" id="salir">Cerrar sesión</button>
    <p class="pie-app">Tramio v${T.version} · ${T.tagline}</p>
  </section>`);

  cont.querySelector('#exportar').addEventListener('click', () => {
    descargar(`tramio-datos-${hoyISO()}.json`, JSON.stringify(store.datosParaExportar(), null, 2));
    store.registrar('exportación', { resultado: 'datos' });
    toast('Descargamos tus datos.', 'exito');
  });

  const entrada = cont.querySelector('#in-importar');
  cont.querySelector('#importar').addEventListener('click', () => entrada.click());
  entrada.addEventListener('change', async () => {
    const f = entrada.files[0]; entrada.value = '';
    if (!f) return;
    let datos;
    try { datos = JSON.parse(await f.text()); }
    catch { toast('No pudimos leer ese archivo. Elige un respaldo de Tramio en formato JSON.', 'error', 5000); return; }
    const v = store.validarImportacion(datos);
    if (!v.ok) { toast(`Archivo no válido: ${v.error}`, 'error', 6000); return; }
    const modo = await dialogo({
      titulo: 'Importar datos',
      mensaje: `El archivo trae ${datos.expedientes.length} expediente(s). ¿Quieres reemplazar lo que hay en este dispositivo o combinarlo?`,
      acciones: [
        { id: null, texto: 'Cancelar', clase: 'boton-secundario' },
        { id: 'combinar', texto: 'Combinar', clase: 'boton-secundario' },
        { id: 'reemplazar', texto: 'Reemplazar', clase: 'boton-riesgo' },
      ],
    });
    if (!modo) return;
    store.importar(datos, modo);
    toast(modo === 'reemplazar' ? 'Datos reemplazados.' : 'Datos combinados.', 'exito');
  });

  cont.querySelector('#borrar').addEventListener('click', async () => {
    const ok = await confirmar({
      titulo: '¿Borrar todos los datos?',
      mensaje: 'Se borrarán tus expedientes, la bitácora y tu sesión de este dispositivo. Los trámites editados en el configurador se conservan. No se puede deshacer.',
      textoOk: 'Borrar todo', peligro: true,
    });
    if (!ok) return;
    store.borrarTodo();
    toast('Borramos los datos de este dispositivo.', 'exito');
    location.hash = '#/entrar';
  });

  cont.querySelector('#salir').addEventListener('click', () => {
    store.cerrarSesion();
    location.hash = '#/entrar';
  });
}
