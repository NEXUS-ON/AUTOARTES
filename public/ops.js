import { api as serverRequest, escape as e, date, usd, ves, rateLabel, orderCode, showDialog, notice, option, formData, dialog } from './ui.js'
import { caracasDate, newestFirst, operationDate, operationDateLabel } from './business.js'
import { createPeriodFilter } from './records.js'

const labels = { admin:'Administración', ventas:'Ventas', caja:'Caja y compras' }
const statuses = ['Pendiente','En instalación','Listo','Entregado']
const methods = ['Efectivo','Transferencia','Pago móvil','Punto de venta','Otro']
const methodOptions = methods.map(x => option(x,x)).join('')
const errorOutput = '<span class="form-error" aria-live="polite"></span>'
const dateUser = record => e(record.by?.name || '') + '<small>Cargado ' + e(date(record.at)) + '</small>'
const dayOf = record => e(operationDateLabel(operationDate(record)))
const cash = (a,b) => '<strong>' + usd(a) + '</strong><small>' + ves(b) + '</small>'
const field = (label, input, wide = false) => '<label class="field' + (wide ? ' wide' : '') + '"><span>' + label + '</span>' + input + '</label>'
const input = (name, settings='') => '<input name="' + name + '" ' + settings + '>'
const select = (name, options, settings='required') => '<select name="' + name + '" ' + settings + '>' + options + '</select>'
const statusOptions = statuses.map(x => option(x,x)).join('')
const formButton = (label, extra='') => '<div class="form-actions"><button type="submit" class="button button-gold">' + label + '</button>' + extra + errorOutput + '</div>'
const details = (summary, content, entry = false) => '<details class="details"' + (entry ? ' data-entry' : '') + '><summary>' + summary + '</summary>' + content + '</details>'
function table(heads, rows, empty) {
  if (!rows.length) return '<p class="muted">' + empty + '</p>'
  const header = heads.map(label => '<th scope="col" role="columnheader">' + e(label) + '</th>').join('')
  const entries = rows.map(row => '<tr role="row">' + row.map((value,index) => '<td role="cell" data-label="' + e(heads[index]) + '">' + value + '</td>').join('') + '</tr>').join('')
  return '<div class="table-shell"><table role="table"><thead role="rowgroup"><tr role="row">' + header + '</tr></thead><tbody role="rowgroup">' + entries + '</tbody></table></div>'
}
const metric = (label, amount, unit = '') => '<div class="metric"><small>' + label + '</small><strong>' + amount + '</strong>' + (unit ? '<small>' + unit + '</small>' : '') + '</div>'
const moneyInput = (name, settings='required') => input(name,'inputmode="decimal" placeholder="0,00" ' + settings)
const totals = rows => rows.reduce((sum,row) => [sum[0] + row.usd,sum[1] + row.ves],[0,0])
const withCurrency = field('Moneda',select('currency',option('USD','USD · Dólar') + option('VES','VES · Bolívar'))) + field('Monto',moneyInput('amount'))

