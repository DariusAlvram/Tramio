import os, sys, json, re, time, pathlib
from playwright.sync_api import sync_playwright

IT = sys.argv[1] if len(sys.argv) > 1 else '1'
BASE = 'http://127.0.0.1:5500'
OUT = pathlib.Path(f'/home/claude/tramio/tests/iteraciones/iter{IT}'); OUT.mkdir(parents=True, exist_ok=True)
DOCS = pathlib.Path('/home/claude/bench/docs'); DOCS.mkdir(exist_ok=True)
NM = pathlib.Path('/home/claude/bench/node_modules')
resultados = []
consola = []
externas = set()

def check(nombre, cond, detalle=''):
    resultados.append({'prueba': nombre, 'ok': bool(cond), 'detalle': str(detalle)})
    print(('OK    ' if cond else 'FALLO ') + nombre + (f'  [{detalle}]' if detalle and not cond else ''))

def shot(page, nombre, full=True):
    time.sleep(0.35)
    page.screenshot(path=str(OUT / f'{nombre}.png'), full_page=full)

def ruta_handler(route):
    url = route.request.url
    if 'fonts.googleapis.com' in url:
        return route.fulfill(status=200, content_type='text/css', body='/* sin fuentes en el entorno de pruebas */')
    if 'fonts.gstatic.com' in url:
        return route.fulfill(status=204, body='')
    m = re.match(r'https://cdn\.jsdelivr\.net/npm/tesseract\.js@[^/]+/dist/(.+)', url)
    if m and os.environ.get('SIN_OCR') != '1':
        return route.fulfill(path=str(NM / 'tesseract.js/dist' / m.group(1)), content_type='application/javascript')
    m = re.match(r'https://cdn\.jsdelivr\.net/npm/tesseract\.js-core@[^/]+/(.+)', url)
    if m and os.environ.get('SIN_OCR') != '1':
        f = NM / 'tesseract.js-core' / m.group(1)
        ct = 'application/wasm' if f.suffix == '.wasm' else 'application/javascript'
        return route.fulfill(path=str(f), content_type=ct)
    m = re.match(r'https://tessdata\.projectnaptha\.com/4\.0\.0/(.+)', url)
    if m and os.environ.get('SIN_OCR') != '1':
        return route.fulfill(path=str(NM / '@tesseract.js-data/spa/4.0.0' / m.group(1)), content_type='application/gzip')
    if url.startswith('http://127.0.0.1') or url.startswith('data:') or url.startswith('blob:'):
        return route.continue_()
    externas.add(url.split('/')[2])
    return route.abort()

def nuevo_contexto(p, ancho=390, alto=844, movil=True):
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    ctx = br.new_context(viewport={'width': ancho, 'height': alto}, device_scale_factor=2 if movil else 1,
                         is_mobile=movil, has_touch=movil, locale='es-MX', accept_downloads=True)
    ctx.route('**/*', ruta_handler)
    page = ctx.new_page()
    page.on('console', lambda m: consola.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: consola.append(f'[pageerror] {e}'))
    return br, ctx, page

def generar_ejemplos(p):
    br, ctx, page = nuevo_contexto(p, 1000, 900, False)
    page.goto(BASE + '/tools/generar-ejemplos.html')
    page.wait_for_selector('#lienzo')
    page.screenshot(path=str(OUT / '00-generador.png'), full_page=True)
    for clave, efecto, nombre in [('acta', None, 'acta'), ('curp', None, 'curp'), ('pago', None, 'pago'), ('pagovencido', None, 'pago-vencido'),
                                  ('examen', None, 'examen'), ('identificacion', None, 'identificacion'), ('domicilio', None, 'domicilio'),
                                  ('curperror', None, 'curp-error'), ('acta', 'borrosa', 'acta-borrosa'), ('acta', 'oscura', 'acta-oscura')]:
        page.click(f'[data-doc="{clave}"]')
        if efecto: page.click(f'[data-eff="{efecto}"]')
        with page.expect_download() as d:
            page.click('#descargar')
        d.value.save_as(str(DOCS / f'{nombre}.png'))
    br.close()
    (DOCS / 'prueba.pdf').write_bytes(b'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')
    (DOCS / 'nota.txt').write_text('no es imagen')
    (DOCS / 'enorme.png').write_bytes(b'\x89PNG\r\n\x1a\n' + os.urandom(11 * 1024 * 1024))
    (DOCS / 'danada.png').write_bytes(b'\x89PNG\r\n\x1a\nesto no es una imagen real')

