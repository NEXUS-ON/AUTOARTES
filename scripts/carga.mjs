// Solo usa un servidor local propio y una base efímera. No recibe URL externa.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

const n = 300
const data = await mkdtemp(resolve(tmpdir(),'auto-artes-carga-'))
const origin = 'https://prueba.example'
const password = () => randomBytes(22).toString('hex')
const initial = password()
const server = spawn(process.execPath,['server.mjs'],{ env:{
  PATH:process.env.PATH, HOST:'127.0.0.1', PORT:'0', PUBLIC_ORIGIN:origin, RATE_MODE:'manual',
  DATA_DIR:data, DATA_KEY:randomBytes(32).toString('base64'), ADMIN_PASSWORD:initial
}, stdio:['ignore','pipe','inherit'] })
const end = once(server,'exit')
const counts = {}
let active = 0, peak = 0
const start = () => performance.now()
function summary(key,t) {
  const values = counts[key].sort((a,b)=>a-b)
  const p = i => Math.round(values[Math.ceil(values.length*i)-1])
  const duration = (start()-t)/1000
  console.log(JSON.stringify({etapa:key,peticiones:values.length,segundos:+duration.toFixed(2),simultaneas:peak,porSegundo:Math.round(values.length/duration),mediana_ms:p(.5),p95_ms:p(.95),p99_ms:p(.99),max_ms:p(1)}))
  peak = 0
}
try {
  const line = await Promise.race([once(server.stdout,'data').then(([v])=>String(v)),end.then(()=>{throw Error('Error al iniciar el proceso')})])
  const base = 'http://127.0.0.1:' + line.match(/puerto (\d+)/)[1]
  function client() {
    let cookie
    return async (path, body, stage) => {
      const t = start()
      const headers = {Origin:origin, 'Content-Type':'application/json', 'Accept-Encoding':'gzip'}
      if (cookie) headers.Cookie = cookie
      if (stage) peak = Math.max(peak,++active)
      try {
        const response = await fetch(base + path,{ headers,method:body?'POST':'GET',body:body && JSON.stringify(body),signal:AbortSignal.timeout(90000) })
        const payload = path.startsWith('/api/') ? await response.json() : await response.text()
        assert.equal(response.status,200,path + ' HTTP ' + response.status + ' ' + (payload.error||''))
        if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
        if (stage) (counts[stage] ??= []).push(start()-t)
        return payload
      } finally { if (stage) active-- }
    }
  }
  const admin = client()
  const login = (api,username,password,phase) => api('/api/login',{username,password,accepted:true,version:'1.2'},phase)
  await login(admin,'admin',initial)
  await admin('/api/settings/rate',{rate:'100,125',source:'Prueba local'})
  const people = Array.from({length:n},(_,i)=>({ username:'prueba'+i, name:'Operador '+i,role:i%10===0?'admin':i%2?'ventas':'caja',password:password(),api:client() }))
  for(let i=0;i<n;i+=4) await Promise.all(people.slice(i,i+4).map(({api,...account})=>admin('/api/settings/users',account)))
  const sale = i => ({requestId:randomUUID(),customer:'Ejemplo '+i,note:'Revisión de prueba',lines:[{sku:'AH-CER-035',quantity:1,unitUsd:'120'}]})
  const payment = orderId => ({requestId:randomUUID(),orderId,method:'Efectivo',amount:'10',currency:'USD'})
  const expense = i => ({requestId:randomUUID(),kind:i%2?'Compra':'Gasto',concept:'Prueba '+i,method:'Transferencia',currency:'VES',amount:'550'})
  const ids = []
  for(let i=0;i<200;i++){
    const order = await admin('/api/orders',sale(i))
    ids.push(order.id)
    await admin('/api/payments',payment(order.id))
    await admin('/api/expenses',expense(i))
  }
  console.log('300 cuentas de prueba y 600 operaciones listas.')
  let t = start()
  await Promise.all(people.map(async ({api,username,password})=>{
    const v = await login(api,username,password,'ingreso')
    assert.equal(v.user.username,username)
  }))
  summary('ingreso',t)
  const routes = {
    ventas:['/','/catalog-data.json','/panel.html','/api/meta','/api/session','/api/content','/api/orders','/api/orders'],
    caja:['/','/catalog-data.json','/panel.html','/api/meta','/api/session','/api/content','/api/orders','/api/ledger','/api/ledger','/api/orders','/api/ledger','/api/ledger'],
    admin:['/','/catalog-data.json','/panel.html','/api/meta','/api/session','/api/content','/api/orders','/api/ledger','/api/orders','/api/ledger','/api/orders','/api/ledger','/api/ledger','/api/settings','/api/settings/rate','/api/settings']
  }
  async function tour({api,username,role},i) {
    for(let round=0;round<3;round++) {
      for(const path of routes[role]){
        const v = await api(path,undefined,'navegacion')
        if (path === '/api/session') assert.equal(v.user.username,username)
        if (path === '/api/orders') {
          assert.equal(v.orders.length,200)
          assert.equal('customer' in v.orders[0],role !== 'caja')
          assert.equal(v.orders[0].due,11000)
        }
        if (path === '/api/ledger') assert.equal(v.expenses.length,200)
        if (path === '/api/settings') assert.equal(v.users.length,301)
        await pause(120+(i*19+round*37)%140)
      }
    }
  }
  t = start()
  await Promise.all(people.map(tour))
  summary('navegacion',t)
  t = start()
  await Promise.all(people.map(async ({api,role,username},i)=>{
    const [url,body] = role === 'ventas' ? ['/api/orders',sale(i)] : i%4===0 ? ['/api/payments',payment(ids[i/4])] : ['/api/expenses',expense(i/2+Math.floor(i/4))]
    const value = await api(url,body,'escritura')
    assert.equal(value.by.username,username)
  }))
  summary('escritura',t)
  const orders = (await admin('/api/orders')).orders
  const book = await admin('/api/ledger')
  assert.deepEqual([orders.length,book.payments.length,book.expenses.length],[350,275,275])
  assert.equal(orders.filter(o=>o.received===2000).length,75)
  console.log('Correcto. 300 sesiones, 900 operaciones finales. Sin errores HTTP ni diferencias en los saldos verificados.')
} finally {
  server.kill()
  await end
  await rm(data,{recursive:true,force:true})
}
