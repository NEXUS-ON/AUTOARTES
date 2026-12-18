import { caracasDate, shiftBusinessDate, validBusinessDate } from './business.js'

import { fetchRate,manualValue } from './exchange.js'
import { combineCatalog,publication } from './publication.js'
let rate = 1000000
const demoUser = { username:'muestra', name:'Operador de muestra', role:'admin' }
const label = { username:'taller-demo', name:'Equipo Auto Artes' }
const amountInVes = usd => Math.round(usd * rate / 10000)
const amountInUsd = ves => Math.round(ves * 10000 / rate)

export function createRecordsDemo(catalog) {
  const today = caracasDate()
  const original=structuredClone(catalog)
  const changes = new Map()
  let current={...recordsDemoMeta.rate,date:today,mode:'manual'}
  const bySku = new Map(catalog.products.map(product => [product.sku,product]))
  const processed = new Map()
  function seeded(offset) {
    const operatedOn = shiftBusinessDate(today,offset)
    return { operatedOn, at:operatedOn + 'T15:00:00Z', by:label }
  }
  function entry(operatedOn) {
    if (!validBusinessDate(operatedOn)) throw new Error('Indica una fecha de operación válida.')
    return { operatedOn, at:new Date().toISOString(), by:{ username:demoUser.username, name:demoUser.name } }
  }
  function saleLine(line) {
    const item = bySku.get(line.sku)
    const quantity = Number(line.quantity)
    const unitUsd = parseAmount(line.unitUsd)
    if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new Error('Selecciona un SKU y una cantidad válida.')
    return { sku:item.sku, category:item.category, name:item.name, quantity, unitUsd }
  }
  function parseAmount(amount) {
    const cents = Math.round(Number(String(amount).replace(',','.')) * 100)
    if (!Number.isSafeInteger(cents) || cents < 1) throw new Error('Indica un importe válido.')
    return cents
  }
  function money(body) {
    const amount = parseAmount(body.amount)
    const ves = body.currency === 'VES' ? amount : amountInVes(amount)
    const usd = body.currency === 'USD' ? amount : amountInUsd(amount)
    if (usd < 1) throw new Error('El importe equivale a menos de un centavo de dólar.')
    return { usd, ves, rate, currency:body.currency, amount }
  }
  function mockOrder(key, offset, customer, items, status) {
    const lines = items.filter(([sku]) => bySku.has(sku)).map(([sku, quantity]) => {
      const item = bySku.get(sku)
      return { sku:item.sku, category:item.category, name:item.name, quantity, unitUsd:item.cents }
    })
    const usd = lines.reduce((sum,line) => sum + line.quantity * line.unitUsd,0)
    return { id:key, customer, lines, status, notes:[], usd, ves:amountInVes(usd), rate, ...seeded(offset) }
  }
  const orders = [
    mockOrder('104ed130-demo',0,'Cliente de muestra 01',[['AH-CER-035',1],['AC-TAP-004',1]],'Listo'),
    mockOrder('103cc940-demo',-1,'Cliente de muestra 02',[['SO-SUB-010',1]],'Entregado'),
    mockOrder('102de711-demo',-3,'Cliente de muestra 03',[['IL-LED-H07',2]],'En instalación'),
    mockOrder('101ec706-demo',-5,'Cliente de muestra 04',[['AH-CAR-020',1]],'Entregado')
  ]
  const payments = [
    { id:'cobro-1', orderId:orders[0].id, method:'Pago móvil', reference:'DEMO-01', usd:8000, ves:amountInVes(8000), rate, ...seeded(0) },
    { id:'cobro-2', orderId:orders[1].id, method:'Transferencia', reference:'DEMO-02', usd:13500, ves:amountInVes(13500), rate, ...seeded(-1) }
  ]
  const expenses = [
    { id:'mov-1', kind:'Compra', concept:'Reposición de película cerámica', supplier:'Proveedor ejemplo', sku:'AH-CER-035', method:'Transferencia', usd:13000, ves:amountInVes(13000), rate, ...seeded(0) },
    { id:'mov-2', kind:'Compra', concept:'Insumos de iluminación LED', supplier:'Proveedor ejemplo', sku:'IL-LED-H07', method:'Pago móvil', usd:7800, ves:amountInVes(7800), rate, ...seeded(-2) },
    { id:'mov-3', kind:'Gasto', concept:'Materiales de limpieza del taller', supplier:'Proveedor ejemplo', sku:'', method:'Efectivo', usd:2600, ves:amountInVes(2600), rate, ...seeded(-2) }
  ]
  function summarize(order) {
    const received = payments.filter(payment => payment.orderId === order.id).reduce((sum,payment) => sum + payment.usd,0)
    return { ...order, received, due:order.usd - received }
  }
  function save(path, body) {
    const details = entry(body.operatedOn)
    const id = crypto.randomUUID()
    if (path === 'orders') {
      const customer = body.customer.trim()
      if (!customer) throw new Error('Indica un cliente de muestra.')
      const lines = body.lines.map(saleLine)
      const usd = lines.reduce((sum,line) => sum + line.quantity * line.unitUsd,0)
      const notes = body.note.trim() ? [{ id, text:body.note, ...details }] : []
      const order = { id, customer, vehicle:body.vehicle, lines, notes, status:'Pendiente', usd,ves:amountInVes(usd),rate,...details }
      orders.unshift(order)
      return summarize(order)
    }
    const value = money(body)
    if (path === 'expenses') {
      if (!body.concept.trim()) throw new Error('Indica un concepto.')
      const expense = { id, kind:body.kind, sku:body.sku, supplier:body.supplier, concept:body.concept, method:body.method, ...value, ...details }
      expenses.unshift(expense)
      return expense
    }
    const order = orders.find(item => item.id === body.orderId)
    if (!order) throw new Error('Selecciona un pedido de muestra.')
    if (value.usd > summarize(order).due) throw new Error('El cobro supera el saldo del pedido.')
    const payment = { id, orderId:order.id, reference:body.reference, method:body.method, ...value, ...details }
    payments.unshift(payment)
    return payment
  }
  return async function request(path, body) {
    if(path==='settings/rate' || path==='settings/rate/auto') {
      if(body) {
        current=path.endsWith('/auto') ? await fetchRate() : {value:manualValue(body.rate),date:body.date,mode:'manual',source:body.source||'Manual'}
        rate=current.value
      }
      return {rate:current}
    }
    if(path==='meta') return {...recordsDemoMeta,rate:current}
    if(path==='content'){
      const change=publication(body,catalog.categories)
      const key=change.type+':'+change.id
      change.photo=body.image||changes.get(key)?.photo
      changes.set(key,change)
      const next=combineCatalog(original,[...changes.values()])
      bySku.clear()
      for (const item of next.products) bySku.set(item.sku,item)
      return next
    }
    if (path === 'session') return { user:demoUser }
    if (!body && path === 'orders') return { orders:structuredClone(orders.map(summarize)) }
    if (!body && path === 'ledger') return { expenses:structuredClone(expenses), payments:structuredClone(payments) }
    if (body && ['orders','expenses','payments'].includes(path)) {
      const key = path + ':' + body.requestId
      if (!processed.has(key)) processed.set(key,save(path,body))
      return processed.get(key)
    }
    const route = path.match(/^orders\/([\w-]+)\/(note|status)$/)
    if (body && route) {
      const [,id,kind] = route
      const record = orders.find(order => order.id === id)
      if (!record) throw new Error('Pedido de muestra no encontrado.')
      if (kind === 'status') record.status = body.status
      else if (!record.notes.some(note => note.id === body.requestId)) {
        const text = body.note.trim()
        if (!text) throw new Error('Escribe una nota de entrega.')
        record.notes.push({ id:body.requestId, text, ...entry(today) })
      }
      return summarize(record)
    }
    throw new Error('Este módulo requiere el servidor del proyecto.')
  }
}

export const recordsDemoMeta = {
  demo:true, demoUsers:[], legalVersion:'1.2', legalContact:'0424 163 8493',
  rate:{ value:rate, source:'Ejemplo de demostración' }
}
