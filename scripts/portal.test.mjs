import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { caracasDate, validBusinessDate } from '../public/business.js'

async function start(t, isDemo) {
  const data = await mkdtemp(resolve(tmpdir(), 'auto-artes-test-'))
  const env = {
    PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '0',
    DATA_DIR: data, DATA_KEY: randomBytes(32).toString('base64'),
    PUBLIC_ORIGIN: isDemo ? '' : 'https://auto-artes.example',
    ADMIN_PASSWORD: 'Inicial-de-verificacion-2026'
  }
  const server = spawn(process.execPath,['server.mjs',...(isDemo ? ['--demo'] : [])], { env })
  const output = once(server.stdout,'data')
  const exited = once(server,'exit')
  t.after(async () => { server.kill(); await exited; await rm(data,{ recursive:true, force:true }) })
  const line = await Promise.race([output.then(items => String(items[0])), exited.then(code => { throw new Error('Servidor terminó: ' + code) })])
  const origin = 'http://127.0.0.1:' + line.match(/puerto (\d+)/)[1]
  function client() {
    let cookie
    return async (path, body, expected = 200, originOverride) => {
      const headers = {}
      if (cookie) headers.Cookie = cookie
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json'
        headers.Origin = originOverride || env.PUBLIC_ORIGIN || origin
      }
      const response = await fetch(origin + '/api/' + path,{ headers, ...(body !== undefined ? { method:'POST', body:JSON.stringify(body) } : {}) })
      const data = await response.json()
      assert.equal(response.status,expected,JSON.stringify(data))
      const marker = response.headers.get('set-cookie')
      if (marker) cookie = marker.split(';')[0]
      return { data, marker }
    }
  }
  return { client, data, origin, password:env.ADMIN_PASSWORD }
}
const login = (api, username, password, expected) => api('login',{ username,password,accepted:true,version:'1.2' },expected)
const request = body => ({ ...body, requestId:randomUUID() })

test('roles, pedidos, notas, pagos, compras, moneda histórica, reintentos y cifrado', async t => {
  const { client, data, origin } = await start(t,true)
  const guest = client()
  const admin = client()
  const sales = client()
  const cash = client()
  await guest('orders',undefined,401)
  const meta = (await guest('meta')).data
  assert.equal(meta.rate.value,1000000)
  assert.equal(meta.rate.by,undefined)
  assert.equal((await admin('meta')).data.legalVersion,'1.2')
  await guest('login',{ username:'admin',password:'incorrecta',accepted:true,version:'1.2' },401)
  const session = await login(admin,'admin','ArtesAdmin2026!')
  assert.match(session.marker,/HttpOnly; SameSite=Strict/)
  await login(sales,'ventas','ArtesVentas2026!')
  await login(cash,'caja','ArtesCaja2026!')
  await sales('settings',undefined,403)
  await cash('orders',{},403)
  await sales('payments',{},403)
  await sales('ledger',undefined,403)
  const legacy = (await sales('orders')).data.orders[0]
  assert.equal(legacy.operatedOn,caracasDate(legacy.at))
  await guest('login',{},403,'https://tercero.example')
  await admin('settings/rate',{ rate:'130,25', source:'Referencia de prueba' })
  const payload = request({
    operatedOn:'2026-03-09', customer:'CLIENTE-SECRETO-Q7F0', vehicle:'VEHICULO-SECRETO-Q7F0', note:'NOTA-PRIVADA-Q7F0',
    lines:[{ sku:'AH-CER-035',quantity:1,unitUsd:'120' },{ sku:'AC-SOP-001',quantity:2,unitUsd:'22.50' }]
  })
  const order = (await sales('orders',payload)).data
  assert.equal(order.operatedOn,'2026-03-09')
  assert.equal(order.usd,16500)
  await sales('orders',{ ...payload, requestId:randomUUID(), operatedOn:'2026-02-29' },400)
  assert.equal(order.ves,2149125)
  assert.equal((await sales('orders',payload)).data.id,order.id)
  await sales('orders/' + order.id + '/note',request({ note:'ENTREGA-PRIVADA-Q7F0' }))
  await sales('orders/' + order.id + '/status',{ status:'Entregado' })
  const restricted = (await cash('orders')).data.orders.find(row => row.id === order.id)
  assert.equal(restricted.status,'Entregado')
  assert.equal(restricted.operatedOn,'2026-03-09')
  assert.equal(restricted.notes,undefined)
  assert.equal(restricted.customer,undefined)
  assert.equal(restricted.vehicle,undefined)
  const paymentData = request({ orderId:order.id,method:'Pago móvil',reference:'PAGO-REF-Q7F0',operatedOn:'2026-03-10',currency:'VES',amount:'13025' })
  const payment = (await cash('payments',paymentData)).data
  assert.equal(payment.usd,10000)
  assert.equal(payment.amount,1302500)
  assert.equal(payment.operatedOn,'2026-03-10')
  assert.equal(payment.by.username,'caja')
  assert.equal((await cash('payments',paymentData)).data.id,payment.id)
  await cash('payments',request({ orderId:order.id,method:'Efectivo',currency:'USD',amount:'66' }),409)
  const purchase = (await cash('expenses',request({ kind:'Compra',operatedOn:'2026-03-12',sku:'IL-LED-H07',supplier:'PROVEEDOR-PRIVADO-Q7F0',concept:'Repuesto demo',method:'Transferencia',currency:'USD',amount:'42.50' }))).data
  assert.equal(purchase.by.name,'Camila Ruiz')
  assert.equal(purchase.ves,553563)
  assert.equal(purchase.operatedOn,'2026-03-12')
  const ledger = (await cash('ledger')).data
  assert.equal(ledger.expenses.find(row => row.id === purchase.id).operatedOn,'2026-03-12')
  assert.equal(ledger.payments.find(row => row.id === payment.id).operatedOn,'2026-03-10')
  await admin('settings/rate',{ rate:'140',source:'Nueva referencia' })
  const updated = (await sales('orders')).data.orders.find(row => row.id === order.id)
  assert.equal(updated.rate,1302500)
  assert.equal(updated.due,6500)
  assert.equal(updated.notes.length,2)
  await admin('settings/github',{ repo:'https://otro.example/a' },400)
  await admin('settings/github',{ repo:'Venejugosserver/NEXUS' })
  await admin('settings/github/token',{ token:'github_pat_FictionalAutoArtesTest_2026' },409)
  assert.equal((await admin('settings')).data.repo,'Venejugosserver/NEXUS')
  await admin('settings/users',{ username:'ventas-b',name:'Cuenta de prueba B',role:'ventas',password:'Cuenta-de-pruebas-2026' })
  const second = client()
  await login(second,'ventas-b','Cuenta-de-pruebas-2026')
  await admin('settings/users/update',{ username:'ventas-b',enabled:false })
  await second('orders',undefined,401)
  const contents = Buffer.concat(await Promise.all(['portal.sqlite','portal.sqlite-wal'].map(file => readFile(resolve(data,file)))))
  for (const secret of ['CLIENTE-SECRETO-Q7F0','ENTREGA-PRIVADA-Q7F0','PAGO-REF-Q7F0','PROVEEDOR-PRIVADO-Q7F0','ArtesAdmin2026!']) {
    assert.equal(contents.includes(Buffer.from(secret)),false,secret)
  }
  assert.equal((await fetch(origin + '/data/demo/portal.sqlite')).status,404)
  await sales('logout',{})
  await sales('orders',undefined,401)
})