def login(page, nombre, rol='persona', pin=None):
    page.goto(BASE + '/index.html#/entrar')
    page.wait_for_selector('#nombre')
    page.fill('#nombre', nombre)
    if rol == 'admin':
        page.check('input[name=rol][value=admin]', force=True)
        page.fill('#pin', pin or '1234')
    page.check('#acepto')
    page.click('button[type=submit]')

def subir(page, archivo, nombre_shot=None, esperar_resultado=True):
    page.set_input_files('#in-archivo', str(DOCS / archivo))
    page.wait_for_selector('#btn-validar')
    if nombre_shot: shot(page, nombre_shot + '-a-previa')
    page.click('#btn-validar')
    if nombre_shot:
        time.sleep(0.6); shot(page, nombre_shot + '-b-proceso', full=False)
    if esperar_resultado:
        page.wait_for_selector('#titulo-resultado', timeout=150000)
        time.sleep(0.3)
        if nombre_shot: shot(page, nombre_shot + '-c-resultado')
        return page.inner_text('#titulo-resultado')

def overflow(page, etiqueta):
    ancho = page.evaluate('[document.documentElement.scrollWidth, window.innerWidth]')
    check(f'Sin desborde horizontal: {etiqueta}', ancho[0] <= ancho[1], ancho)

def h1s(page, etiqueta):
    n = page.locator('main h1').count()
    check(f'Un solo h1: {etiqueta}', n == 1, n)

def estado_doc(page, nombre):
    return page.locator('.fila-doc', has_text=nombre).locator('.insignia').first.inner_text().strip()