export async function setupOperations({ catalog, meta, onMeta, request = serverRequest, sample = false }) {
  const root = document.getElementById('ops-root')
  const bySku = new Map(catalog.products.map(product => [product.sku,product]))
  const skuOptions = catalog.products.map(product => option(product.sku,product.sku + ' · ' + product.name)).join('')
  let user
  const period = createPeriodFilter()
  let panel = 'registro'
  let revision = 0
  let openNewForm = false
  const operationField = () => field('Fecha de operación',input('operatedOn','required type="date" value="' + caracasDate() + '"'))

  function working(form, submit) {
    const button = form.querySelector('button[type=submit]')
    const failure = form.querySelector('.form-error')
    let requestId = crypto.randomUUID()
    form.addEventListener('input', () => { if (!button.disabled) requestId = crypto.randomUUID() })
    form.addEventListener('submit', async event => {
      event.preventDefault()
      if (button.disabled) return
      button.disabled = true
      if (failure) failure.textContent = ''
      try { await submit(formData(form), requestId) }
      catch (error) {
        if (error.status === 401 && user) {
          user = null
          if (dialog.open) dialog.close()
          renderLogin()
        } else if (failure) failure.textContent = error.message
      } finally { button.disabled = false }
    })
  }
  function perform(form, path, success, transform = body => body) {
    working(form, async (body, requestId) => {
      const result = await request(path,{ ...transform(body,form), requestId })
      await success(result)
    })
  }
  function renderLogin(extra = '') {
    revision++
    root.setAttribute('aria-busy','false')
    const demoBlock = meta.demo ? '<p class="muted">Demostración con datos ficticios. Elige un usuario de prueba:</p><div class="demo-accounts">' + meta.demoUsers.map(x => '<button type="button" class="button button-outline" data-demo="' + e(x.username) + '">' + e(labels[x.role]) + '</button>').join('') + '</div>' : ''
    root.innerHTML = '<div class="ops-surface login-layout"><div><h3>Inicia sesión</h3><p class="muted">Ingresa con la cuenta asignada a tu función.</p>' + demoBlock + '<p class="form-error">' + e(extra) + '</p></div><form id="ops-login"><div class="field-grid">' +
      field('Usuario',input('username','required autocomplete="username" maxlength="32"')) +
      field('Contraseña',input('password','type="password" required autocomplete="current-password" maxlength="128"')) +
      '<div class="field wide check"><label><input type="checkbox" name="accepted" required> Acepto los términos de uso.</label><button type="button" class="link-button" data-legal="terminos">Leer términos</button><button type="button" class="link-button" data-legal="privacidad">Consultar privacidad</button></div></div>' +
      formButton('Entrar al portal') + '</form></div>'
    const form = root.querySelector('form')
    for (const button of root.querySelectorAll('[data-demo]')) button.addEventListener('click', () => {
      const profile = meta.demoUsers.find(account => account.username === button.dataset.demo)
      form.elements.username.value = profile.username
      form.elements.password.value = profile.password
      form.elements.accepted.focus()
    })
    working(form, async body => {
      const response = await request('login',{ ...body, accepted:body.accepted === 'on', version:meta.legalVersion })
      user = response.user
      panel = 'registro'
      await render()
    })
  }
  function goTo(section, openForm = false) {
    panel = section
    openNewForm = openForm
    return render()
  }

  async function render() {
    if (!user) return renderLogin()
    const active = ++revision
    const available = [['registro','Registro por fecha'],['pedidos','Ventas y entregas']]
    if (user.role !== 'ventas') available.push(['compras','Compras'],['cobros','Cobros'],['gastos','Gastos'])
    if (user.role === 'admin') {
      if (!sample) available.push(['config','Configuración'])
      available.push(['github','GitHub'])
    }
    root.setAttribute('aria-busy','true')
    root.innerHTML = '<div class="ledger-layout"><aside class="ledger-side"><div class="ledger-identity"><span class="mark" aria-hidden="true"></span><div><strong>AUTO <em>ARTES</em></strong><small>RIF J508126700</small></div></div>' +
      '<nav class="ops-tabs" aria-label="Módulos de operaciones">' + available.map(([key,label]) => '<button type="button" data-panel="' + key + '" aria-pressed="' + (key === panel) + '">' + label + '</button>').join('') + '</nav>' +
      '<div class="ledger-account"><strong>' + e(user.name) + '</strong><small>' + labels[user.role] + (meta.demo ? ' · Muestra' : '') + '</small>' +
      (sample ? '<a class="button button-outline" href="index.html">Volver al catálogo</a>' : '<button type="button" class="button button-outline" id="logout">Cerrar sesión</button>') +
      '</div></aside><div class="ledger-main"><div class="ledger-strip"><span>PORTAL ADMINISTRATIVO</span><span>' + (meta.rate ? rateLabel(meta.rate.value) : 'Tasa pendiente') + '</span></div><div class="ops-content"><p class="muted">Cargando módulo…</p></div></div></div>'
    root.querySelector('#logout')?.addEventListener('click', async () => {
      try { await request('logout',{}); user = null; renderLogin(); notice('Sesión cerrada.') }
      catch (error) {
        if (error.status === 401) { user = null; renderLogin() }
        else notice(error.message)
      }
    })
    for (const button of root.querySelectorAll('[data-panel]')) button.addEventListener('click', () => goTo(button.dataset.panel))
    const target = root.querySelector('.ops-content')
    const requestedPanel = panel
    try {
      if (requestedPanel === 'registro') {
        const [sales, money] = await Promise.all([request('orders'),user.role === 'ventas' ? null : request('ledger')])
        if (active === revision) renderRegister(target,sales.orders,money)
      }
      if (requestedPanel === 'pedidos') {
        const { orders } = await request('orders')
        if (active === revision) renderOrders(target,orders)
      }
      if (requestedPanel === 'cobros') {
        const [{ orders }, ledger] = await Promise.all([request('orders'),request('ledger')])
        if (active === revision) renderPayments(target,orders,ledger.payments)
      }
      if (requestedPanel === 'gastos' || requestedPanel === 'compras') {
        const { expenses } = await request('ledger')
        if (active === revision) renderExpenses(target,expenses,requestedPanel === 'compras' ? 'Compra' : 'Gasto')
      }
      if (requestedPanel === 'config' || requestedPanel === 'github') {
        const settings = sample ? { repo:'Venejugosserver/NEXUS', githubTokenSource:null } : await request('settings')
        if (active === revision) {
          if (requestedPanel === 'config') renderSettings(target,settings)
          else renderGithub(target,settings)
        }
      }
      if (active === revision && openNewForm) {
        const formDetails = target.querySelector('[data-entry]')
        if (formDetails) {
          formDetails.open = true
          formDetails.querySelector('input,select')?.focus()
        }
      }
    } catch (error) {
      if (active !== revision) return
      if (error.status === 401) { user = null; renderLogin(error.message) }
      else {
        target.innerHTML = '<p class="form-error">' + e(error.message) + '</p><button type="button" class="button button-outline">Volver a intentar</button>'
        target.querySelector('button').addEventListener('click',render)
      }
    } finally {
      if (active === revision) {
        openNewForm = false
        root.setAttribute('aria-busy','false')
      }
    }
  }

  function renderRegister(target, orders, money) {
    const groups = [{ kind:'Venta', title:'Ventas registradas', rows:orders, key:'sale' }]
    if (money) groups.push(
      { kind:'Compra', title:'Compras registradas', rows:money.expenses.filter(row => row.kind === 'Compra'), key:'buy' },
      { kind:'Cobro', title:'Cobros recibidos', rows:money.payments, key:'received' },
      { kind:'Gasto', title:'Gastos registrados', rows:money.expenses.filter(row => row.kind === 'Gasto'), key:'expense' }
    )
    const actions = (user.role !== 'caja' ? '<button type="button" class="button button-gold" data-quick="pedidos">+ Nueva venta</button>' : '') +
      (money ? '<button type="button" class="button button-outline" data-quick="compras">+ Nueva compra</button>' : '')
    target.innerHTML = '<div class="record-toolbar"><div><h3 class="panel-title">Registro por fecha</h3>' +
      '<p class="muted">' + (sample ? 'Datos ficticios. Los cambios se borran al recargar.' : 'Consulta los importes y responsables de cada operación.') + '</p></div><div class="button-row">' + actions + '</div></div>' +
      period.controls() + '<div id="journal-metrics" class="metrics ledger-metrics"></div>' +
      '<div class="journal-frame"><div class="journal-heading"><div><h4>Movimientos</h4><p id="journal-count" class="muted" aria-live="polite"></p></div>' +
      field('Tipo de movimiento',select('movement-kind',option('','Todos los movimientos') + groups.map(group => option(group.kind,group.title)).join(''),'')) +
      '</div><div id="journal-list"></div></div>'
    const kind = target.querySelector('[name=movement-kind]')
    const list = target.querySelector('#journal-list')
    const metrics = target.querySelector('#journal-metrics')
    function update() {
      const filtered = groups.map(group => ({ ...group, rows:period.select(group.rows) }))
      metrics.innerHTML = filtered.map(group => {
        const [amount, bolivars] = totals(group.rows)
        return '<article class="ledger-total ' + group.key + '"><span>' + group.title + '</span><strong>' + usd(amount) + '</strong><small>' + ves(bolivars) + '</small></article>'
      }).join('')
      const rows = filtered.filter(group => !kind.value || kind.value === group.kind).flatMap(group => group.rows.map(row => ({ ...row, journalKind:group.kind, journalKey:group.key }))).sort(newestFirst)
      target.querySelector('#journal-count').textContent = rows.length + (rows.length === 1 ? ' movimiento' : ' movimientos') + ' · ' + period.label()
      list.innerHTML = table(['Fecha','Tipo','Concepto / SKU','Responsable','Importe'],rows.map(row => {
        const label = row.journalKind === 'Venta' ? '<button type="button" class="table-button" data-journal-sale="' + e(row.id) + '">' + orderCode(row.id) + '</button>' : e(row.concept || ('Cobro ' + orderCode(row.orderId)))
        const subtitle = row.journalKind === 'Venta' ? row.lines.map(line => line.sku).join(' · ') : [row.supplier,row.sku,row.method].filter(Boolean).join(' · ')
        return [dayOf(row),'<span class="journal-type ' + row.journalKey + '">' + row.journalKind + '</span>',label + '<small>' + e(subtitle) + '</small>',dateUser(row),cash(row.usd,row.ves)]
      }),'No hay movimientos para el rango y tipo seleccionados.')
      for (const button of list.querySelectorAll('[data-journal-sale]')) button.addEventListener('click', () => showOrder(orders.find(row => row.id === button.dataset.journalSale),user.role !== 'caja'))
    }
    kind.addEventListener('change',update)
    for (const button of target.querySelectorAll('[data-quick]')) button.addEventListener('click', () => goTo(button.dataset.quick,true))
    period.bind(target,update)
  }

  function orderForm(target) {
    const form = target.querySelector('#order-form')
    if (!form) return
    const lineList = form.querySelector('#order-lines')
    const add = form.querySelector('#add-line')
    const preview = form.querySelector('#order-preview')
    function estimate() {
      const cents = [...lineList.children].reduce((sum,line) => sum + Math.round((Number(line.querySelector('[name=unitUsd]').value.replace(',','.')) || 0) * 100) * (Number(line.querySelector('[name=quantity]').value) || 0),0)
      preview.textContent = usd(cents) + (meta.rate ? ' · ' + ves(Math.round(cents * meta.rate.value / 10000)) : '')
    }
    function addLine() {
      const line = document.createElement('div')
      line.className = 'order-line'
      line.innerHTML = field('Producto (SKU)',select('sku',option('','Selecciona un SKU') + skuOptions)) + field('Cantidad',input('quantity','required type="number" min="1" max="100" step="1" value="1"')) + field('Precio unitario USD',moneyInput('unitUsd')) + '<button type="button" title="Quitar renglón" aria-label="Quitar renglón" class="round">×</button>'
      line.querySelector('select').addEventListener('change', event => {
        const item = bySku.get(event.target.value)
        line.querySelector('[name=unitUsd]').value = item ? (item.cents / 100).toFixed(2) : ''
        estimate()
      })
      const remove = line.querySelector('button')
      remove.addEventListener('click', () => {
        if (lineList.children.length > 1) line.remove()
        add.disabled = lineList.children.length === 12
        estimate()
      })
      lineList.append(line)
      add.disabled = lineList.children.length === 12
    }
    add.addEventListener('click',addLine)
    form.addEventListener('input',estimate)
    addLine()
    perform(form,'orders',async () => { notice('Venta registrada.'); await render() }, body => ({
      customer:body.customer, vehicle:body.vehicle, note:body.note, operatedOn:body.operatedOn,
      lines:[...lineList.children].map(line => Object.fromEntries([...line.querySelectorAll('input,select')].map(control => [control.name,control.value])))
    }))
  }
  function renderOrders(target, orders) {
    const canWrite = user.role !== 'caja'
    const form = '<form id="order-form"><div class="field-grid">' + operationField() + field('Cliente o código',input('customer','required maxlength="100"')) + field('Vehículo',input('vehicle','maxlength="100" placeholder="Marca y modelo"')) + '</div><div id="order-lines"></div><div class="button-row"><button type="button" id="add-line" class="button button-quiet">+ Agregar producto</button><p class="form-status" id="order-preview"></p></div><div class="field-grid">' + field('Nota de entrega inicial','<textarea name="note" maxlength="1200"></textarea>',true) + '</div>' + formButton('Registrar venta') + '</form>'
    target.innerHTML = '<div class="record-toolbar"><div><h3 class="panel-title">Ventas y entregas</h3><p class="muted">Importes en USD y bolívares con tasa histórica.</p></div></div>' +
      (canWrite ? details('Nueva venta',form,true) : '') + period.controls() +
      '<div class="field-grid ops-filters">' + field('Tipo',select('filter-type',option('','Todos los tipos') + Object.entries(catalog.categories).map(([key,title]) => option(key,title)).join(''),'')) +
      field('SKU',input('filter-sku','type="search" placeholder="Buscar por SKU"')) + '</div><div id="order-report"></div>'
    const type = target.querySelector('[name=filter-type]')
    const sku = target.querySelector('[name=filter-sku]')
    function list() {
      const query = sku.value.trim().toUpperCase()
      const matched = line => (!type.value || line.category === type.value) && line.sku.includes(query)
      const filtered = period.select(orders).filter(record => record.lines.some(matched))
      const report = new Map()
      for (const row of filtered) for (const line of row.lines.filter(matched)) {
        const entry = report.get(line.sku) || { ...line, quantity:0, usd:0, ves:0 }
        const total = line.quantity * line.unitUsd
        entry.quantity += line.quantity
        entry.usd += total
        entry.ves += Math.round(total * row.rate / 10000)
        report.set(line.sku,entry)
      }
      const node = target.querySelector('#order-report')
      node.innerHTML = table(['Fecha','Pedido','SKU y tipo','Estado','Total', 'Saldo USD','Responsable'],
        filtered.map(record => [
          dayOf(record),
          '<button type="button" class="table-button" data-order="' + e(record.id) + '">' + orderCode(record.id) + '</button>' + (record.customer ? '<small>' + e(record.customer) + '</small>' : ''),
          record.lines.map(line => e(line.sku) + '<small>' + e(catalog.categories[line.category]) + ' · ' + line.quantity + ' ud.</small>').join(''),
          e(record.status), cash(record.usd,record.ves), usd(record.due), dateUser(record)
        ]),'No hay pedidos para estos filtros.') +
        details('Resumen de ventas por SKU',table(['SKU','Tipo','Cantidad','Ventas'],[...report.values()].map(item => [e(item.sku),e(catalog.categories[item.category]),item.quantity,cash(item.usd,item.ves)]),'No hay ventas todavía.'))
      for (const button of node.querySelectorAll('[data-order]')) button.addEventListener('click', () => showOrder(filtered.find(item => item.id === button.dataset.order),canWrite))
    }
    type.addEventListener('change',list)
    sku.addEventListener('input',list)
    orderForm(target)
    period.bind(target,list)
  }
  function showOrder(order, canWrite) {
    const notes = canWrite ? '<h3>Notas de entrega</h3><div class="note-list">' + (order.notes.length ? order.notes.map(note => '<div class="note"><strong>' + e(note.by.name) + '</strong> · ' + e(date(note.at)) + '\n' + e(note.text) + '</div>').join('') : '<p class="muted">Todavía no hay notas.</p>') + '</div><form id="order-note"><div class="field-grid">' + field('Agregar nota','<textarea name="note" required maxlength="1200"></textarea>',true) + '</div>' + formButton('Guardar nota') + '</form>' : ''
    const stage = canWrite ? '<form id="order-status"><div class="field-grid">' + field('Estado de entrega',select('status',statusOptions)) + '</div>' + formButton('Actualizar estado') + '</form>' : '<p>' + e(order.status) + '</p>'
    const view = showDialog('Pedido ' + orderCode(order.id), '<p class="muted">Fecha de operación: ' + dayOf(order) + ' · ' + dateUser(order) + '</p>' + (order.customer ? '<p><strong>' + e(order.customer) + '</strong> ' + e(order.vehicle) + '</p>' : '') + table(['SKU','Producto','Cantidad','Unidad USD'],order.lines.map(line => [e(line.sku),e(line.name),line.quantity,usd(line.unitUsd)]),'') + '<div class="metrics">' + metric('Total',usd(order.usd),ves(order.ves)) + metric('Abonado',usd(order.received)) + metric('Saldo',usd(order.due)) + '</div><p class="muted">Tasa del pedido: ' + rateLabel(order.rate) + '</p>' + stage + notes)
    if (!canWrite) return
    const status = view.querySelector('#order-status')
    status.elements.status.value = order.status
    perform(status,'orders/' + order.id + '/status', async saved => { notice('Estado actualizado.'); await render(); if (dialog.open) showOrder(saved,true) })
    perform(view.querySelector('#order-note'),'orders/' + order.id + '/note', async saved => { notice('Nota de entrega guardada.'); await render(); if (dialog.open) showOrder(saved,true) })
  }
  function renderPayments(target, orders, payments) {
    const openOrders = orders.filter(order => order.due > 0)
    const outstanding = openOrders.reduce((sum,row) => sum + row.due,0)
    const options = openOrders.map(order => option(order.id,orderCode(order.id) + ' · saldo ' + usd(order.due))).join('')
    const form = '<form id="pay-form"><div class="field-grid">' + field('Pedido con saldo',select('orderId',option('','Elige un pedido') + options),true) + operationField() + withCurrency + field('Medio',select('method',methodOptions)) + field('Referencia',input('reference','maxlength="80" placeholder="Referencia abreviada"')) + '</div>' + formButton('Registrar cobro','<span id="payment-estimate" class="form-status"></span>') + '</form>'
    target.innerHTML = '<h3 class="panel-title">Cobros</h3><p class="muted">Registra cobros recibidos y consulta el saldo por pedido.</p>' +
      (openOrders.length ? details('Nuevo cobro',form,true) : '<p class="muted">No hay pedidos con saldo pendiente.</p>') +
      period.controls() + '<div id="payment-report"></div>'
    period.bind(target, () => {
      const filtered = period.select(payments)
      const [amount, bolivars] = totals(filtered)
      target.querySelector('#payment-report').innerHTML = '<div class="metrics">' + metric('Cobrado en el período',usd(amount),ves(bolivars)) + metric('Saldo total por cobrar',usd(outstanding)) + '</div>' +
        table(['Fecha','Pedido','Método y referencia','Monto y tasa','Responsable'],filtered.map(row => [dayOf(row),orderCode(row.orderId),e(row.method) + '<small>' + e(row.reference) + '</small>',cash(row.usd,row.ves) + '<small>' + rateLabel(row.rate) + '</small>',dateUser(row)]),'No hay cobros para el rango seleccionado.')
    })
    const node = target.querySelector('#pay-form')
    if (node) {
      conversion(node,'payment-estimate')
      perform(node,'payments',async () => { notice('Cobro registrado.'); await render() })
    }
  }
  function conversion(form,id) {
    form.addEventListener('input', () => {
      const amount = Number(form.elements.amount.value.replace(',','.'))
      const target = form.querySelector('#' + id)
      if (!Number.isFinite(amount) || amount <= 0 || !meta.rate) { target.textContent = ''; return }
      const rate = meta.rate.value / 10000
      target.textContent = form.elements.currency.value === 'USD' ? 'Equivale a ' + ves(Math.round(amount * rate * 100)) : 'Equivale a ' + usd(Math.round(amount / rate * 100))
    })
  }
  function renderExpenses(target, expenses, kind) {
    const isPurchase = kind === 'Compra'
    const title = isPurchase ? 'Compras' : 'Gastos'
    const form = '<form id="expense-form">' + input('kind','type="hidden" value="' + kind + '"') + '<div class="field-grid">' +
      operationField() + field('Concepto',input('concept','required maxlength="120"')) +
      field('Proveedor',input('supplier','maxlength="100"')) + field('SKU asociado',select('sku',option('','Sin SKU') + skuOptions,'')) +
      withCurrency + field('Medio',select('method',methodOptions)) +
      '</div>' + formButton(isPurchase ? 'Registrar compra' : 'Registrar gasto','<span id="expense-estimate" class="form-status"></span>') + '</form>'
    target.innerHTML = '<h3 class="panel-title">' + title + '</h3><p class="muted">Cada movimiento queda a nombre de la cuenta que lo registra.</p>' +
      details(isPurchase ? 'Nueva compra' : 'Nuevo gasto',form,true) + period.controls() + '<div id="expense-report"></div>'
    const rows = expenses.filter(row => row.kind === kind)
    period.bind(target, () => {
      const filtered = period.select(rows)
      const [amount, bolivars] = totals(filtered)
      target.querySelector('#expense-report').innerHTML = '<div class="metrics">' + metric(title + ' del período',usd(amount),ves(bolivars)) + '</div>' +
        table(['Fecha','Concepto / proveedor / SKU','Importe y tasa','Responsable'],filtered.map(row => [dayOf(row),e(row.concept) + '<small>' + e([row.supplier,row.sku,row.method].filter(Boolean).join(' · ')) + '</small>',cash(row.usd,row.ves) + '<small>' + rateLabel(row.rate) + '</small>',dateUser(row)]),'No hay ' + title.toLowerCase() + ' para el rango seleccionado.')
    })
    const node = target.querySelector('#expense-form')
    conversion(node,'expense-estimate')
    perform(node,'expenses',async () => { notice(isPurchase ? 'Compra registrada.' : 'Gasto registrado.'); await render() })
  }

  function renderSettings(target, settings) {
    const options = Object.entries(labels).map(([key,label]) => option(key,label)).join('')
    const users = table(['Usuario','Responsable','Perfil','Estado','Gestionar'],settings.users.map(account => [
      e(account.username),e(account.name),labels[account.role],account.enabled ? 'Activa' : 'Deshabilitada',
      '<button class="table-button" type="button" data-user="' + e(account.username) + '">Gestionar</button>'
    ]),'Todavía no hay cuentas.')
    target.innerHTML = '<h3 class="panel-title">Administración</h3><p class="muted">Las operaciones nuevas usan la tasa vigente. Los registros anteriores conservan su tasa.</p><form id="rate-form"><div class="field-grid">' +
      field('Bs. por USD',input('rate','inputmode="decimal" required value="' + e(settings.rate ? settings.rate.value / 10000 : '') + '"')) +
      field('Fuente o referencia',input('source','required maxlength="100" value="' + e(settings.rate?.source || '') + '"')) +
      '</div>' + formButton('Actualizar tasa') + '</form>' +
      details('Crear cuenta','<form id="user-form"><div class="field-grid">' +
      field('Usuario',input('username','required maxlength="32" autocomplete="off"')) +
      field('Nombre del responsable',input('name','required maxlength="80"')) +
      field('Perfil',select('role',options)) +
      field('Contraseña inicial',input('password','type="password" required minlength="14" maxlength="128" autocomplete="new-password"')) +
      '</div>' + formButton('Crear cuenta') + '</form>') + users
    perform(target.querySelector('#rate-form'),'settings/rate',async () => {
      meta = await request('meta'); onMeta(meta); notice('Tasa actualizada.'); await render()
    })
    perform(target.querySelector('#user-form'),'settings/users',async () => { notice('Cuenta creada.'); await render() })
    for (const button of target.querySelectorAll('[data-user]')) button.addEventListener('click', () => {
      const account = settings.users.find(item => item.username === button.dataset.user)
      const view = showDialog(account.name, '<p class="muted">' + e(account.username) + ' · ' + labels[account.role] + '</p><form id="update-user"><div class="field-grid">' +
        field('Nueva contraseña (opcional)',input('password','type="password" minlength="14" maxlength="128" autocomplete="new-password"'),true) +
        '<label class="field wide check"><input type="checkbox" name="enabled"' + (account.enabled ? ' checked' : '') + (account.username === user.username ? ' disabled' : '') + '> Cuenta habilitada</label></div>' +
        formButton('Guardar cambios') + '</form>')
      perform(view.querySelector('#update-user'),'settings/users/update',async () => {
        dialog.close()
        if (account.username === user.username && view.querySelector('[name=password]').value) { user = null; renderLogin(); notice('Contraseña actualizada. Ingresa de nuevo.') }
        else { notice('Cuenta actualizada.'); await render() }
      },body => ({ ...body, username:account.username, enabled:account.username === user.username || body.enabled === 'on' }))
    })
  }
  function renderGithub(target, settings) {
    const repoLink = settings.repo ? '<a class="text-link" href="https://github.com/' + e(settings.repo) + '" target="_blank" rel="noopener noreferrer">Abrir en GitHub</a>' : ''
    const hasPanelToken = settings.githubTokenSource === 'panel'
    const status = hasPanelToken ? 'Token guardado en el portal.' : settings.githubTokenSource === 'server' ? 'Token configurado en el servidor.' : 'Token pendiente de configuración.'
    const fields = '<div class="field-grid">' + field('Propietario / repositorio',input('repo','placeholder="organizacion/auto-artes" maxlength="140" value="' + e(settings.repo) + '"' + (sample ? ' disabled' : ''))) + '</div>'
    const tokenField = '<div class="field-grid">' + field('Token personal de GitHub',input('token','type="password" maxlength="255" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="' + (hasPanelToken ? 'Introduce un token nuevo' : 'Token de acceso personal') + '" ' + (meta.demo ? 'disabled' : 'required')),true) + '</div>'
    const actions = sample ? '' : '<div class="form-actions"><button type="button" class="button button-outline" id="git-check">Comprobar conexión</button>' + repoLink + '<p class="form-status" id="git-result" aria-live="polite"></p></div>'
    target.innerHTML = '<div class="record-toolbar"><div><h3 class="panel-title">Conexión a GitHub</h3><p class="muted">Consulta la rama y visibilidad del repositorio de código.</p></div></div>' +
      '<div class="github-grid"><section class="github-card"><h4>Repositorio</h4><form id="github-form">' + fields + (sample ? '' : formButton('Guardar repositorio')) + '</form>' + actions + '</section>' +
      '<section class="github-card"><h4>Token de acceso</h4><p class="muted">' + (meta.demo ? 'Campo disponible en el portal operativo. La demostración usa datos de ejemplo.' : status) + '</p>' +
      '<form id="github-token-form" autocomplete="off">' + tokenField + (meta.demo ? '' : formButton(hasPanelToken ? 'Reemplazar token' : 'Guardar token')) + '</form>' +
      (hasPanelToken && !meta.demo ? '<form id="github-token-remove"><div class="form-actions"><button type="submit" class="button button-quiet">Retirar token</button>' + errorOutput + '</div></form>' : '') + '</section></div>' +
      '<p class="muted github-device-note">La configuración se aplica al mismo servidor desde cualquier dispositivo autorizado.</p>'
    if (sample) return
    perform(target.querySelector('#github-form'),'settings/github',async () => { notice('Repositorio guardado.'); await render() })
    if (!meta.demo) {
      perform(target.querySelector('#github-token-form'),'settings/github/token',async () => { notice('Token guardado.'); await render() })
      const remove = target.querySelector('#github-token-remove')
      if (remove) perform(remove,'settings/github/token',async () => { notice('Token retirado del portal.'); await render() },() => ({ remove:true }))
    }
    const check = target.querySelector('#git-check')
    const result = target.querySelector('#git-result')
    check.addEventListener('click', async () => {
      check.disabled = true
      result.textContent = 'Consultando GitHub…'
      try {
        const value = await request('settings/github/check',{})
        result.textContent = value.name + ' · ' + value.branch + ' · ' + (value.private ? 'Privado' : 'Público')
      } catch (error) { result.textContent = error.message }
      finally { check.disabled = false }
    })
  }

  try {
    const session = await request('session')
    user = session.user
    panel = 'registro'
    await render()
  } catch (error) { renderLogin(error.message) }
}
