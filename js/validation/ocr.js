// Envoltorio de Tesseract.js v5: se descarga solo al primer uso y el trabajador se reutiliza.
const URL_TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0';
const TIEMPO_MAX_MS = 60000;

let trabajador = null;
let cargando = null;
let reportar = null;

const error = (codigo, mensaje) => Object.assign(new Error(mensaje || codigo), { codigo });

function cargarScript() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((resolver, rechazar) => {
    const s = document.createElement('script');
    s.src = URL_TESSERACT;
    s.onload = () => (window.Tesseract ? resolver() : rechazar(error('no-cargo')));
    s.onerror = () => rechazar(error('no-cargo', 'No se pudo descargar Tesseract.js'));
    document.head.appendChild(s);
  });
}

function obtenerTrabajador() {
  if (trabajador) return Promise.resolve(trabajador);
  if (!cargando) {
    cargando = (async () => {
      await cargarScript();
      try {
        const w = await window.Tesseract.createWorker('spa', 1, {
          langPath: LANG_PATH,
          logger: (m) => reportar && reportar(m),
        });
        trabajador = w;
        return w;
      } catch (e) { throw error('no-cargo', String(e?.message || e)); }
    })().catch((e) => { cargando = null; throw e; });
  }
  return cargando;
}

async function reiniciar() {
  const w = trabajador;
  trabajador = null; cargando = null;
  try { await w?.terminate(); } catch { /* nada */ }
}

/**
 * Lee el texto de un canvas. alProgreso recibe un número de 0 a 1.
 * Lanza un error con `codigo`: 'no-cargo' (sin lector) o 'fallo' (falló o tardó demasiado).
 */
export async function leerTexto(canvas, alProgreso = () => {}) {
  const yaListo = !!trabajador;
  reportar = (m) => {
    if (typeof m.progress !== 'number') return;
    if (m.status === 'recognizing text') alProgreso(yaListo ? m.progress : 0.3 + 0.7 * m.progress);
    else if (!yaListo && /load|initiali/.test(m.status)) alProgreso(0.3 * m.progress);
  };
  let temporizador;
  const limite = new Promise((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(error(trabajador ? 'fallo' : 'no-cargo', 'tiempo agotado')), TIEMPO_MAX_MS);
  });
  const lectura = (async () => {
    const w = await obtenerTrabajador();
    try {
      const r = await w.recognize(canvas);
      return { texto: r.data.text || '', confianza: Number(r.data.confidence) || 0 };
    } catch (e) { throw error('fallo', String(e?.message || e)); }
  })();
  lectura.catch(() => {}); // evita "unhandled rejection" si gana el límite de tiempo
  try {
    return await Promise.race([lectura, limite]);
  } catch (e) {
    if (e.message === 'tiempo agotado') await reiniciar();
    throw e;
  } finally {
    clearTimeout(temporizador);
    reportar = null;
  }
}