def flujo_persona(p):
    br, ctx, page = nuevo_contexto(p)
    page.goto(BASE + '/index.html')
    page.wait_for_selector('#nombre')
    check('Arranca en #/entrar sin sesión', page.evaluate('location.hash') == '#/entrar')
    shot(page, '01-entrar')
    overflow(page, 'entrar'); h1s(page, 'entrar')
    page.click('button[type=submit]')
    time.sleep(0.2)
    shot(page, '02-entrar-errores')
    check('Entrar vacío muestra errores y no avanza', page.locator('.mensaje-error:visible').count() >= 2 and page.evaluate('location.hash') == '#/entrar')
    check('Foco en primer campo con error', page.evaluate('document.activeElement.id') == 'nombre')
    page.fill('#nombre', 'Diana Maria Fonseca'); page.check('#acepto')
    page.click('button[type=submit]')
    page.wait_for_selector('#buscar')
    time.sleep(0.4)
    shot(page, '03-catalogo', full=False)
    check('Catálogo muestra los dos trámites', page.locator('.tarjeta-tramite').count() == 2)
    txt = page.inner_text('main')
    check('Catálogo incluye costo, tiempo y documentos', all(s in txt for s in ['Por definir por la escuela', 'Unos 10 minutos', '4 documentos']))
    check('Saludo con primer nombre', 'Hola, Diana' in txt)
    check('Barra superior con logotipo', page.locator('.barra-superior .marca img').count() == 1)
    check('Navegación inferior visible en móvil', page.locator('nav.nav').is_visible())
    overflow(page, 'catálogo'); h1s(page, 'catálogo')
    page.fill('#buscar', 'zzz'); time.sleep(0.2)
    shot(page, '04-catalogo-vacio', full=False)
    check('Búsqueda sin resultados muestra estado vacío', 'No encontramos trámites con esa palabra' in page.inner_text('#lista'))
    page.click('#limpiar')
    page.fill('#buscar', 'inscripcion'); time.sleep(0.2)
    check('Búsqueda sin acentos filtra', page.locator('.tarjeta-tramite').count() == 1)
    page.click('text=Ver documentos')
    page.wait_for_selector('#form-solicitante')
    shot(page, '05-antes-de-empezar')
    overflow(page, 'antes de empezar'); h1s(page, 'antes de empezar')
    page.fill('#solicitante', '')
    page.click('button:has-text("Comenzar trámite")')
    check('Sin nombre del solicitante no se puede continuar', page.locator('#err-solicitante:visible').count() == 1)
    page.fill('#solicitante', 'Luis Dario Alvarez')
    page.select_option('#extra-grupo', '3.º')
    page.click('button:has-text("Comenzar trámite")')
    page.wait_for_selector('.lista-docs')
    shot(page, '06-checklist')
    check('Checklist con 4 documentos en orden', page.locator('.fila-doc').count() == 4)
    check('Barra de progreso con valores', page.locator('[role=progressbar]').first.get_attribute('aria-valuemax') == '4')
    overflow(page, 'checklist')

    # --- Acta: borrosa, oscura, formato, pesado, dañado, correcta
    page.click('.fila-doc:has-text("Acta de nacimiento")')
    page.wait_for_selector('#btn-foto')
    shot(page, '07-documento-guia')
    check('Documento muestra ayuda, consejos y ejemplo', all(s in page.inner_text('main') for s in ['Cómo tomarlo', 'Evita sombras y reflejos', 'Así debe verse']))
    check('Botón Tomar foto con capture=environment', page.get_attribute('#in-foto', 'capture') == 'environment')
    check('Botón Elegir archivo sin capture', page.get_attribute('#in-archivo', 'capture') is None)
    overflow(page, 'documento'); h1s(page, 'documento')

    r = subir(page, 'nota.txt', '08-formato')
    check('Formato no permitido: mensaje exacto', 'Formato no aceptado. Usa JPG, PNG o PDF.' in page.inner_text('main'), r)
    page.click('#resubir')
    r = subir(page, 'enorme.png')
    check('Archivo pesado: mensaje exacto', 'El archivo pesa más de 10 MB. Reduce su tamaño e inténtalo de nuevo.' in page.inner_text('main'))
    page.click('#resubir')
    subir(page, 'danada.png')
    check('Imagen dañada se rechaza con mensaje claro', 'No pudimos abrir tu archivo' in page.inner_text('main'))
    page.click('#resubir')
    subir(page, 'acta-borrosa.png', '09-borrosa')
    t = page.inner_text('main')
    check('Imagen borrosa se rechaza antes del OCR', 'La imagen está borrosa' in t, t[:200])
    page.click('#resubir')
    subir(page, 'acta-oscura.png', '10-oscura')
    t = page.inner_text('main')
    check('Imagen oscura se rechaza antes del OCR', 'muy oscura' in t, t[:300])
    page.click('#resubir')
    r = subir(page, 'acta.png', '11-acta-ok')
    t = page.inner_text('main')
    check('Acta correcta queda validada', 'Documento validado' in r, r + ' | ' + t[:300])
    check('Datos leídos visibles (CURP)', 'HEGG560427MVZRRL04' in t)
    check('Historial de intentos acumulado', 'Historial de intentos (' in t)
    check('Foco movido al título del resultado', page.evaluate('document.activeElement.id') == 'titulo-resultado')
    page.click('summary:has-text("Historial")'); time.sleep(0.2)
    shot(page, '12-historial')

    # --- CURP: documento equivocado y luego correcto
    page.click('a:has-text("Siguiente documento")')
    page.wait_for_selector('#btn-foto')
    check('Siguiente documento lleva a CURP', 'CURP' in page.inner_text('h1'))
    subir(page, 'pago.png', '13-equivocado')
    check('Documento equivocado: "No parece ser"', 'No parece ser “CURP”' in page.inner_text('main'), page.inner_text('main')[:300])
    page.click('#resubir')
    r = subir(page, 'curp.png')
    check('Constancia de CURP validada', 'Documento validado' in r, page.inner_text('main')[:300])
    page.click('a:has-text("Siguiente documento")')
    page.wait_for_selector('#btn-foto')
    subir(page, 'pago-vencido.png', '14-vencido')
    check('Pago de hace 120 días se rechaza', 'más de 30 días' in page.inner_text('main'), page.inner_text('main')[:300])
    page.click('#resubir')
    r = subir(page, 'pago.png')
    check('Comprobante de pago reciente validado', 'Documento validado' in r, page.inner_text('main')[:300])
    page.click('a:has-text("Siguiente documento")')
    page.wait_for_selector('#btn-foto')
    r = subir(page, 'examen.png')
    check('Examen inicial validado', 'Documento validado' in r, page.inner_text('main')[:300])
    page.click('a:has-text("Ver mi expediente")')
    page.wait_for_selector('.tarjeta-exito')
    time.sleep(0.3)
    shot(page, '15-expediente-completo')
    check('Expediente completo con instrucciones finales', 'La escuela te confirmará la inscripción' in page.inner_text('main'))
    overflow(page, 'expediente completo')

    # --- Trámite gobierno: revisión por CURP con error y PDF
    page.goto(BASE + '/index.html#/catalogo'); page.wait_for_selector('#buscar')
    page.click('.tarjeta-tramite:has-text("gubernamental") a')
    page.wait_for_selector('#form-solicitante')
    page.fill('#solicitante', 'Luis Dario Alvarez')
    page.click('button:has-text("Comenzar trámite")'); page.wait_for_selector('.lista-docs')
    page.click('.fila-doc:has-text("Identificación oficial")'); page.wait_for_selector('#btn-foto')
    r = subir(page, 'identificacion.png')
    check('Identificación validada', 'Documento validado' in r, page.inner_text('main')[:300])
    page.goto(BASE + '/index.html#/tramite/tramite-gobierno/documento/domicilio'); page.wait_for_selector('#btn-foto')
    r = subir(page, 'prueba.pdf', '16-pdf')
    check('PDF queda en revisión con su mensaje', 'en revisión' in r.lower() and 'Los PDF se revisan manualmente en esta versión.' in page.inner_text('main'), r)
    page.goto(BASE + '/index.html#/tramite/tramite-gobierno/documento/curp-gob'); page.wait_for_selector('#btn-foto')
    r = subir(page, 'curp-error.png', '17-curp-error')
    check('CURP con dígito incorrecto va a revisión, no a rechazo', 'revisión' in r.lower() and 'dígito verificador' in page.inner_text('main'), r + page.inner_text('main')[:300])
    # quitar documento
    page.click('#quitar'); page.wait_for_selector('.dialogo')
    shot(page, '18-dialogo-quitar', full=False)
    page.keyboard.press('Escape'); time.sleep(0.2)
    check('Diálogo se cierra con Escape', page.locator('.dialogo').count() == 0)

    # persistencia
    page.reload(); page.wait_for_selector('h1'); time.sleep(0.5)
    page.goto(BASE + '/index.html#/mis'); page.wait_for_selector('h1')
    time.sleep(0.4)
    shot(page, '19-mis-expedientes')
    check('Mis expedientes lista 2 y conserva estado tras recargar', page.locator('article.tarjeta').count() == 2 and 'Completo' in page.inner_text('main'))
    overflow(page, 'mis expedientes'); h1s(page, 'mis expedientes')
    page.goto(BASE + '/index.html#/ajustes'); page.wait_for_selector('#exportar')
    shot(page, '20-ajustes')
    overflow(page, 'ajustes'); h1s(page, 'ajustes')
    with page.expect_download() as d:
        page.click('#exportar')
    ruta = DOCS / 'export.json'; d.value.save_as(str(ruta))
    datos = json.loads(ruta.read_text())
    check('Exportar datos: JSON sin miniaturas', datos['version'] == 1 and len(datos['expedientes']) == 2 and 'miniatura' not in json.dumps(datos))
    check('Nombre del archivo exportado', re.match(r'tramio-datos-\d{4}-\d{2}-\d{2}\.json', d.value.suggested_filename) is not None, d.value.suggested_filename)
    # importar inválido
    (DOCS / 'malo.json').write_text('{"hola": 1}')
    page.set_input_files('#in-importar', str(DOCS / 'malo.json')); time.sleep(0.5)
    check('Importar archivo inválido muestra error claro', 'Archivo no válido' in page.inner_text('#toasts'), page.inner_text('#toasts'))
    page.set_input_files('#in-importar', str(ruta)); page.wait_for_selector('.dialogo')
    shot(page, '21-importar-dialogo', full=False)
    page.click('button:has-text("Combinar")'); time.sleep(0.4)
    check('Importar combinando no duplica expedientes', len(json.loads(page.evaluate("localStorage.getItem('tramio:v1:estado')"))['expedientes']) == 2)

    # 404 y guardas
    page.goto(BASE + '/index.html#/tramite/no-existe'); page.wait_for_selector('text=No encontramos esta página', timeout=15000)
    check('Trámite inexistente muestra 404 amable', 'No encontramos esta página' in page.inner_text('main'))
    shot(page, '22-404', full=False)
    page.goto(BASE + '/index.html#/admin'); time.sleep(0.5)
    check('Persona en #/admin regresa a #/catalogo', page.evaluate('location.hash') == '#/catalogo')
    page.goto(BASE + '/index.html#/catalogo'); page.wait_for_selector('#buscar')
    # teclado: foco visible
    page.focus('#saltar'); time.sleep(0.2)
    shot(page, '22b-saltar-contenido', full=False)
    check('"Saltar al contenido" aparece al enfocarse', page.locator('#saltar').bounding_box()['y'] >= 0)
    hash_antes = page.evaluate('location.hash'); page.keyboard.press('Enter'); time.sleep(0.2)
    check('"Saltar al contenido" mueve el foco al h1 sin cambiar la ruta', page.evaluate('document.activeElement.tagName') == 'H1' and page.evaluate('location.hash') == hash_antes)
    # estado compartido para el admin
    estado = page.evaluate("localStorage.getItem('tramio:v1:estado')")
    pathlib.Path('/home/claude/bench/estado.json').write_text(estado)
    # cerrar sesión
    page.goto(BASE + '/index.html#/ajustes'); page.wait_for_selector('#salir'); page.click('#salir'); page.wait_for_selector('#nombre')
    check('Cerrar sesión vuelve a #/entrar', page.evaluate('location.hash') == '#/entrar')
    check('Recuerda el último nombre', page.input_value('#nombre') == 'Diana Maria Fonseca')
    br.close()

