# Informe de pruebas en navegador (2 iteraciones)

Entorno: Chrome 390×844 (móvil, escala 2) y 1280×800 (escritorio), servidor estático local, **OCR real** (Tesseract.js 5 con datos de idioma `spa`, servidos desde el equipo porque el entorno no sale a internet). Guion: `run_e2e.py`. Capturas en `iter1/` y `iter2/`.

## Iteración 1 — 35 de 44 pruebas
Hallazgos y corrección:
| # | Hallazgo | Corrección |
| --- | --- | --- |
| 1 | **Un acta correcta se rechazaba por “demasiado brillo”.** Los documentos digitales sobre fondo blanco miden brillo ≈ 245 (límite 235). Además la imagen oscura (capa negra al 75 %, brillo ≈ 61) pasaba el límite inferior de 60. | Umbrales semilla calibrados con el modo `?debug=1`: `brillo_min` 80, `brillo_max` 250. |
| 2 | Cada redibujado de pantalla repetía la animación de entrada (parpadeo) y las capturas salían desvanecidas. | La animación se aplica una sola vez por cambio de ruta. |
| 3 | Huecos vacíos entre tarjetas (contenedores sin contenido) en la pantalla del documento. | `.pantalla > :empty { display: none }`. |
| 4 | La miniatura del resultado salía recortada. | `object-fit: contain`. |
| 5 | Tarjeta del catálogo con marcado sobrante. | Limpiada. |

## Iteración 2 — 98 de 98 pruebas (tras 5 ejecuciones intermedias)
Hallazgos y corrección:
| # | Hallazgo | Corrección |
| --- | --- | --- |
| 1 | **El OCR real leyó la CURP con errores** (`RRLO4`, `RRLO04`) y el documento quedaba en revisión por “dígito verificador”. | `buscarCurp` corrige confusiones por posición, el 0/O de la homoclave según el año de nacimiento y un carácter de más. 2 pruebas nuevas en `casos.json` (41 en total). |
| 2 | Errores del guion, no de la app: estado inyectado sin recargar, selectores que mezclaban tarjetas de bitácora y expedientes, espera fija en vez de espera por elemento, foco inicial en el título (comportamiento esperado). | Guion corregido. |

## Qué cubren las 98 pruebas
Estructura de carpetas, seguridad estática (sin `eval`, `on*`, `innerHTML` fuera de `montar`/`crear`), entrada con validación, catálogo y búsqueda, expediente y checklist, formato no permitido, archivo pesado y dañado, imagen borrosa y oscura (rechazo antes del OCR), documento equivocado, pago vencido, CURP con dígito incorrecto (revisión), PDF (revisión), sin Tesseract (revisión y app viva), historial de intentos, expediente completo, recarga con estado conservado, exportar e importar (válido e inválido), 404 y guardas por rol, PIN, panel, filtros, revisión manual con motivo mínimo, bitácora, CSV, configurador (crear, editar, validar, duplicar, eliminar, persistir y reflejar en el catálogo), escritorio con barra lateral, sin desbordes horizontales, un solo `h1` por pantalla, y solo las peticiones externas permitidas.

## Estado de los 36 criterios de aceptación
**Cumple (verificado en navegador):** 1*, 2, 3**, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 34, 35.
**Verificado solo en parte:**
- 1*: sin errores en consola con el servidor de prueba; con Live Server puede aparecer el aviso de CSP por su script de recarga (ver README).
- 3**: se probó el mensaje con el servidor de prueba; falta abrir con `file://` real.
- 10: se verificó el atributo `capture="environment"`; falta probar la cámara en un celular real.
- 32: foco visible y orden de tabulación revisados en el código; solo se probó con automatización el enlace “Saltar al contenido”, el diálogo con Escape y los botones principales. Falta una pasada manual completa con teclado.
- 33: contraste por diseño (paleta de la especificación), sin medición automática; ningún estado depende solo del color (ícono y texto).
- 36: README completo.

## No verificado
Safari/iOS y Firefox, Live Server como tal (se usó un servidor estático equivalente), fotos reales tomadas con celular (los umbrales de calidad probablemente necesiten recalibrarse con `?debug=1`), y el flujo con conexión lenta real.
