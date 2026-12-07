// Orquesta calidad de imagen, OCR y reglas (sección 7.1).
import { MENSAJES, evaluarCalidad, evaluarDocumento } from './rules.js';
import { cargarImagen, crearMiniatura, analizarCalidad, canvasEscalado, liberarCanvas } from './imageQuality.js';
import { leerTexto } from './ocr.js';

function tipoDeArchivo(archivo) {
  const t = (archivo.type || '').toLowerCase();
  const ext = (archivo.name.split('.').pop() || '').toLowerCase();
  if (['image/jpeg', 'image/png', 'image/webp'].includes(t)) return 'imagen';
  if (t === 'application/pdf') return 'pdf';
  if (!t && ['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return 'imagen';
  if (!t && ext === 'pdf') return 'pdf';
  return null;
}

/**
 * @returns {Promise<{estado, motivos:string[], campos, confianza, miniatura, archivo, calidad, conImagen, metricas}>}
 * alProgreso({ etapa: 'calidad' | 'ocr' | 'reglas', valor?: 0..1 })
 */
export async function procesarDocumento({ archivo, doc, solicitante, config, alProgreso = () => {} }) {
  const meta = { nombre: archivo.name, tipo: archivo.type, tamano: archivo.size };
  const salida = (estado, motivos, extra = {}) => ({
    estado, motivos, campos: { curp: null, fecha: null, monto: null }, confianza: null,
    miniatura: null, archivo: meta, calidad: false, conImagen: false, metricas: null, ...extra,
  });

  // 1. Verificaciones previas
  const tipo = tipoDeArchivo(archivo);
  if (!tipo) return salida('rechazado', [MENSAJES.formato]);
  const maxMb = config.max_mb ?? 10;
  if (archivo.size > maxMb * 1024 * 1024) return salida('rechazado', [MENSAJES.pesado(maxMb)]);

  // 2. PDF: revisión manual en esta versión
  if (tipo === 'pdf') return salida('revision', [MENSAJES.pdf]);

  // 3. Cargar imagen y miniatura
  alProgreso({ etapa: 'calidad' });
  let cargada;
  try { cargada = await cargarImagen(archivo); }
  catch { return salida('rechazado', [MENSAJES.noAbre]); }
  const { img, url } = cargada;

  try {
    const miniatura = crearMiniatura(img);

    // 4. Calidad de imagen (antes del OCR)
    const medidas = analizarCalidad(img);
    const problemas = evaluarCalidad(medidas, config.calidad_imagen);
    if (problemas.length) {
      return salida('rechazado', problemas.map((p) => p.texto), { miniatura, calidad: true, conImagen: true, metricas: { ...medidas } });
    }

    // 5. OCR
    alProgreso({ etapa: 'ocr', valor: 0 });
    const lienzo = canvasEscalado(img, 1600);
    let lectura;
    try { lectura = await leerTexto(lienzo, (v) => alProgreso({ etapa: 'ocr', valor: v })); }
    catch (e) {
      const msg = e.codigo === 'no-cargo' ? MENSAJES.ocrNoCargo : MENSAJES.ocrFallo;
      return salida('revision', [msg], { miniatura, conImagen: true, metricas: { ...medidas } });
    } finally { liberarCanvas(lienzo); }

    // 6 a 11. Texto ilegible, clasificación, extracción, reglas y estado final
    alProgreso({ etapa: 'reglas' });
    const ev = evaluarDocumento({ texto: lectura.texto, confianza: lectura.confianza, doc, solicitante, config });
    return salida(ev.estado, ev.motivos.map((m) => m.texto), {
      campos: ev.campos, confianza: Math.round(lectura.confianza), miniatura, conImagen: true,
      metricas: { ...medidas, confianza: lectura.confianza },
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
