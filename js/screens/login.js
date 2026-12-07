// Entrada y registro local (#/entrar).
import * as store from '../store.js';
import { html, montar, icono, mensajeError, mostrarErrorCampo, toast, T } from '../ui.js';

export function render(cont) {
  const cfg = store.getConfig();
  const recordado = store.ultimoNombre();
  montar(cont, html`<section class="pantalla entrada-pantalla">
    <div class="entrada-marca">
      <img src="assets/logo-wordmark.svg" alt="Tramio">
      <p class="tagline">${T.tagline}</p>
      <h1>Entra para comenzar tu trámite.</h1>
    </div>
    <form id="form-entrada" class="tarjeta pila" novalidate>
      <div class="campo">
        <label for="nombre">Nombre completo</label>
        <input class="entrada" id="nombre" name="nombre" type="text" autocomplete="name" value="${recordado}" required aria-required="true">
        ${mensajeError('err-nombre', '')}
      </div>
      <fieldset class="opciones-grandes">
        <legend>Entro como</legend>
        <label class="opcion-grande"><input type="radio" name="rol" value="persona" checked><span>${icono('usuario', 'icono-l')}Persona</span></label>
        <label class="opcion-grande"><input type="radio" name="rol" value="admin"><span>${icono('tablero', 'icono-l')}Personal administrativo</span></label>
      </fieldset>
      <div class="campo" id="caja-pin" hidden>
        <label for="pin">PIN de acceso</label>
        <input class="entrada" id="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12">
        <span class="ayuda">PIN de demostración: <span class="mono">1234</span></span>
        ${mensajeError('err-pin', '')}
      </div>
      <div class="caja-privacidad">
        <p><strong>Tu privacidad.</strong> Tramio lee tus documentos en tu propio dispositivo. Las imágenes no se envían a ningún servidor y solo guardamos datos y miniaturas aquí mismo.</p>
        <p><a href="#/aviso-privacidad">Leer el aviso de privacidad completo</a></p>
        <div class="casilla">
          <input type="checkbox" id="acepto" name="acepto">
          <label for="acepto">He leído y acepto el aviso de privacidad</label>
        </div>
        ${mensajeError('err-acepto', '')}
      </div>
      <button class="boton" type="submit">Entrar</button>
      <p class="nota centrado">${T.demoPin}</p>
    </form>
  </section>`);

  const form = cont.querySelector('#form-entrada');
  const cajaPin = cont.querySelector('#caja-pin');
  form.addEventListener('change', (e) => {
    if (e.target.name === 'rol') cajaPin.hidden = e.target.value !== 'admin';
  });
  ['nombre', 'pin', 'acepto'].forEach((id) => {
    form.querySelector(`#${id}`).addEventListener('input', () => mostrarErrorCampo(cont, id, ''));
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const nombre = form.nombre.value.trim();
    const rol = form.rol.value;
    const errores = [];
    if (nombre.length < 3) errores.push(['nombre', 'Escribe tu nombre completo (mínimo 3 letras).']);
    if (rol === 'admin' && form.pin.value !== String(cfg.pin_admin)) errores.push(['pin', 'El PIN no es correcto. Revísalo e inténtalo de nuevo.']);
    if (!form.acepto.checked) errores.push(['acepto', 'Para continuar, acepta el aviso de privacidad.']);
    ['nombre', 'pin', 'acepto'].forEach((id) => mostrarErrorCampo(cont, id, errores.find((x) => x[0] === id)?.[1] || ''));
    if (errores.length) { form.querySelector(`#${errores[0][0]}`).focus(); return; }
    store.iniciarSesion({ nombre, rol });
    if (!store.avisoDemoVisto()) { store.marcarAvisoDemoVisto(); toast(T.demo, 'aviso', 4000); }
    location.hash = '#/';
  });
}
