// Router con location.hash, guardas por rol y chrome de la app (barra superior y navegación).
import * as store from './store.js';
import { html, montar, icono, T, esc } from './ui.js';

const enc = encodeURIComponent;

// roles: 'todos' | 'sin' (solo sin sesión) | 'persona' | 'admin' | 'sesion' (cualquiera con sesión)
const RUTAS = [
  { patron: '/entrar', modulo: 'login', titulo: 'Entrar', roles: 'sin' },
  { patron: '/catalogo', modulo: 'catalogo', titulo: 'Trámites', roles: 'persona' },
  { patron: '/tramite/:tramiteId', modulo: 'tramite', titulo: 'Trámite', roles: 'persona', volver: () => '#/catalogo', nav: '#/catalogo' },
  { patron: '/tramite/:tramiteId/documento/:docId', modulo: 'documento', titulo: 'Documento', roles: 'persona', volver: (p) => `#/tramite/${enc(p.tramiteId)}`, nav: '#/catalogo' },
  { patron: '/mis', modulo: 'mis', titulo: 'Mis expedientes', roles: 'persona' },
  { patron: '/ajustes', modulo: 'ajustes', titulo: 'Ajustes', roles: 'sesion' },
  { patron: '/aviso-privacidad', modulo: 'ajustes', fn: 'renderAviso', titulo: 'Aviso de privacidad', roles: 'todos', volver: () => (store.usuario() ? '#/ajustes' : '#/entrar') },
  { patron: '/admin', modulo: 'admin', titulo: 'Panel', roles: 'admin', ancho: true },
  { patron: '/admin/expediente/:expId', modulo: 'adminDetalle', titulo: 'Revisión de expediente', roles: 'admin', ancho: true, volver: () => '#/admin', nav: '#/admin' },
  { patron: '/admin/tramites', modulo: 'configurador', titulo: 'Configurar trámites', roles: 'admin', ancho: true },
  { patron: '/admin/tramites/:tramiteId', modulo: 'configurador', fn: 'renderEditor', titulo: 'Editar trámite', roles: 'admin', ancho: true, volver: () => '#/admin/tramites', nav: '#/admin/tramites' },
].map((r) => ({ ...r, re: new RegExp('^' + r.patron.replace(/:[a-zA-Z]+/g, '([^/]+)') + '$'), claves: [...r.patron.matchAll(/:([a-zA-Z]+)/g)].map((m) => m[1]) }));

const NAV_PERSONA = [
  { href: '#/catalogo', icono: 'lista', texto: 'Trámites' },
  { href: '#/mis', icono: 'carpeta', texto: 'Mis expedientes' },
  { href: '#/ajustes', icono: 'engranaje', texto: 'Ajustes' },
];
const NAV_ADMIN = [
  { href: '#/admin', icono: 'tablero', texto: 'Panel' },
  { href: '#/admin/tramites', icono: 'lista', texto: 'Trámites' },
  { href: '#/ajustes', icono: 'engranaje', texto: 'Ajustes' },
];

let limpieza = null;
let ficha = 0;

function leerHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  return h.split('?')[0].replace(/\/+$/, '') || '/';
}

function resolver(ruta) {
  for (const r of RUTAS) {
    const m = r.re.exec(ruta);
    if (m) {
      const params = {};
      r.claves.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { r, params };
    }
  }
  return null;
}

function destinoInicial() {
  const u = store.usuario();
  if (!u) return '#/entrar';
  return u.rol === 'admin' ? '#/admin' : '#/catalogo';
}