def flujo_admin(p):
    br, ctx, page = nuevo_contexto(p)
    page.goto(BASE + '/index.html#/entrar')
    page.evaluate("s => localStorage.setItem('tramio:v1:estado', s)", json.dumps({**json.loads(pathlib.Path('/home/claude/bench/estado.json').read_text()), 'usuario': None}))
    page.reload(); page.wait_for_selector('#nombre')
    page.fill('#nombre', 'Marta Revisora'); page.check('input[name=rol][value=admin]', force=True)
    shot(page, '23-entrar-admin')
    page.fill('#pin', '0000'); page.check('#acepto'); page.click('button[type=submit]'); time.sleep(0.3)
    check('PIN incorrecto muestra error', page.locator('#err-pin:visible').count() == 1 and page.evaluate('location.hash') == '#/entrar')
    shot(page, '24-pin-error', full=False)
    page.fill('#pin', '1234'); page.click('button[type=submit]')
    page.wait_for_selector('.indicador'); time.sleep(0.4)
    shot(page, '25-panel')
    t = page.inner_text('main')
    check('Panel con indicadores y aviso permanente', page.locator('.indicador').count() == 5 and 'solo ves las solicitudes guardadas en este dispositivo' in t)
    check('Cola "Para revisar" lista documentos en revisión', page.locator('main .lista-docs a').count() >= 2, t[:400])
    overflow(page, 'panel'); h1s(page, 'panel')
    page.select_option('#f-estado', 'completo'); time.sleep(0.3)
    check('Filtro por estado', page.locator('#lista-exp .solo-movil article').count() == 1)
    page.select_option('#f-estado', ''); page.fill('#f-q', 'luis'); time.sleep(0.3)
    check('Búsqueda por solicitante', page.locator('#lista-exp .solo-movil article').count() == 2)
    page.click('#lista-exp .solo-movil article:has-text("gubernamental") a')
    page.wait_for_selector('[data-doc]'); time.sleep(0.4)
    shot(page, '26-detalle-expediente')
    overflow(page, 'detalle de expediente'); h1s(page, 'detalle de expediente')
    # rechazo con motivo corto
    page.click('[data-doc="curp-gob"] [data-rechazar]'); time.sleep(0.2)
    check('Rechazar exige motivo de 5 o más letras', page.locator('#err-motivo-curp-gob:visible').count() == 1)
    shot(page, '27-rechazo-sin-motivo', full=False)
    page.fill('#motivo-curp-gob', 'Revisado: la clave no coincide con el original.')
    page.click('[data-doc="curp-gob"] [data-aprobar]'); time.sleep(0.4)
    check('Aprobar con comentario deja el documento validado', 'Revisión manual de Marta Revisora' in page.inner_text('[data-doc="curp-gob"]'))
    page.fill('#motivo-domicilio', 'Falta fecha legible en el recibo.')
    page.click('[data-doc="domicilio"] [data-rechazar]'); time.sleep(0.4)
    shot(page, '28-detalle-resuelto')
    page.click('[data-ampliar="curp-gob"]'); page.wait_for_selector('.dialogo img'); shot(page, '29-miniatura-ampliada', full=False); page.keyboard.press('Escape')
    page.fill('#nota', 'Llamar al solicitante.'); page.click('#guardar-nota')
    with page.expect_download() as d:
        page.click('#exportar')
    check('Exportar expediente (JSON)', d.value.suggested_filename.endswith('.json'))
    page.goto(BASE + '/index.html#/admin'); page.wait_for_selector('.indicador')
    page.select_option('#f-accion', 'revisión manual'); time.sleep(0.3)
    shot(page, '30-bitacora')
    check('Bitácora registra revisión manual', page.locator('#lista-bit .solo-movil article').count() == 2)
    with page.expect_download() as d:
        page.click('#csv')
    csv_ruta = DOCS / 'bitacora.csv'; d.value.save_as(str(csv_ruta))
    check('Exportar CSV de bitácora', 'revisión manual' in csv_ruta.read_text(encoding='utf-8-sig'))
    # configurador
    page.goto(BASE + '/index.html#/admin/tramites'); page.wait_for_selector('[data-duplicar]')
    shot(page, '31-configurador-lista')
    overflow(page, 'configurador lista'); h1s(page, 'configurador lista')
    page.click('[data-id="inscripcion-escolar"] a:has-text("Editar")'); page.wait_for_selector('#c-nombre')
    shot(page, '32-editor-trámite')
    overflow(page, 'editor'); h1s(page, 'editor')
    page.click('[data-act="doc-add"]'); time.sleep(0.2)
    page.fill('#c-documentos-4-nombre', 'Fotografía infantil')
    page.fill('#clave-4', 'fotografia'); page.keyboard.press('Enter'); time.sleep(0.2)
    page.click('[data-act="regla-add"][data-i="4"]'); time.sleep(0.2)
    page.select_option('#c-documentos-4-reglas-0-tipo', 'fecha_reciente'); time.sleep(0.2)
    page.fill('#c-documentos-4-reglas-0-dias', '0')
    page.click('#guardar'); time.sleep(0.4)
    shot(page, '33-editor-errores', full=False)
    check('Editor valida días y muestra el error junto al campo', page.locator('#e-c-documentos-4-reglas-0-dias').count() == 1)
    page.fill('#c-documentos-4-reglas-0-dias', '15')
    page.click('[data-act="doc-up"][data-i="4"]'); time.sleep(0.2)
    page.click('#guardar'); page.wait_for_selector('[data-duplicar]')
    page.click('[data-id="inscripcion-escolar"] [data-duplicar]'); time.sleep(0.3)
    check('Duplicar crea una copia', page.locator('article[data-id]').count() == 3)
    page.goto(BASE + '/index.html#/admin/tramites/nuevo'); page.wait_for_selector('#c-nombre')
    page.click('#guardar'); time.sleep(0.3)
    check('Nuevo trámite vacío no se puede guardar', page.locator('.mensaje-error').count() >= 2)
    shot(page, '34-nuevo-vacio')
    page.fill('#c-nombre', 'Alta de proveedor'); page.fill('#c-documentos-0-nombre', 'Constancia fiscal')
    page.click('#guardar'); page.wait_for_selector('[data-duplicar]')
    check('Nuevo trámite guardado aparece en la lista', page.locator('article[data-id="alta-de-proveedor"]').count() == 1)
    page.click('[data-eliminar="alta-de-proveedor"]'); page.wait_for_selector('.dialogo'); page.click('.dialogo button:has-text("Eliminar")'); time.sleep(0.3)
    check('Eliminar trámite (con confirmación)', page.locator('article[data-id="alta-de-proveedor"]').count() == 0)
    page.reload(); page.wait_for_selector('[data-duplicar]')
    check('Cambios del configurador sobreviven a recargar', page.locator('article[data-id="inscripcion-escolar-copia"]').count() == 1)
    estado = json.loads(page.evaluate("localStorage.getItem('tramio:v1:tramites')"))
    n_docs = [t for t in estado['tramites'] if t['id'] == 'inscripcion-escolar'][0]['documentos']
    check('Trámite editado guarda 5 documentos con regla fecha_reciente', len(n_docs) == 5 and any(r['tipo'] == 'fecha_reciente' and r['dias'] == 15 for d in n_docs for r in d['reglas']))
    # reflejado en el catálogo (para persona)
    page.goto(BASE + '/index.html#/ajustes'); page.wait_for_selector('#salir'); page.click('#salir'); page.wait_for_selector('#nombre')
    login(page, 'Diana Maria Fonseca'); page.wait_for_selector('#buscar')
    txt = page.inner_text('#lista')
    check('Catálogo refleja los trámites editados', '5 documentos' in txt and 'copia' in txt)
    br.close()

