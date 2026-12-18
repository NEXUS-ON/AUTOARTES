from pathlib import Path
import base64,json,re,mimetypes,sys,shutil
cloud=Path(__file__).resolve().parent
src=cloud.parent
dest=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else cloud/'compilado'
output=dest/'dist'/'server'
output.mkdir(exist_ok=True,parents=True)
files={}
for f in list((src/'clientes').rglob('*'))+[src/'public'/item for item in ['panel.html','panel.js','ops.js','records.js','demo-records.js','publication.js','editor.js']]:
 if f.is_file():
  file='/'+str(f.relative_to(src/f.relative_to(src).parts[0]))
  mime=mimetypes.guess_type(f.name)[0] or 'application/octet-stream'
  raw=f.read_bytes()
  if file=='/panel.js':
   txt=raw.decode()
   txt=txt[:txt.index('  const forceSample')] + """  metadata = await api('meta')
  Object.assign(catalog,await api('content'))
  await setupOperations({catalog,meta:metadata,onMeta:value=>{metadata=value}})
} catch {
  root.innerHTML='<div class="ops-surface">No se pudo abrir el panel. <a class="button button-outline" href="panel.html">Reintentar</a></div>'
  root.setAttribute('aria-busy','false')
}
"""
   raw=txt[txt.index('import { setupOperations'):].encode()
  if file=='/demo-records.js': continue
  files[file]=[mime,base64.b64encode(raw).decode()]
server=(src/'server.mjs').read_text()
def extract(a,b):
 return server[server.index(a):server.index(b,server.index(a))]
common=extract('const methods =','const usersInDemo')+extract('function problem(', 'function usernameFrom')+extract('const stamp =','const currentRate =')+extract('function balances(', "if (!read('settings', 'identity'))")
common+=extract('function orderFrom','function connectionToken()').replace('orderFrom(body, user, id)','orderFrom(body, user, id, bySku, rate)').replace('  const rate = demandRate(body)','')
common+=extract('function connectionTokenFrom','function createOnce').replace('connectionStatus(repo)','connectionStatus(repo,serviceOrigin,token)').replace('  const token = connectionToken().value','')
common+=extract('function selectRequestId','async function api')
for name in ['business','exchange','publication']:
 common+=re.sub('^import .*\n','',(src/'public'/(name+'.js')).read_text(),flags=re.M).replace('export ','')+'\n'
common+='const catalog = '+(src/'public/catalog-data.json').read_text()+'\n'
code=common+(cloud/'worker.js').read_text()+'\nconst files='+json.dumps(files,separators=(',',':'))+'\n'
(output/'index.js').write_text(code)
shutil.copytree(cloud/'drizzle',dest/'drizzle',dirs_exist_ok=True)
if (dest/'.openai/hosting.json').exists():
 shutil.copytree(dest/'.openai',dest/'dist/.openai',dirs_exist_ok=True)
print(len(code),'bytes')
