// Pruebas de la lógica pura. Ejecutar: node tests/test_rules.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizar, validarCurp, buscarCurp, extraerFechas, fechaMasReciente, extraerMonto,
  nombreCoincide, medirImagen, evaluarCalidad, evaluarDocumento, estadoExpediente, progresoExpediente,
} from '../js/validation/rules.js';

const casos = JSON.parse(readFileSync(new URL('./casos.json', import.meta.url)));
const tramites = JSON.parse(readFileSync(new URL('../data/tramites.json', import.meta.url)));
const docDe = (tid, did) => tramites.tramites.find((t) => t.id === tid).documentos.find((d) => d.id === did);

let ok = 0, fallos = 0;
function prueba(nombre, fn) {
  try { fn(); ok++; console.log(`OK     ${nombre}`); }
  catch (e) { fallos++; console.log(`FALLO  ${nombre}\n       ${String(e.message).split('\n')[0]}`); }
}

const fechaTxt = (f) => f && f.toISOString().slice(0, 10);
const gris = (w, h, v) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } return { width: w, height: h, data: d }; };
const tablero = (w, h) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (x + y) % 2 ? 255 : 0, i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } return { width: w, height: h, data: d }; };

/* ---- Tabla de la sección 10.2, leída de casos.json ---- */
for (const c of casos.funciones) {
  prueba(`${c.funcion}: ${c.descripcion}`, () => {
    switch (c.funcion) {
      case 'validarCurp': assert.deepEqual(validarCurp(c.entrada), c.esperado); break;
      case 'buscarCurp': {
        const r = buscarCurp(c.entrada);
        c.esperado === null ? assert.equal(r, null) : assert.equal(r.valor, c.esperado);
        break;
      }
      case 'extraerFechas': assert.deepEqual(extraerFechas(c.entrada).map(fechaTxt), c.esperado); break;
      case 'fechaMasReciente': assert.equal(fechaTxt(fechaMasReciente(c.entrada)), c.esperado); break;
      case 'extraerMonto': assert.equal(extraerMonto(c.entrada), c.esperado); break;
      case 'nombreCoincide': assert.ok(Math.abs(nombreCoincide(c.texto, c.nombre) - c.esperado) < 0.01); break;
      case 'normalizar': assert.equal(normalizar(c.entrada), c.esperado); break;
    }
  });
}

prueba('medirImagen: gris uniforme 100x100 de valor 128', () => {
  const r = medirImagen(gris(100, 100, 128));
  assert.ok(Math.abs(r.brillo - 128) < 0.01); assert.equal(r.nitidez, 0);
});
prueba('medirImagen: tablero blanco y negro tiene nitidez mucho mayor que 40', () => {
  assert.ok(medirImagen(tablero(100, 100)).nitidez > 40 * 100);
});

/* ---- Calidad ---- */
prueba('evaluarCalidad: imagen buena no genera motivos', () => {
  assert.equal(evaluarCalidad({ ladoMenor: 900, brillo: 150, nitidez: 300 }).length, 0);
});
prueba('evaluarCalidad: informa todos los problemas juntos', () => {
  const m = evaluarCalidad({ ladoMenor: 300, brillo: 20, nitidez: 5 });
  assert.equal(m.length, 3);
  assert.ok(m.every((x) => x.nivel === 'rechazo' && x.calidad));
});
prueba('evaluarCalidad: demasiado brillo', () => {
  assert.match(evaluarCalidad({ ladoMenor: 900, brillo: 250, nitidez: 300 })[0].texto, /demasiado brillo/);
});

/* ---- evaluarDocumento con textos sintéticos ---- */
const AHORA = new Date(2026, 11, 2); // 2 dic 2026
const CFG = { umbral_confianza_ocr: 60 };
const evalDoc = (tid, did, texto, extra = {}) => evaluarDocumento({
  texto, confianza: 90, doc: docDe(tid, did), solicitante: 'Luis Dario Alvarez', config: CFG, ahora: AHORA, ...extra,
});
const REL = 'DOCUMENTO DE PRUEBA SIN VALOR OFICIAL ';
const CURP_OK = 'HEGG560427MVZRRL04', CURP_MAL = 'HEGG560427MVZRRL05';

