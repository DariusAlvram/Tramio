// Arranque de la app.
import { cargarEstado, cargarConfig } from './store.js';
import { iniciarRouter } from './router.js';
import { toast, T, montar, html, icono } from './ui.js';

async function arrancar() {
  const contenedor = document.getElementById('contenido');

  // "Saltar al contenido" no debe tocar el hash del router.
  document.getElementById('saltar').addEventListener('click', (e) => {
    e.preventDefault();
    const h1 = contenedor.querySelector('h1');
    (h1 || contenedor).setAttribute('tabindex', '-1');
    (h1 || contenedor).focus();
  });

  const { recuperado } = cargarEstado();

  try {
    await cargarConfig();
  } catch (e) {
    montar(contenedor, html`<section class="pantalla"><div class="tarjeta tarjeta-error pila">
      <h1 tabindex="-1">No pudimos abrir Tramio</h1>
      <p>${e.message}</p>
      <p class="nota">Causa probable: la app se abrió con <span class="mono">file://</span>. Usa la extensión Live Server de VS Code (botón “Go Live”).</p>
    </div></section>`);
    contenedor.querySelector('h1').focus();
    return;
  }

  window.addEventListener('offline', () => toast(T.sinConexion, 'aviso', 5000));
  window.addEventListener('online', () => toast(T.conexionVuelve, 'exito'));
  iniciarRouter();
  if (!navigator.onLine) toast(T.sinConexion, 'aviso', 5000);
  if (recuperado) toast('Tus datos guardados estaban dañados. Hicimos un respaldo y empezamos de nuevo.', 'aviso', 6000);
}

arrancar();
