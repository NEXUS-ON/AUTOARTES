// El generador integra las funciones compartidas, los recursos y la plantilla del catálogo.
const enc = new TextEncoder()
const dec = new TextDecoder()
const bytes = s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
function base64(b) {
  let s=''
  for(let i=0;i<b.length;i+=16000) s+=String.fromCharCode(...b.subarray(i,i+16000))
  return btoa(s)
}
async function hash(value) {return base64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))))}
const checkKey = async (pass,verifier)=>{
  const [salt,wanted]=verifier.split('.')
  const k=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveBits'])
  const real=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:100000},k,256))
  const ref=bytes(wanted)
  let diff=real.length^ref.length
  for(let i=0;i<real.length;i++) diff|=real[i]^ref[i]
  return diff===0
}
async function vault(env) {
  const key=await crypto.subtle.importKey('raw',bytes(env.PORTAL_KEY),'AES-GCM',false,['encrypt','decrypt'])
  const sql=(q,...params)=>env.DB.prepare(q).bind(...params)
  const aad=(kind,id,iv)=>({name:'AES-GCM',iv,additionalData:enc.encode(kind+':'+id)})
  async function seal(kind,id,value) {
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const data=await crypto.subtle.encrypt(aad(kind,id,iv),key,enc.encode(JSON.stringify(value)))
    return base64(iv)+'.'+base64(new Uint8Array(data))
  }
  async function open(row) {
    if(!row)return null
    const [iv,body]=row.payload.split('.')
    const plain=await crypto.subtle.decrypt(aad(row.kind,row.id,bytes(iv)),key,bytes(body))
    return JSON.parse(dec.decode(plain))
  }
  const lookup=(kind,id)=>sql('SELECT * FROM portal_vault WHERE kind=? AND id=?',kind,id).first()
  const read=async (kind,id)=>open(await lookup(kind,id))
  async function list(kind,parent) {
    const rows=await (parent ? sql('SELECT * FROM portal_vault WHERE kind=? AND parent=?',kind,parent) : sql('SELECT * FROM portal_vault WHERE kind=? ORDER BY rowid DESC',kind)).all()
    return Promise.all(rows.results.map(open))
  }
  async function put(kind,id,data,version) {
    const packed=await seal(kind,id,data)
    if(version==null) return sql('INSERT INTO portal_vault(kind,id,payload) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload, version=version+1',kind,id,packed).run()
    const result=await (version ? sql('UPDATE portal_vault SET payload=?,version=version+1 WHERE kind=? AND id=? AND version=?',packed,kind,id,version) : sql('INSERT OR IGNORE INTO portal_vault(kind,id,payload) VALUES(?,?,?)',kind,id,packed)).run()
    if(result.meta.changes!==1) problem(409,'Hay una actualización más reciente. Recarga el módulo.')
  }
  return {sql,seal,open,lookup,read,list,put}
}
function json(obj,code=200,extra={}) {
  return Response.json(obj,{status:code,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...extra}})
}
const user={username:'admin',name:'Administración Auto Artes',role:'admin',enabled:true}
const demo=false
const cookie='__Host-aa_session'
const randomUUID=()=>crypto.randomUUID()
const privateFields=['customer','vehicle','notes']
const sessionCookie=(token,max)=>({'Set-Cookie':cookie+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+max})
async function sourceRate(env) {
  const sources=[officialURL]
  if(env.CXC_RATE_URL&&env.CXC_RATE_URL.startsWith('https://'))sources.unshift(env.CXC_RATE_URL)
  for(const url of sources){
    try{
      const response=await fetch(url,{headers:{Accept:'application/json','User-Agent':'Auto-Artes/1.4'},signal:AbortSignal.timeout(3200)})
      if(!response.ok){console.warn('Tasa HTTP',response.status);continue}
      return normalizeRate(await response.json())
    }catch(error){console.warn('Tasa no disponible',error.name,String(error.message).slice(0,100))}
  }
  throw Error('Tasa no disponible.')
}
async function cloud(req,env,ctx,path) {
  const {sql,read,put,open,seal,lookup,list}=await vault(env)
  const authorized = !!env.ADMIN_EMAIL && !!req.headers.get('oai-authenticated-user-id') && req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase()===env.ADMIN_EMAIL
  const now=Date.now()
  const get=req.method==='GET'
  const post=req.method==='POST'
  const token=(req.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1)
  const sid=token?await hash(token):''
  async function rateInfo(force=false) {
    const row=await lookup('settings','rate')
    const saved=await open(row)
    if(!force && saved?.mode==='manual')return {rate:saved}
    const age=saved?(now-Date.parse(saved.at)):Infinity
    if(!force && age<1800000)return {rate:saved}
    try {
      const rate={...await sourceRate(env),...stamp(force?user:{username:'auto',name:'Automático'})}
      if(saved?.mode==='auto'&&saved.date>rate.date) throw Error()
      await put('settings','rate',rate,row?.version||0)
      return {rate}
    } catch(error) {
      console.warn('Actualización de tasa',error.name,String(error.message).slice(0,120))
      if(error.status===409)return {rate:await read('settings','rate')}
      if(force && body?.sourceData) {
        const rate={...normalizeRate(body.sourceData),...stamp(user)}
        if(saved?.mode==='auto'&&saved.date>rate.date)problem(409,'La tasa publicada es anterior a la guardada.')
        await put('settings','rate',rate,row?.version||0)
        return {rate}
      }
      if(force)problem(503,'No se pudo actualizar. Se conserva la tasa anterior.')
      if(saved && saved.date>=shiftBusinessDate(caracasDate(),-7))return {rate:{...saved,stale:true},stale:true}
      return {rate:null,unavailable:true}
    }
  }
  const content=async()=>combineCatalog(catalog,(await list('post')).map(({by,at,...item})=>item))
  if(get && path==='/api/meta'){
    const {rate}=await rateInfo()
    return json({demo:false,hosted:true,authorized:!!authorized,legalVersion:'1.2',legalContact:'0424 163 8493',rate:rate?{mode:rate.mode,value:rate.value,date:rate.date,source:rate.mode==='auto'?rate.source:'Manual',stale:rate.stale}:null})
  }
  if(get && path==='/api/content') return json(await content())
  if(get && /^\/media\/[0-9a-f-]{36}$/.test(path)){
    const photo=await env.BUCKET.get(path.slice(7))
    if(!photo)problem(404,'Foto no encontrada.')
    return new Response(photo.body,{headers:{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=60'}})
  }
  const active=authorized&&sid&&await sql('SELECT id FROM portal_sessions WHERE id=? AND expires>? AND idle>?',sid,now,now).first()
  if(get && path==='/api/session')return json({user:active?user:null})
  if(!authorized)problem(403,'Inicia sesión con la cuenta propietaria.')
  if(!get&&!post)problem(405,'Método inválido.')
  let body
  if(post){
    if(req.headers.get('origin')!==new URL(req.url).origin || req.headers.get('sec-fetch-site')==='cross-site')problem(403,'Origen inválido.')
    if(!req.headers.get('content-type')?.startsWith('application/json'))problem(415,'Formato inválido.')
    const raw=await req.text()
    if(raw.length>(path==='/api/content'?710000:24000))problem(413,'Revisa el tamaño.')
    try{body=JSON.parse(raw)}catch{problem(400,'Datos inválidos.')}
    if(!body || typeof body!=='object' || Array.isArray(body)) problem(400,'Datos inválidos.')
  }
  if(post&&path==='/api/login'){
    if(body.accepted!==true||body.version!=='1.2')problem(400,'Acepta los términos vigentes.')
    const hits=await sql("INSERT INTO portal_limits(id,hits,expires) VALUES('login',1,?) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN expires<? THEN 1 ELSE hits+1 END, expires=CASE WHEN expires<? THEN excluded.expires ELSE expires END RETURNING hits",now+900000,now,now).first()
    if(hits.hits>12)problem(429,'Demasiados intentos. Espera 15 minutos.')
    if(body.username!=='admin'||typeof body.password!=='string'||body.password.length>128||!await checkKey(body.password,env.PANEL_VERIFIER))problem(401,'Usuario o contraseña incorrectos.')
    const session=randomUUID()+randomUUID()
    await env.DB.batch([sql("DELETE FROM portal_limits WHERE id='login'"),sql('DELETE FROM portal_sessions WHERE expires<? OR idle<? OR id=?',now,now,sid),sql('INSERT INTO portal_sessions VALUES(?,?,?)',await hash(session),now+28800000,now+1800000)])
    await put('settings','acceptance',{version:'1.2',...stamp(user)})
    return json({user},200,sessionCookie(session,28800))
  }
  if(!active) problem(401,'Inicia sesión.')
  if(post&&path==='/api/logout'){
    await sql('DELETE FROM portal_sessions WHERE id=?',sid).run()
    return json({ok:true},200,sessionCookie('',0))
  }
  ctx.waitUntil(sql('UPDATE portal_sessions SET idle=? WHERE id=? AND idle<?',now+1800000,sid,now+1740000).run())
  if(get&&path==='/api/settings/rate')return json(await rateInfo())
  if(post&&path==='/api/settings/rate/auto'){
    if(body.automaticOnly && (await read('settings','rate'))?.mode==='manual')return json({rate:await read('settings','rate')})
    return json(await rateInfo(true))
  }
  if(post&&path==='/api/settings/rate'){
    const date=registeredOn(body.date)
    if(date>caracasDate())problem(400,'Fecha futura.')
    const rate={date,value:rateFrom(body.rate),mode:'manual',source:string(body.source||'Manual','referencia',100),...stamp(user)}
    await put('settings','rate',rate)
    return json({rate})
  }
  if(post&&path==='/api/content'){
    const item=publication(body,catalog.categories)
    const key=item.type+':'+item.id
    const row=await lookup('post',key)
    const previous=await open(row)
    if(!body.edit&&!item.removed&&((previous&&!previous.removed)||(!previous&&item.type==='product'&&catalog.products.some(p=>p.sku===item.id))))problem(409,'El código ya existe.')
    if(!item.removed&&item.type!=='quote'){
      item.photo=previous?.photo
      if(body.image){
        const id=randomUUID()
        await env.BUCKET.put(id,bytes(normalizeImage(body.image)),{httpMetadata:{contentType:'image/jpeg'}})
        item.photo='/media/'+id
      }
      if(item.type==='work'&&!item.photo)problem(400,'Falta la imagen.')
    }
    await put('post',key,{...item,...stamp(user)},row?.version||0)
    if(previous?.photo&&previous.photo!==item.photo)await env.BUCKET.delete(previous.photo.slice(7))
    return json(await content())
  }
  if(get&&path==='/api/settings'){
    const repo=(await read('settings','repo'))?.value||''
    const has=!!await lookup('settings','token')
    return json({repo,connectionTokenSource:has?'panel':null,users:[user]})
  }
  if(post&&path==='/api/settings/connection'){
    const repo=connectionRepository(body.repo)
    await put('settings','repo',{value:repo,...stamp(user)})
    return json({repo})
  }
  if(post&&path==='/api/settings/connection/token'){
    if(body.remove===true)await sql("DELETE FROM portal_vault WHERE kind='settings' AND id='token'").run()
    else await put('settings','token',{value:connectionTokenFrom(body.token),...stamp(user)})
    return json({connectionTokenSource:body.remove===true?null:'panel'})
  }
  if(post&&path==='/api/settings/connection/check'){
    const repo=(await read('settings','repo'))?.value
    const saved=await read('settings','token')
    if(!saved)problem(409,'Guarda un token primero.')
    return json(await connectionStatus(repo,env.REPOSITORY_API_ORIGIN,saved.value))
  }
  if(get&&path==='/api/ledger')return json({expenses:await list('expense'),payments:await list('payment')})
  const totals=rows=>{
    const counted=new Map()
    for(const row of rows)counted.set(row.orderId,(counted.get(row.orderId)||0)+row.usd)
    return counted
  }
  if(get&&path==='/api/orders'){
    const amounts=totals(await list('payment'))
    return json({orders:(await list('order')).map(v=>publicOrder(v,amounts,user))})
  }
  const match=path.match(/^\/api\/orders\/([a-f0-9-]{36})\/(note|status)$/)
  if(post&&match){
    const row=await lookup('order',match[1])
    const order=await open(row)
    if(!order)problem(404,'Pedido no encontrado.')
    if(match[2]==='note'){
      const id=selectRequestId(body.requestId)
      if(!order.notes.some(n=>n.id===id))order.notes.push({id,text:string(body.note,'nota',1200),...stamp(user)})
    }else{
      order.status=select(body.status,states,'estado')
      order.statusChange=stamp(user)
    }
    await put('order',order.id,order,row.version)
    return json(publicOrder(order,totals(await list('payment',order.id)),user))
  }
  if(post&&['/api/orders','/api/expenses','/api/payments'].includes(path)){
    const id=selectRequestId(body.requestId)
    const kind=path.slice(5,-1)
    const prev=await read(kind,id)
    if(prev)return json(prev)
    const {rate}=await rateInfo()
    if(!rate||rate.value!==body.expectedRate)problem(409,'Cambió la tasa. Revisa el importe y guarda de nuevo.')
    const bySku=new Map((await content()).products.map(p=>[p.sku,p]))
    let result
    if(kind==='order') result=orderFrom(body,user,id,bySku,rate.value)
    else {
      const amounts=money(body,rate.value)
      const common={id,method:select(body.method,methods,'medio'),operatedOn:registeredOn(body.operatedOn),...amounts,...stamp(user)}
      if(kind==='expense'){
        const sku=string(body.sku,'SKU',32,true)
        if(sku&&!bySku.has(sku))problem(400,'SKU no válido.')
        result={...common,sku,kind:select(body.kind,['Compra','Gasto'],'tipo'),concept:string(body.concept,'concepto',120),supplier:string(body.supplier,'proveedor',100,true)}
      }else{
        const parent=string(body.orderId,'pedido',36)
        const order=await read('order',parent)
        if(!order)problem(404,'Pedido no encontrado.')
        const payments=await list('payment',parent)
        if(balances(order,totals(payments)).due<amounts.usd)problem(409,'El cobro supera el saldo.')
        result={...common,orderId:parent,reference:string(body.reference,'referencia',80,true)}
        const inserted=await sql("INSERT OR IGNORE INTO portal_vault(kind,id,parent,payload) SELECT 'payment',?,?,? WHERE (SELECT COUNT(*) FROM portal_vault WHERE kind='payment' AND parent=?)=?",id,parent,await seal(kind,id,result),parent,payments.length).run()
        if(!inserted.meta.changes)problem(409,'El saldo cambió. Comprueba los cobros antes de repetir.')
        return json(result)
      }
    }
    await put(kind,id,result,0)
    return json(result)
  }
  problem(404,'Ruta no disponible.')
}
export default {
  async fetch(req,env,ctx){
    try{
      const path=new URL(req.url).pathname
      if(path.startsWith('/api/')||path.startsWith('/media/'))return await cloud(req,env,ctx,path)
      const resource=files[path==='/'?'/index.html':path]
      if(!resource || !['HEAD','GET'].includes(req.method))return new Response('Página no encontrada.',{status:404})
      const [type,data]=resource
      const headers={'Content-Type':type,'Cache-Control':path.startsWith('/assets/')?'public, max-age=3600':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; connect-src 'self' https://ve.dolarapi.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}
      return new Response(req.method==='HEAD'?null:bytes(data),{headers})
    }catch(error){return json({error:error.status?error.message:'No se pudo completar la solicitud.'},error.status||500)}
  }
}