function pintarChrome(def, params) {
  const u = store.usuario();
  const barra = document.getElementById('barra');
  const nav = document.getElementById('nav');
  const volver = def?.volver ? def.volver(params) : null;
  const titulo = def ? (typeof def.titulo === 'function' ? def.titulo(params) : def.titulo) : 'No encontrada';
  montar(barra, html`
    ${volver ? html`<a class="volver" href="${volver}" aria-label="Volver">${icono('flecha-izq', 'icono-l')}</a>` : ''}
    <a class="marca" href="#/" aria-label="Tramio, ir al inicio"><img src="assets/logo-mark.svg" alt=""><span class="marca-texto" aria-hidden="true">tram<b>io</b></span></a>
    <span class="titulo-barra">${titulo}</span>`);
  barra.classList.toggle('sin-volver', !volver);

  const items = !u ? [] : u.rol === 'admin' ? NAV_ADMIN : NAV_PERSONA;
  const conNav = items.length > 0;
  nav.hidden = !conNav;
  document.body.classList.toggle('sin-nav', !conNav);
  document.getElementById('toasts').classList.toggle('sin-nav', !conNav);
  document.body.classList.toggle('ancho', !!def?.ancho);
  if (conNav) {
    const actual = def?.nav || '#' + def?.patron;
    montar(nav, html`${items.map((i) => html`<a href="${i.href}" ${i.href === actual ? 'aria-current="page"' : ''}>${icono(i.icono)}<span>${i.texto}</span></a>`)}`);
  }
}

function pantalla404(cont, motivo = '') {
  montar(cont, html`<section class="pantalla">
    <div class="tarjeta"><div class="vacio">
      <svg viewBox="0 0 200 120" aria-hidden="true"><path d="M20 90 C60 90 60 40 100 40 S140 90 180 60" fill="none" stroke="#4338CA" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round"/><circle cx="20" cy="90" r="10" fill="#0F766E"/><circle cx="100" cy="40" r="14" fill="#FBBF24"/><circle cx="180" cy="60" r="10" fill="#4338CA"/></svg>
      <h1 tabindex="-1">No encontramos esta página</h1>
      <p>${motivo || 'La dirección no existe o ya no está disponible.'}</p>
      <a class="boton" href="#/">Volver al inicio</a>
    </div></div></section>`);
}

function pantallaError(cont, error) {
  console.error(error);
  montar(cont, html`<section class="pantalla"><div class="tarjeta tarjeta-error pila">
    <h1 tabindex="-1">${T.errorPantalla}</h1><p>${T.errorPantallaAyuda}</p>
    <a class="boton boton-secundario" href="#/">${T.volverInicio}</a></div></section>`);
}

export async function navegar() {
  const mia = ++ficha;
  const cont = document.getElementById('contenido');
  if (limpieza) { try { limpieza(); } catch { /* nada */ } limpieza = null; }
  const ruta = leerHash();

  if (ruta === '/') { location.replace(destinoInicial()); return; }
  const hallada = resolver(ruta);
  const u = store.usuario();

  if (hallada) {
    const { roles } = hallada.r;
    if (roles === 'sin' && u) { location.replace(destinoInicial()); return; }
    if (roles !== 'sin' && roles !== 'todos' && !u) { location.replace('#/entrar'); return; }
    if (roles === 'admin' && u.rol !== 'admin') { location.replace('#/catalogo'); return; }
    if (roles === 'persona' && u.rol === 'admin') { location.replace('#/admin'); return; }
  } else if (ruta.startsWith('/admin') && u && u.rol !== 'admin') { location.replace('#/catalogo'); return; }

  if (!hallada) {
    pintarChrome(null, {}); document.title = `No encontrada · ${T.app}`;
    pantalla404(cont); window.scrollTo(0, 0); cont.querySelector('h1')?.focus(); return;
  }

  const { r, params } = hallada;
  pintarChrome(r, params);
  cont.classList.remove('anim'); void cont.offsetWidth; cont.classList.add('anim');
  document.title = `${typeof r.titulo === 'function' ? r.titulo(params) : r.titulo} · ${T.app}`;
  montar(cont, html`<section class="pantalla" aria-busy="true"><p class="suave" role="status">Cargando…</p></section>`);

  try {
    const mod = await import(`./screens/${r.modulo}.js`);
    if (mia !== ficha) return;
    const res = await mod[r.fn || 'render'](cont, params);
    if (mia !== ficha) { if (typeof res === 'function') res(); return; }
    if (res === 'no-encontrado') { pantalla404(cont); }
    else if (typeof res === 'function') limpieza = res;
  } catch (e) {
    if (mia !== ficha) return;
    pantallaError(cont, e);
  }
  if (mia !== ficha) return;
  window.scrollTo(0, 0);
  const h1 = cont.querySelector('h1');
  if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
}

export function iniciarRouter() {
  window.addEventListener('hashchange', navegar);
  navegar();
}
export { pantalla404, esc };
