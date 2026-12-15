"""Genera el manual de uso en PDF.

1. Toma capturas del sistema con Microsoft Edge en modo headless (página auxiliar captura.html).
2. Recorta cada captura al elemento indicado y la guarda en manual/img.
3. Imprime manual/manual.html a PDF (manual/Manual_de_uso_Serteacom_OT.pdf) dos veces: la primera
   para saber en qué página queda cada título y la segunda con esos números en el índice.

Uso:  python manual/herramientas/generar.py            (capturas + PDF)
      python manual/herramientas/generar.py --solo-pdf (solo el PDF)
Requiere Microsoft Edge, Pillow y pypdf (pip install pillow pypdf).
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

from PIL import Image
from pypdf import PdfReader

AQUI = Path(__file__).resolve().parent
MANUAL = AQUI.parent
IMG = MANUAL / 'img'
PDF = MANUAL / 'Manual_de_uso_Serteacom_OT.pdf'
ESCALA = 1.5  # densidad de las capturas (nitidez en el PDF)

EDGE = next((p for p in [
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
] if os.path.exists(p)), None)

# nombre, parámetros, (ancho, alto) de la ventana, alto máximo del recorte (px CSS)
CAPTURAS = [
    ('ingreso', {'pre': 'login'}, (1366, 860), None),
    ('clave', {'u': 'u1', 'r': '#/clave', 'sel': '.content section.panel', 'pad': '6'}, (1366, 900), None),
    ('jefe-panel', {'u': 'u1', 'sel': '.layout'}, (1366, 4200), None),
    ('jefe-ordenes', {'u': 'u1', 'r': '#/ordenes', 'sel': '.layout', 'filas': '5'}, (1366, 4200), None),
    ('jefe-tablero', {'u': 'u1', 'r': '#/tablero', 'sel': '.layout'}, (1366, 4200), None),
    ('jefe-nueva', {'u': 'u1', 'r': '#/nueva', 'sel': 'form.panel', 'pad': '6'}, (1366, 3200), None),
    ('jefe-detalle', {'u': 'u1', 'r': '#/ot/OT-2026-0136', 'sel': '.ot-head', 'pad': '6'}, (1800, 3200), None),
    ('jefe-asignar', {'u': 'u1', 'r': '#/ot/OT-2026-0143', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('jefe-recepcion', {'u': 'u1', 'r': '#/recepcion', 'pre': 'recepcion', 'sel': 'form.panel', 'pad': '6'}, (1366, 3600), None),
    ('jefe-etiqueta', {'u': 'u1', 'r': '#/etiqueta/e9', 'pre': 'etiqueta', 'sel': '.etiqueta', 'pad': '10'}, (1366, 1200), None),
    ('jefe-cotizar', {'u': 'u1', 'r': '#/presupuestar/OT-2026-0139', 'pre': 'presupuesto', 'sel': '.content'}, (1366, 3600), None),
    ('jefe-presupuesto', {'u': 'u1', 'r': '#/presupuesto/OT-2026-0138', 'sel': '.report', 'pad': '6'}, (1366, 3600), None),
    ('jefe-qa', {'u': 'u1', 'r': '#/ot/OT-2026-0136', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('jefe-despacho', {'u': 'u1', 'r': '#/ot/OT-2026-0134', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('jefe-informe', {'u': 'u1', 'r': '#/informe/OT-2026-0133', 'sel': '.report', 'hasta': 'h2:nth-of-type(4)', 'pad': '6'}, (1366, 4200), None),
    ('jefe-salida', {'u': 'u1', 'r': '#/salida/OT-2026-0133', 'sel': '.report', 'pad': '6'}, (1366, 4200), None),
    ('jefe-documentos', {'u': 'u1', 'r': '#/ot/OT-2026-0136', 'tab': 'documentos', 'sel': '.cols > .panel', 'pad': '6'}, (1366, 3200), None),
    ('jefe-nc', {'u': 'u1', 'r': '#/nc/NC-2026-002', 'sel': '.content'}, (1366, 3600), None),
    ('jefe-facturar', {'u': 'u1', 'r': '#/facturar', 'pre': 'facturar', 'sel': '.content'}, (1366, 3200), None),
    ('jefe-factura', {'u': 'u1', 'r': '#/factura/fa1', 'sel': '.content'}, (1366, 3600), None),
    ('jefe-cobranza', {'u': 'u1', 'r': '#/cobranza', 'sel': '.layout'}, (1366, 4200), None),
    ('jefe-mensual', {'u': 'u1', 'r': '#/informe-mensual', 'pre': 'mes', 'sel': '.content'}, (1600, 3200), None),
    ('jefe-catalogo', {'u': 'u1', 'r': '#/catalogo', 'sel': '.content', 'filas': '8'}, (1366, 3200), None),
    ('jefe-cliente', {'u': 'u1', 'r': '#/cliente/c2', 'sel': '.content'}, (1366, 3600), None),
    ('jefe-maestros', {'u': 'u1', 'r': '#/maestros', 'sel': '.content', 'filas': '4'}, (1366, 3600), None),
    ('jefe-usuarios', {'u': 'u1', 'r': '#/usuarios', 'pre': 'reset', 'sel': '.layout'}, (1366, 4200), None),
    ('jefe-bitacora', {'u': 'u1', 'r': '#/bitacora', 'sel': '.layout', 'filas': '8'}, (1366, 4200), None),
    ('tec-inicio', {'u': 't1', 'sel': '.layout'}, (1366, 4200), None),
    ('tec-recepcion', {'u': 't1', 'r': '#/ot/OT-2026-0141', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('tec-diagnostico', {'u': 't2', 'r': '#/ot/OT-2026-0140', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('tec-ejecucion', {'u': 't3', 'r': '#/ot/OT-2026-0137', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('tec-trabajo', {'u': 't3', 'r': '#/ot/OT-2026-0137', 'tab': 'trabajo', 'sel': '.cols > .panel', 'hasta': '[role=tabpanel] > .stack > section:nth-child(3)', 'pad': '6'}, (1700, 4200), None),
    ('cli-inicio', {'u': 'k1', 'sel': '.layout'}, (1366, 4200), None),
    ('cli-nueva', {'u': 'k1', 'r': '#/nueva', 'pre': 'nuevaeq', 'sel': 'form.panel', 'pad': '6'}, (1366, 3200), None),
    ('cli-detalle', {'u': 'k1', 'r': '#/ot/OT-2026-0137', 'sel': '.ot-head', 'pad': '6'}, (1366, 3200), None),
    ('cli-aprobar', {'u': 'k3', 'r': '#/ot/OT-2026-0138', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('cli-coordinar', {'u': 'k3', 'r': '#/ot/OT-2026-0135', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('cli-recepcion', {'u': 'k2', 'r': '#/ot/OT-2026-0133', 'sel': '.action-panel', 'pad': '6'}, (1366, 3200), None),
    ('cli-documentos', {'u': 'k2', 'r': '#/ot/OT-2026-0136', 'tab': 'documentos', 'sel': '.cols > .panel', 'pad': '6'}, (1366, 3200), None),
    ('cli-facturas', {'u': 'k2', 'r': '#/facturas', 'sel': '.layout'}, (1366, 2400), None),
    ('cli-mensajes', {'u': 'k2', 'r': '#/ot/OT-2026-0136', 'tab': 'mensajes', 'sel': '.cols > .panel', 'pad': '6'}, (1366, 3200), None),
]


def edge(args):
    perfil = tempfile.mkdtemp(prefix='edge-manual-')
    try:
        r = subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--user-data-dir=' + perfil] + args,
                           capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=120)
        return r.stdout
    finally:
        shutil.rmtree(perfil, ignore_errors=True)


def url_captura(params):
    q = '&'.join(k + '=' + quote(v, safe='') for k, v in params.items())
    return (AQUI / 'captura.html').as_uri() + ('?' + q if q else '')


def capturar(nombre, params, ventana, maxh):
    url = url_captura(params)
    w, h = ventana
    m = re.search(r'<div id="rect" hidden="">RECT:([^<]*)</div>', edge(['--window-size=%d,%d' % (w, h), '--dump-dom', url]))
    rect = m.group(1) if m else 'none'
    tmp = Path(tempfile.gettempdir()) / ('manual-' + nombre + '.png')
    edge(['--window-size=%d,%d' % (w, h), '--force-device-scale-factor=%s' % ESCALA, '--screenshot=' + str(tmp), url])
    img = Image.open(tmp).convert('RGB')
    if rect != 'none':
        x, y, rw, rh = [float(v) for v in rect.split(',')]
        if maxh:
            rh = min(rh, maxh)
        img = img.crop(tuple(round(v * ESCALA) for v in (x, y, x + rw, y + rh)))
    img.save(IMG / (nombre + '.jpg'), quality=88, optimize=True)
    tmp.unlink(missing_ok=True)
    print('  %-16s %dx%d' % (nombre, img.width, img.height))


def imprimir_pdf():
    edge(['--no-pdf-header-footer', '--print-to-pdf=' + str(PDF), (MANUAL / 'manual.html').as_uri()])


def solo_letras(t):
    return re.sub(r'\s+', '', t)


def numerar_indice():
    """Busca en el PDF la página de cada título y la guarda en paginas.js para el índice."""
    html = (MANUAL / 'manual.html').read_text(encoding='utf-8')
    titulos = re.findall(r'<h[12] id="(c[\d-]+)">([^<]+)</h[12]>', html)
    paginas = [solo_letras(p.extract_text() or '') for p in PdfReader(str(PDF)).pages]
    inicio = next(i for i, t in enumerate(paginas) if 'FIN-DEL-INDICE' in t) + 1
    res = {}
    for ident, texto in titulos:
        buscado = solo_letras(texto.replace('&amp;', '&'))
        res[ident] = next((i + 1 for i in range(inicio, len(paginas)) if buscado in paginas[i]), '')
    faltan = [i for i, n in res.items() if not n]
    if faltan:
        print('Títulos no encontrados en el PDF:', faltan)
    (MANUAL / 'paginas.js').write_text('window.PAGINAS = ' + repr(res).replace("'", '"') + ';\n', encoding='utf-8')
    return res


def generar_pdf():
    (MANUAL / 'paginas.js').write_text('window.PAGINAS = {};\n', encoding='utf-8')
    imprimir_pdf()
    antes = numerar_indice()
    imprimir_pdf()
    despues = numerar_indice()
    if antes != despues:  # el índice con números cambió la paginación: una pasada más
        imprimir_pdf()
        numerar_indice()
    print('PDF:', PDF, '(%d páginas, %d KB)' % (len(PdfReader(str(PDF)).pages), PDF.stat().st_size // 1024))


if __name__ == '__main__':
    if not EDGE:
        sys.exit('No se encontró Microsoft Edge.')
    if '--solo-pdf' not in sys.argv:
        IMG.mkdir(exist_ok=True)
        print('Capturas:')
        for c in CAPTURAS:
            capturar(*c)
    generar_pdf()