prueba('texto con menos de 15 caracteres alfanuméricos: rechazo', () => {
  const r = evalDoc('inscripcion-escolar', 'curp', 'ab cd');
  assert.equal(r.estado, 'rechazado'); assert.match(r.motivos[0].texto, /No pudimos leer texto/);
});
prueba('sin palabras clave: rechazo "No parece ser"', () => {
  const r = evalDoc('inscripcion-escolar', 'acta', REL + 'COMPROBANTE DE PAGO REFERENCIA 123 $1,500.00 LUIS DARIO ALVAREZ');
  assert.equal(r.estado, 'rechazado'); assert.match(r.motivos[0].texto, /No parece ser “Acta de nacimiento”/);
});
prueba('CURP correcta, nombre completo: validado con datos extraídos', () => {
  const r = evalDoc('inscripcion-escolar', 'curp', `${REL} CLAVE ÚNICA DE REGISTRO DE POBLACIÓN CURP: ${CURP_OK} LUIS DARIO ALVAREZ`);
  assert.equal(r.estado, 'validado'); assert.equal(r.campos.curp, CURP_OK);
});
prueba('regla campo (nivel rechazo por defecto): falta la CURP en el documento CURP', () => {
  const r = evalDoc('inscripcion-escolar', 'curp', `${REL} CLAVE ÚNICA DE REGISTRO DE POBLACIÓN LUIS DARIO ALVAREZ`);
  assert.equal(r.estado, 'rechazado'); assert.match(r.motivos[0].texto, /No encontramos la CURP/);
});
prueba('regla campo (nivel revision): acta sin CURP pasa a revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'acta', `${REL} ACTA DE NACIMIENTO REGISTRO CIVIL LUIS DARIO ALVAREZ`);
  assert.equal(r.estado, 'revision');
});
prueba('curp_valida: dígito incorrecto va a revisión, no a rechazo', () => {
  const r = evalDoc('inscripcion-escolar', 'curp', `${REL} CURP: ${CURP_MAL} LUIS DARIO ALVAREZ`);
  assert.equal(r.estado, 'revision'); assert.match(r.motivos[0].texto, /dígito verificador/);
});
prueba('curp_valida: formato inválido va a revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'curp', `${REL} CURP: HEGG560427MVZRRL0X LUIS DARIO ALVAREZ ${'CURP '}`);
  // Sin forma de CURP completa, la regla "campo" rechaza; con forma pero formato roto, revisa.
  assert.ok(['rechazado', 'revision'].includes(r.estado));
  const r2 = evalDoc('inscripcion-escolar', 'curp', `${REL} CURP: HEGG561327MVZRRL04 LUIS DARIO ALVAREZ`);
  assert.equal(r2.estado, 'revision'); assert.match(r2.motivos[0].texto, /no parece válida/);
});
prueba('nombre_coincide: distinto, nivel rechazo', () => {
  const r = evalDoc('inscripcion-escolar', 'examen', `${REL} EXAMEN DIAGNOSTICO NOMBRE DEL ALUMNO: PEDRO GOMEZ RUIZ`);
  assert.equal(r.estado, 'rechazado'); assert.match(r.motivos[0].texto, /no coincide/);
});
prueba('nombre_coincide: parcial (1 de 3 palabras) va a revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'examen', `${REL} EXAMEN DIAGNOSTICO NOMBRE DEL ALUMNO: LUIS PEREZ`);
  assert.equal(r.estado, 'revision'); assert.match(r.motivos[0].texto, /solo en parte/);
});
prueba('nombre_coincide con nivel revision: distinto va a revisión', () => {
  const r = evalDoc('tramite-gobierno', 'domicilio', `${REL} RECIBO DE SUMINISTRO CFE JUAN LOPEZ FECHA 01/12/2026`);
  assert.equal(r.estado, 'revision');
});
prueba('fecha_reciente: pago de hace 120 días se rechaza', () => {
  const r = evalDoc('inscripcion-escolar', 'pago', `${REL} COMPROBANTE DE PAGO REFERENCIA 000123456 FECHA 04/08/2026 MONTO: $1,500.00`);
  assert.equal(r.estado, 'rechazado'); assert.match(r.motivos[0].texto, /más de 30 días/);
});
prueba('fecha_reciente: pago de ayer se valida y extrae monto', () => {
  const r = evalDoc('inscripcion-escolar', 'pago', `${REL} COMPROBANTE DE PAGO REFERENCIA 000123456 FECHA 01/12/2026 MONTO: $1,500.00`);
  assert.equal(r.estado, 'validado'); assert.equal(r.campos.monto, 1500); assert.equal(r.campos.fecha, '2026-12-01');
});
prueba('fecha_reciente: sin fecha legible va a revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'pago', `${REL} COMPROBANTE DE PAGO REFERENCIA 000123456 MONTO: $1,500.00`);
  assert.equal(r.estado, 'revision');
});
prueba('fecha_reciente: fecha futura (más de un día) va a revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'pago', `${REL} COMPROBANTE DE PAGO REFERENCIA 000123456 FECHA 20/12/2026 MONTO: $1,500.00`);
  assert.equal(r.estado, 'revision'); assert.match(r.motivos[0].texto, /futura/);
});
prueba('regla campo monto (nivel revision): sin monto va a revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'pago', `${REL} COMPROBANTE DE PAGO REFERENCIA 000123456 FECHA 01/12/2026`);
  assert.equal(r.estado, 'revision');
});
prueba('texto_contiene: nivel rechazo y nivel revision', () => {
  const doc = { nombre: 'Constancia', palabras_clave: [], reglas: [{ tipo: 'texto_contiene', textos: ['sello', 'firma'] }] };
  const base = { confianza: 90, solicitante: 'X', config: CFG, ahora: AHORA };
  const texto = REL + 'DOCUMENTO CUALQUIERA SIN LO PEDIDO';
  assert.equal(evaluarDocumento({ ...base, texto, doc }).estado, 'rechazado');
  doc.reglas[0].nivel = 'revision';
  assert.equal(evaluarDocumento({ ...base, texto, doc }).estado, 'revision');
  assert.equal(evaluarDocumento({ ...base, texto: texto + ' CON FIRMA', doc }).estado, 'validado');
});
prueba('baja confianza del OCR agrega motivo de revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'curp', `${REL} CURP: ${CURP_OK} LUIS DARIO ALVAREZ`, { confianza: 40 });
  assert.equal(r.estado, 'revision'); assert.match(r.motivos.at(-1).texto, /baja confianza \(40%\)/);
});
prueba('un motivo de rechazo gana a uno de revisión', () => {
  const r = evalDoc('inscripcion-escolar', 'curp', `${REL} CURP: ${CURP_MAL} PEDRO GOMEZ RUIZ`, { confianza: 10 });
  assert.equal(r.estado, 'rechazado');
});

/* ---- Estado del expediente ---- */
const tr = tramites.tramites[0];
const exp = (docs) => ({ docs });
prueba('estadoExpediente: incompleto, en revisión, rechazado y completo', () => {
  assert.equal(estadoExpediente(tr, exp({})), 'incompleto');
  assert.equal(estadoExpediente(tr, exp({ acta: { estado: 'validado' } })), 'incompleto');
  assert.equal(estadoExpediente(tr, exp({ acta: { estado: 'rechazado' } })), 'rechazado');
  const todos = { acta: { estado: 'validado' }, curp: { estado: 'validado' }, pago: { estado: 'validado' }, examen: { estado: 'revision' } };
  assert.equal(estadoExpediente(tr, exp(todos)), 'revision');
  assert.equal(estadoExpediente(tr, exp({ ...todos, examen: { estado: 'validado' } })), 'completo');
  assert.deepEqual(progresoExpediente(tr, exp(todos)), { validados: 3, total: 4 });
});

console.log(`\n${ok} pruebas aprobadas, ${fallos} con fallo`);
process.exit(fallos ? 1 : 0);
