// Calidad de imagen en el navegador: carga, miniatura y medición (brillo y nitidez).
import { medirImagen } from './rules.js';

export function cargarImagen(archivo) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => resolver({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('imagen-ilegible')); };
    img.src = url; // los navegadores actuales respetan la orientación EXIF al dibujar
  });
}

// Dibuja la imagen en un canvas cuyo lado mayor no pasa de `ladoMayor`.
export function canvasEscalado(img, ladoMayor) {
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  const k = Math.min(1, ladoMayor / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); // PNG con transparencia
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export function liberarCanvas(c) { if (c) { c.width = 0; c.height = 0; } }

// Miniatura JPEG de 240 px y calidad 0,6. Nunca se guarda la imagen original.
export function crearMiniatura(img) {
  const c = canvasEscalado(img, 240);
  const url = c.toDataURL('image/jpeg', 0.6);
  liberarCanvas(c);
  return url;
}

export function analizarCalidad(img) {
  const c = canvasEscalado(img, 640);
  const datos = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
  const { brillo, nitidez } = medirImagen(datos);
  liberarCanvas(c);
  return { ladoMenor: Math.min(img.naturalWidth, img.naturalHeight), brillo, nitidez };
}