def flujo_escritorio(p):
    br, ctx, page = nuevo_contexto(p, 1280, 800, False)
    page.goto(BASE + '/index.html#/entrar')
    page.evaluate("s => localStorage.setItem('tramio:v1:estado', s)", json.dumps({**json.loads(pathlib.Path('/home/claude/bench/estado.json').read_text()), 'usuario': None}))
    page.reload(); page.wait_for_selector('#nombre')
    login(page, 'Marta Revisora', 'admin'); page.wait_for_selector('.indicador'); time.sleep(0.4)
    shot(page, '35-panel-escritorio')
    check('Escritorio: navegación lateral de 240px', abs(page.locator('nav.nav').bounding_box()['width'] - 240) < 2)
    check('Escritorio: tabla de expedientes visible', page.locator('.solo-escritorio table').first.is_visible())
    overflow(page, 'panel escritorio')
    page.goto(BASE + '/index.html#/admin/tramites/inscripcion-escolar'); page.wait_for_selector('#c-nombre'); time.sleep(0.3)
    shot(page, '36-editor-escritorio')
    page.goto(BASE + '/index.html#/ajustes'); page.click('#salir'); page.wait_for_selector('#nombre')
    login(page, 'Diana Maria Fonseca'); page.wait_for_selector('#buscar'); time.sleep(0.3)
    shot(page, '37-catalogo-escritorio')
    overflow(page, 'catálogo escritorio')
    br.close()

