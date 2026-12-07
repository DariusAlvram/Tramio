# Tramio

Tramio guía paso a paso para reunir los documentos de un trámite (inscripción escolar, trámite de gobierno, alta en una empresa) y revisa al instante que cada archivo sea el correcto, legible y completo. Todo corre en el navegador: HTML, CSS y JavaScript sin compilar y sin servidor.

> **Es una demostración sin seguridad real.** El PIN de administrador y el inicio de sesión solo separan pantallas. No uses datos personales reales.

## Requisitos
- Un navegador actual (Chrome o Edge recomendados).
- VS Code con la extensión **Live Server** (Ritwick Dey).
- Opcional: Node 18 o superior para las pruebas.
- Internet la primera vez que se lee un documento (se descarga Tesseract.js y el idioma español). Sin internet, los documentos pasan a revisión humana y la app sigue funcionando.

## Cómo ejecutar
1. Abre la carpeta `tramio/` en VS Code.
2. Clic derecho en `index.html` → **Open with Live Server** (o botón **Go Live**).
3. Se abre `http://127.0.0.1:5500`. No lo abras con doble clic: los módulos ES y `fetch` no funcionan con `file://`.
4. Alternativas: `npx serve .` o `python3 -m http.server 5500` dentro de la carpeta.
5. Entra con cualquier nombre (Persona) o elige *Personal administrativo* con el PIN `1234`.

## Cómo probar en el celular
Conecta el celular a la misma Wi-Fi, averigua la IP de tu computadora (por ejemplo `192.168.1.20`) y abre `http://192.168.1.20:5500`. “Tomar foto” usa `<input type="file" capture>`, que funciona sin https. Si hay cortafuegos, permite el puerto 5500.

Para probar sin documentos reales abre `/tools/generar-ejemplos.html`: dibuja actas, CURP, pagos, exámenes, identificaciones y recibos falsos (también borrosos, oscuros o con CURP errónea) y los descarga como PNG.

Modo diagnóstico: agrega `?debug=1` a la URL (`http://127.0.0.1:5500/index.html?debug=1`) para ver brillo, nitidez y confianza medidos en la pantalla del documento y calibrar `calidad_imagen`.

## Cómo editar un trámite
Hay dos formas:
- **Visual:** entra como personal administrativo → *Trámites*. Los cambios se guardan en `localStorage` (`tramio:v1:tramites`) y tienen prioridad sobre el archivo. Para hacerlos permanentes, exporta `tramites.json` y reemplaza `data/tramites.json`.
- **Por archivo:** abre `data/tramites.json`, copia un documento y cambia sus campos.

| Regla | Parámetros | Qué comprueba |
| --- | --- | --- |
| `campo` | `campo`: `curp`, `fecha` o `monto`; `nivel` | Que el dato aparezca |
| `curp_valida` | ninguno | Formato y dígito verificador (si es dudosa, va a revisión) |
| `nombre_coincide` | `nivel` | Que el nombre del solicitante aparezca |
| `fecha_reciente` | `dias`; `nivel` | Que la fecha más reciente no sea más antigua que esos días |
| `texto_contiene` | `textos[]`; `nivel` | Que aparezca al menos uno de los textos |

`nivel` es `rechazo` (por defecto) o `revision`.

## Pruebas
```bash
node tests/test_rules.mjs        # 41 pruebas de la lógica, sin dependencias
```
Las pruebas en navegador (Playwright) y sus capturas están en `tests/iteraciones/` (ver `INFORME.md`).

## Estructura
```text
tramio/
├─ index.html, manifest.webmanifest, package.json, .gitignore, README.md
├─ assets/      logos, favicon y sprite de íconos
├─ css/         tokens, base, componentes, pantallas
├─ data/        tramites.json (trámites, documentos y reglas)
├─ js/
│  ├─ main.js, router.js, store.js, ui.js
│  ├─ validation/  rules.js (puro), imageQuality.js, ocr.js, pipeline.js
│  └─ screens/     una pantalla por archivo
├─ tools/       generar-ejemplos.html
└─ tests/       test_rules.mjs, casos.json, iteraciones/ (informe y capturas)
```

## Decisiones
- **Texto centralizado:** los textos comunes están en `T` (`js/ui.js`) y los de validación en `MENSAJES` (`rules.js`). Los textos propios de cada pantalla están dentro de ella.
- **Ancho de contenido:** 720 px en pantallas de persona y 1100 px en el panel (la sección 8 manda sobre la 5).
- **Plantillas seguras:** `html\`\`` escapa todo valor interpolado; `innerHTML` solo se usa dentro de `montar` y `crear`.
- **CSP estricta:** no permite estilos en línea; los anchos dinámicos se aplican por CSSOM. La recarga automática de Live Server inyecta un script en línea y el navegador puede avisar en consola que lo bloquea; no afecta a la app (quita la etiqueta CSP si quieres conservar la recarga automática).
- **Un expediente por trámite y persona.** Para empezar otro, elimina el anterior en *Mis expedientes*.
- **Intentos:** cada validación suma un intento al historial (incluido el actual).
- **“Continuar”** en un resultado en revisión lleva al siguiente documento pendiente (o al checklist si no hay).
- **Cámara:** el botón “Tomar foto” usa `accept="image/*,application/pdf" capture="environment"` (sección 8.1).
- **Calibración (iteración 1):** con el modo diagnóstico se vio que los documentos digitales blancos miden brillo ≈ 245 y se rechazaban por “demasiado brillo”, y que la capa negra al 75 % mide ≈ 61. Se cambiaron los umbrales semilla a `brillo_min` 80 y `brillo_max` 250. Con fotos reales de papel hay que volver a calibrar.
- **CURP tolerante al OCR (iteración 2):** `buscarCurp` corrige confusiones por posición (0/O, 1/I, 5/S, 8/B, 2/Z), el 0/O de la homoclave en nacidos de 1927 a 1999 y un carácter de más. El dígito verificador no distingue 0 de O en la posición 16, por eso se usa el año de nacimiento.
- **Borrar datos** elimina expedientes, bitácora y sesión; los trámites editados se conservan (tienen su botón *Restaurar*).
- `texto_contiene` sin coincidencia usa el mensaje “No parece ser…”.

## Limitaciones conocidas
- Los PDF no se leen automáticamente: pasan a revisión manual.
- El OCR corre en el navegador (5 a 25 s en un celular de gama media) y depende de descargar Tesseract.js.
- No hay servidor ni seguridad real; los datos viven en `localStorage` de este dispositivo.
- El panel administrativo solo ve lo guardado en este dispositivo.
- El texto del aviso de privacidad debe revisarlo asesoría legal antes de un uso real.

## Git
Sube a `main` la primera versión y trabaja cada cambio en una rama nueva (por ejemplo `ajuste-textos-pago`) con pull request revisado por otra persona. Los cambios de contenido van solo en `data/tramites.json`. Nunca subas documentos reales (`documentos-reales/` está en `.gitignore`).
# Tramio