test('modo operativo: cuentas de ejemplo ausentes, origen HTTPS y cookie segura', async t => {
  const { client, password } = await start(t,false)
  const admin = client()
  const meta = (await admin('meta')).data
  assert.equal(meta.demo,false)
  assert.equal(meta.rate,null)
  assert.deepEqual(meta.demoUsers,[])
  const session = await login(admin,'admin',password)
  assert.match(session.marker,/^__Host-auto_artes=.*HttpOnly; SameSite=Strict; Secure/)
  await login(admin,'ventas','ArtesVentas2026!',401)
  await admin('settings/rate',{ rate:'130.25',source:'Referencia de prueba' },403,'https://otra.example')
})

test('la fecha de operación respeta el calendario y la zona de Caracas', () => {
  assert.equal(caracasDate('2026-01-03T02:45:00Z'),'2026-01-02')
  assert.equal(validBusinessDate('2028-02-29'),true)
  assert.equal(validBusinessDate('2026-02-29'),false)
  assert.equal(validBusinessDate('2026-13-01'),false)
})


test('credencial GitHub cifrada y accesible solo para configuración administrativa', async t => {
  const { client, password, data } = await start(t,false)
  const admin = client()
  const guest = client()
  const sales = client()
  const token = 'github_pat_FictionalAutoArtesTest_Only_2026'
  await guest('settings/github/token',{ token },401)
  await login(admin,'admin',password)
  await admin('settings/users',{ username:'ventas-test', name:'Ventas de prueba', role:'ventas', password:'Cuenta-de-pruebas-2026' })
  await login(sales,'ventas-test','Cuenta-de-pruebas-2026')
  await sales('settings/github/token',{ token },403)
  await admin('settings/github/token',{ token:'' },400)
  await admin('settings/github/token',{ token:'https://example.test/invalid-token' },400)
  await admin('settings/github',{ repo:'Venejugosserver/NEXUS' })
  assert.deepEqual((await admin('settings/github/token',{ token })).data,{ githubTokenSource:'panel' })
  const setup = (await admin('settings')).data
  assert.equal(setup.githubTokenSource,'panel')
  assert.equal(setup.repo,'Venejugosserver/NEXUS')
  assert.equal(JSON.stringify(setup).includes(token),false)
  assert.equal(JSON.stringify((await guest('meta')).data).includes(token),false)
  const contents = Buffer.concat(await Promise.all(['portal.sqlite','portal.sqlite-wal'].map(file => readFile(resolve(data,file)))))
  assert.equal(contents.includes(Buffer.from(token)),false)
  assert.deepEqual((await admin('settings/github/token',{ remove:true })).data,{ githubTokenSource:null })
  assert.equal((await admin('settings')).data.githubTokenSource,null)
})