def flujo_sin_ocr(p):
    os.environ['SIN_OCR'] = '1'
    n_con = len(consola); ext_antes = set(externas)
    br, ctx, page = nuevo_contexto(p)
    login(page, 'Diana Maria Fonseca'); page.wait_for_selector('#buscar')
    page.goto(BASE + '/index.html#/tramite/inscripcion-escolar'); page.wait_for_selector('#form-solicitante')
    page.fill('#solicitante', 'Luis Dario Alvarez'); page.click('button:has-text("Comenzar trámite")'); page.wait_for_selector('.lista-docs')
    page.goto(BASE + '/index.html#/tramite/inscripcion-escolar/documento/curp'); page.wait_for_selector('#btn-foto')
    shot(page, '38-debug-antes', full=False)
    r = subir(page, 'curp.png', '38-sin-ocr')
    check('Sin Tesseract: el documento pasa a revisión y la app sigue viva', 'revisión' in r.lower() and 'No se pudo cargar el lector' in page.inner_text('main'), r + page.inner_text('main')[:300])
    page.click('a:has-text("Continuar")'); page.wait_for_selector('#btn-foto')
    check('Sin Tesseract: "Continuar" lleva al siguiente documento pendiente', 'Comprobante de pago' in page.inner_text('h1'))
    os.environ['SIN_OCR'] = '0'
    del consola[n_con:]; externas.intersection_update(ext_antes)
    br.close()

