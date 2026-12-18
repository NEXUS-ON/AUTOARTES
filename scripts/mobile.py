"""Prueba aislada con Chromium y Playwright. No se conecta a un sitio externo."""
import os, mimetypes, shutil
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
root = Path(__file__).resolve().parents[1]
screens = [(320,568),(320,640),(340,640),(350,680),(360,640),(360,720),(360,740),(360,760),(360,780),(375,667),(375,812),(384,800),(390,844),(393,852),(400,800),(412,869),(414,896),(420,900),(428,926),(430,932),(440,956),(450,960),(480,960)]
matrix = screens+[(h,w) for w,h in screens]
quick = os.getenv('QUICK')
if quick: matrix = [(320,568),(360,740),(390,844),(568,320),(667,375),(768,390),(844,390),(896,414)]
shots = os.getenv('CAPTURES')
def route(r):
    path = urlparse(r.request.url).path.lstrip('/')
    if path == 'api/meta':
        r.fulfill(json={'demo':True,'demoUsers':[],'rate':None,'legalVersion':'1.2'})
    elif path == 'api/content':
        r.fulfill(status=404,json={})
    elif path =='api/session':
        r.fulfill(json={'user':None})
    else:
        f = root / path
        if not f.is_file(): raise RuntimeError(f)
        r.fulfill(path=f,content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
def trigger(selector):
    page.locator(selector).first.evaluate('node=>node.click()')
def settle():
    page.evaluate('document.fonts.ready')
def check(name):
    global checks
    settle()
    for w,h in matrix:
        page.set_viewport_size(dict(width=w,height=h))
        report=page.evaluate("""() => {
            const out = []
            const width=document.documentElement.clientWidth
            if (document.documentElement.scrollWidth>width+1) out.push('página '+document.documentElement.scrollWidth)
            for(const node of document.querySelectorAll('h1,h2,h3,h4,.head nav,.head nav a,.head-tools,button:not(.skip),.button,.category-name,input:not([type=hidden]),textarea,select,.field,.price,.metric,.ledger-account,dialog[open],.brand-modes,.work-caption,.table-shell,.work-choices span,.product,.period-filters')) {
              const b=node.getBoundingClientRect()
              if(b.width<3 || b.height<3 || (node.closest('details:not([open])')&&!node.closest('summary')))continue
              if(b.left< -2 || b.right>width+2 || (node.clientWidth>0 && node.scrollWidth>node.clientWidth+2 && !node.matches('input,textarea,select')))out.push((node.id||node.className||node.nodeName)+' '+Math.round(b.left)+'..'+Math.round(b.right)+' inner '+node.scrollWidth+'/'+node.clientWidth)
            }
            const nav=document.querySelector('.head nav')?.getBoundingClientRect(), act=document.querySelector('.staff')?.getBoundingClientRect()
            if(nav&&act&&nav.right>act.left+1&&nav.bottom>act.top&&nav.top<act.bottom)out.push('barra solapada')
            const logo=document.querySelector('header .lockup')?.getBoundingClientRect(),theme=document.querySelector('.theme-switch')?.getBoundingClientRect()
            if(logo&&theme&&logo.right>theme.left)out.push('logo solapado')
            return out
        }""")
        checks+=1
        if report: failures.append((name,w,report[:4]))
        if shots and w in [320,390,667] and name in ('inicio','registro','pedidos','cliente','connection','compras'):
            if name in ('registro','pedidos','connection','compras'):
                page.evaluate('document.querySelector(".ledger-layout").scrollIntoView({behavior:"instant"})')
            page.screenshot(path=f'{shots}/{name}-{w}.png')
    page.set_viewport_size({'width':390,'height':844})
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which("chromium") or None)
    ctx=browser.new_context(is_mobile=True,has_touch=True,locale='es-VE',reduced_motion='reduce')
    ctx.route('**/*',route)
    checks=0
    failures=[]
    errors=[]
    page=ctx.new_page()
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.set_default_timeout(4000)
    for directory in ['public','clientes']:
        if not (root/directory/'index.html').is_file(): continue
        page.goto('https://auto-artes.test/'+directory+'/index.html')
        page.locator('.product').first.wait_for()
        check('inicio' if directory=='public' else 'cliente')
        trigger('[value=light]')
        trigger('#slide-next')
        trigger('[data-work-next]')
        trigger('.product button')
        check(directory+'-detalle')
        trigger('#dialog button')
        trigger('[value=dark]')
    page.goto('https://auto-artes.test/public/panel.html')
    page.locator('#ops-login').wait_for()
    check('acceso')
    page.goto('https://auto-artes.test/public/panel.html?muestra=1')
    page.locator('#journal-list').wait_for()
    check('registro')
    trigger('[data-journal-sale]')
    check('detalle de venta')
    trigger('#dialog button')
    for section in ['pedidos','compras','cobros','gastos','rate','product','work','quote','connection']:
        trigger('[data-panel='+section+']')
        page.locator('.ops-content .panel-title').wait_for()
        page.evaluate("document.querySelectorAll('details').forEach(el=>el.open=true)")
        if section=='product':trigger('#new-entry')
        if section=='pedidos':
            trigger('#add-line')
            page.select_option('select[name=sku]','AH-CER-035') if page.locator('select[name=sku]').count()==1 else page.locator('select[name=sku]').first.select_option('AH-CER-035')
        if section=='compras': trigger('[value=light]')
        check(section)
    browser.close()
    print(checks,'comprobaciones de diseño,',len(failures),'con desbordamiento.',len(errors),'errores JavaScript.',flush=True)
    for name in sorted(set(f[0] for f in failures)):
        group=[f for f in failures if f[0]==name]
        print(name,len(group),group[:3])
    assert not errors,errors
    assert not failures