def estructura():
    raiz = pathlib.Path('/home/claude/tramio')
    esperados = ['index.html','manifest.webmanifest','package.json','README.md','.gitignore','assets/logo-mark.svg','assets/logo-wordmark.svg','assets/favicon.svg','assets/icons.svg',
      'css/tokens.css','css/base.css','css/components.css','css/screens.css','data/tramites.json','js/main.js','js/router.js','js/store.js','js/ui.js',
      'js/validation/rules.js','js/validation/imageQuality.js','js/validation/ocr.js','js/validation/pipeline.js']+[f'js/screens/{n}.js' for n in 'login catalogo tramite documento mis admin adminDetalle configurador ajustes'.split()]+['tools/generar-ejemplos.html','tests/test_rules.mjs','tests/casos.json']
    falt = [e for e in esperados if not (raiz/e).exists()]
    check('Estructura de carpetas coincide con la sección 3', not falt, falt)
    # innerHTML con datos: solo a través de montar/crear
    fuentes = ''.join(f.read_text() for f in (raiz/'js').rglob('*.js'))
    check('Sin eval, new Function ni atributos on*', not re.search(r'\beval\(|new Function\(|\bon(click|change|input|load|error)=', fuentes))
    usos = re.findall(r'\.innerHTML\s*=', fuentes)
    check('innerHTML solo en las funciones montar/crear de ui.js', len(usos) <= 2, usos)

with sync_playwright() as p:
    estructura()
    generar_ejemplos(p)
    for f in (flujo_persona, flujo_admin, flujo_escritorio, flujo_sin_ocr):
        try: f(p)
        except Exception as e:
            check(f'EXCEPCIÓN en {f.__name__}', False, repr(e)[:400])

check('Solo hubo peticiones externas permitidas (ninguna fuera de las dos dependencias)', not externas, externas)
errores = [c for c in consola if 'favicon' not in c]
check('Consola sin errores', not errores, errores[:6])
(OUT / 'resultados.json').write_text(json.dumps({'iteracion': IT, 'resultados': resultados, 'consola': consola}, ensure_ascii=False, indent=2))
ok = sum(r['ok'] for r in resultados)
print(f'\n== Iteración {IT}: {ok}/{len(resultados)} pruebas OK ==')
