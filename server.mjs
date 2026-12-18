import { publication, normalizeImage, combineCatalog } from './public/publication.js'
import http from 'node:http'
import { gzipSync } from 'node:zlib'
import { fetchRate, normalizeRate } from './public/exchange.js'
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync, statSync, createReadStream } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, extname, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { caracasDate, validBusinessDate, operationDate } from './public/business.js'

const runScrypt = promisify(scrypt)
const demo = process.argv.includes('--demo')
const port = Number(process.env.PORT || 3000)
const bind = process.env.HOST || '127.0.0.1'
const root = fileURLToPath(new URL('./public', import.meta.url))
const dataDir = resolve(process.env.DATA_DIR || fileURLToPath(new URL(demo ? './data/demo' : './data/live', import.meta.url)))
const publicOrigin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN) : null
const legalVersion = '1.2'
const serviceOrigin = process.env.REPOSITORY_API_ORIGIN || ''
if (serviceOrigin && (new URL(serviceOrigin).protocol !== 'https:' || new URL(serviceOrigin).origin !== serviceOrigin)) throw new Error('REPOSITORY_API_ORIGIN requiere un origen HTTPS sin ruta ni credenciales.')
if (!demo && publicOrigin?.protocol !== 'https:') throw new Error('Configura PUBLIC_ORIGIN con un origen HTTPS.')
if (dataDir === root || dataDir.startsWith(root + sep)) throw new Error('Usa un DATA_DIR fuera de public/.')
mkdirSync(dataDir, { recursive: true, mode: 0o700 })
const keyPath = resolve(dataDir, 'demo.key')
if (demo && !existsSync(keyPath) && !process.env.DATA_KEY) {
  try { writeFileSync(keyPath, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' }) }
  catch (error) { if (error.code !== 'EEXIST') throw error }
}
const key = Buffer.from(process.env.DATA_KEY || (demo ? readFileSync(keyPath, 'utf8').trim() : ''), 'base64')
if (key.length !== 32) throw new Error('DATA_KEY requiere 32 bytes aleatorios codificados en Base64.')

const db = new DatabaseSync(resolve(dataDir, 'portal.sqlite'))
db.exec(`PRAGMA busy_timeout=5000;
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS vault (
    id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (kind,id)
  );`)
const catalog = JSON.parse(readFileSync(resolve(root, 'catalog-data.json'), 'utf8'))
const bySku = new Map(catalog.products.map(product => [product.sku, product]))
const roles = ['admin', 'ventas', 'caja']
const methods = ['Efectivo', 'Transferencia', 'Pago móvil', 'Punto de venta', 'Otro']
const states = ['Pendiente', 'En instalación', 'Listo', 'Entregado']
const usersInDemo = [
  { username: 'admin', password: 'ArtesAdmin2026!', name: 'Andrea Peña', role: 'admin' },
  { username: 'ventas', password: 'ArtesVentas2026!', name: 'Víctor Mora', role: 'ventas' },
  { username: 'caja', password: 'ArtesCaja2026!', name: 'Camila Ruiz', role: 'caja' }
]
const sessions = new Map()
// Se comparten respuestas preparadas solo entre sesiones con los mismos permisos.
// La autorización y el estado de la cuenta se revisan antes de cada lectura.
const reports = new Map()
const dataVersion = db.prepare('PRAGMA data_version')
let lastVersion = dataVersion.get().data_version
let paid = null
function invalidate() {
  reports.clear()
  paid = null
}
function syncVersion() {
  const version = dataVersion.get().data_version
  if (version !== lastVersion) { invalidate(); lastVersion = version }
}
class Report {
  constructor(data) {
    this.plain = Buffer.from(JSON.stringify(data))
    this.expires = Date.now() + 5000
  }
}
function report(scope, make) {
  const hit = reports.get(scope)
  if (hit && hit.expires > Date.now()) return hit
  const next = new Report(make())
  if (next.plain.length <= 8_000_000) reports.set(scope,next)
  return next
}
setInterval(() => {
  for (const [k,v] of reports) if (v.expires <= Date.now()) reports.delete(k)
},5000).unref()
function receivedByOrder() {
  if (!paid) {
    const totals = new Map()
    for (const row of all('payment')) totals.set(row.orderId,(totals.get(row.orderId) || 0) + row.usd)
    paid = totals
  }
  return paid
}
const loginLimits = new Map()
let runningLogins = 0
const cookie = demo ? 'auto_artes_demo' : '__Host-auto_artes'

function seal(kind, id, value) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from('auto-artes:v1:' + kind + ':' + id))
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64')
}
function open(row) {
  if (!row) return null
  const envelope = Buffer.from(row.payload, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, envelope.subarray(0, 12))
  decipher.setAAD(Buffer.from('auto-artes:v1:' + row.kind + ':' + row.id))
  decipher.setAuthTag(envelope.subarray(12, 28))
  return JSON.parse(Buffer.concat([decipher.update(envelope.subarray(28)), decipher.final()]).toString('utf8'))
}
const readRow = db.prepare('SELECT * FROM vault WHERE kind=? AND id=?')
const readKind = db.prepare('SELECT * FROM vault WHERE kind=? ORDER BY rowid DESC')
function read(kind, id) {
  return open(readRow.get(kind,id))
}
function all(kind) {
  return readKind.all(kind).map(open)
}
function write(kind, id, value) {
  db.prepare('INSERT INTO vault VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload')
    .run(id, kind, seal(kind, id, value))
  if (kind !== 'acceptance') reports.clear()
  if (kind === 'payment' && paid) paid.set(value.orderId,(paid.get(value.orderId) || 0) + value.usd)
}
function transaction(work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    syncVersion()
    const value = work()
    db.exec('COMMIT')
    return value
  } catch (error) {
    db.exec('ROLLBACK'); invalidate()
    throw error
  }
}
function userId(username) {
  return createHmac('sha256', key).update('usuario:' + username).digest('hex')
}
async function credential(password, salt = randomBytes(16).toString('base64')) {
  const digest = await runScrypt(password, Buffer.from(salt, 'base64'), 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  return { salt, digest: digest.toString('base64') }
}
function accountView({ username, name, role, enabled }) {
  return { username, name, role, enabled }
}

function problem(status, message) { throw Object.assign(new Error(message), { status }) }
function requireRole(user, ...rights) {
  if (!user) problem(401, 'Inicia sesión para continuar.')
  if (!rights.includes(user.role)) problem(403, 'Tu perfil carece de acceso a esta operación.')
}
function string(value, label, max, optional = false) {
  if (optional && (value == null || value === '')) return ''
  if (typeof value !== 'string' || value.trim().length > max || (!optional && !value.trim())) problem(400, 'Revisa el campo ' + label + '.')
  return value.trim()
}
function select(value, choices, label) {
  if (!choices.includes(value)) problem(400, 'Revisa el campo ' + label + '.')
  return value
}
function decimal(value, label, limit, places = 2) {
  const input = String(value ?? '')
  if (!new RegExp('^\\d{1,9}(?:[.,]\\d{1,' + places + '})?$').test(input)) problem(400, 'Revisa el campo ' + label + '.')
  const [whole, fraction = ''] = input.replace(',', '.').split('.')
  const result = Number(whole) * 10 ** places + Number(fraction.padEnd(places, '0'))
  if (result > limit || result < 1) problem(400, 'El valor de ' + label + ' está fuera de rango.')
  return result
}
function rateFrom(value) { return decimal(value, 'tasa', 100_000_000, 4) }
function roundedRatio(value, multiplier, divisor) {
  const scale = BigInt(divisor)
  return Number((BigInt(value) * BigInt(multiplier) + scale / 2n) / scale)
}
function toVes(usd, rate) { return roundedRatio(usd, rate, 10_000) }
function toUsd(ves, rate) { return roundedRatio(ves, 10_000, rate) }
function money(body, rate) {
  const currency = select(body.currency, ['USD', 'VES'], 'moneda')
  const amount = decimal(body.amount, 'monto', currency === 'USD' ? 100_000_000 : 100_000_000_000)
  const usd = currency === 'USD' ? amount : toUsd(amount, rate)
  const ves = currency === 'VES' ? amount : toVes(amount, rate)
  if (usd < 1 || ves < 1 || usd > 100_000_000) problem(400, 'El monto equivalente está fuera de rango.')
  return { currency, amount, usd, ves, rate }
}
function usernameFrom(value) {
  const username = string(value, 'usuario', 32).toLowerCase()
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) problem(400, 'Usa de 3 a 32 letras, números, puntos, guiones o guiones bajos.')
  return username
}
function passwordFrom(value) {
  if (typeof value !== 'string' || value.length < 14 || value.length > 128) problem(400, 'Usa una contraseña de 14 a 128 caracteres.')
  return value
}
const stamp = user => ({ at: new Date().toISOString(), by: { username: user.username, name: user.name } })
function registeredOn(value) {
  if (value == null || value === '') return caracasDate()
  if (!validBusinessDate(value)) problem(400, 'Indica una fecha de operación válida.')
  return value
}
const currentRate = () => read('settings', 'rate')
const automatic = rate => rate ? rate.mode === 'auto' : !demo && process.env.RATE_MODE !== 'manual'
let refreshPromise
let nextCheck = 0
let failedRefresh = false
async function latestRate() {
  const file = resolve(dataDir,'tasa_bcv.json')
  if (existsSync(file)) {
    try { return normalizeRate(JSON.parse(readFileSync(file,'utf8'))) } catch {}
  }
  if (process.env.CXC_RATE_URL) {
    try {
      const ref = new URL(process.env.CXC_RATE_URL)
      if (ref.protocol === 'https:' && !ref.username && !ref.password) return await fetchRate(ref)
    } catch {}
  }
  return fetchRate()
}
async function refreshRate(actor = null) {
  const before = currentRate()
  const generation = before?.at
  if (!actor && (!automatic(before) || Date.now() < nextCheck)) return before
  const caller = actor || { username:'auto', name:'Actualización automática' }
  if (!refreshPromise) refreshPromise = latestRate().finally(() => { refreshPromise = null })
  let fresh
  try {
    fresh = await refreshPromise
  } catch {
    nextCheck = Date.now() + 60_000
    if (automatic(currentRate())) failedRefresh = true
    if (actor) problem(503,'No se pudo actualizar la tasa. Se conserva la anterior.')
    return currentRate()
  }
  return transaction(() => {
    const now = currentRate()
    if (now?.at !== generation) {
      if (actor && !automatic(now)) problem(409,'La tasa cambió. Vuelve a abrir el panel.')
      return now
    }
    if (now?.mode === 'auto' && now.date > fresh.date) {
      failedRefresh = true
      nextCheck = Date.now() + 60_000
      if (actor) problem(409,'La fuente devolvió una tasa anterior.')
      return now
    }
    const next = { ...fresh, ...stamp(caller) }
    write('settings','rate',next)
    failedRefresh = false
    nextCheck = Date.now() + 30 * 60_000
    return next
  })
}
function activeRate() {
  const rate = currentRate()
  if (!rate || !automatic(rate)) return rate
  const ageDays = (Date.parse(caracasDate()) - Date.parse(rate.date)) / 86400000
  return ageDays > 7 || ageDays < 0 || !Number.isFinite(ageDays) ? null : rate
}
function demandRate(body) {
  const rate = activeRate()
  if (body.expectedRate != null && rate?.value !== body.expectedRate) problem(409,'Cambió la tasa. Revisa el nuevo importe antes de guardar.')
  if (!rate) problem(409, 'Pide a administración que configure la tasa operativa.')
  return rate.value
}
function metadata() {
  const rate = activeRate()
  const publishedRate = rate ? { value: rate.value, source: automatic(rate) || demo ? rate.source : 'Manual', at: rate.at, date: rate.date || caracasDate(rate.at), mode:rate.mode || 'manual', stale:automatic(rate) && failedRefresh } : null
  return { rate: publishedRate, demo, demoUsers: demo ? usersInDemo.map(({ username, password, role }) => ({ username, password, role })) : [], legalVersion, legalContact: process.env.LEGAL_CONTACT || '0424 163 8493' }
}
function order(id) {
  const found = read('order', id)
  if (!found) problem(404, 'No se encontró el pedido.')
  return found
}
function balances(orderRecord, payments) {
  const received = payments.get(orderRecord.id) || 0
  return { received, due: Math.max(0, orderRecord.usd - received) }
}
function publicOrder(record, payments, user) {
  const { id, status, usd, ves, rate, at, lines, by } = record
  const visible = user.role === 'caja' ? { id, status, usd, ves, rate, at, lines, by } : record
  return { ...visible, operatedOn: operationDate(record), ...balances(record, payments) }
}

if (!read('settings', 'identity')) {
  const writeIdentity = () => write('settings', 'identity', { schema: 1, demo })
  if (demo) {
    const prepared = await Promise.all(usersInDemo.map(async user => {
      const { password, ...profile } = user
      return { ...profile, enabled: true, auth: await credential(password) }
    }))
    transaction(() => {
      if (read('settings', 'identity')) return
      writeIdentity()
      for (const user of prepared) write('user', userId(user.username), user)
      write('settings', 'rate', { value: 1000000, source: 'Ejemplo de demostración', ...stamp(prepared[0]) })
      const id = randomUUID()
      const product = catalog.products[0]
      write('order', id, { id, lines: [{ sku: product.sku, category: product.category, name: product.name, quantity: 1, unitUsd: product.cents }], customer: 'Cliente de muestra', vehicle: 'Cupé de muestra', status: 'En instalación', notes: [{ id: randomUUID(), text: 'Instalación de ejemplo. Confirmar la revisión de los cristales antes de la entrega.', ...stamp(prepared[1]) }], usd: product.cents, ves: toVes(product.cents, 1000000), rate: 1000000, ...stamp(prepared[1]) })
    })
  } else {
    const username = usernameFrom(process.env.ADMIN_USERNAME || 'admin')
    const name = string(process.env.ADMIN_NAME || 'Administración Auto Artes', 'responsable', 80)
    const auth = process.env.ADMIN_PASSWORD ? await credential(passwordFrom(process.env.ADMIN_PASSWORD)) : JSON.parse(readFileSync(new URL('./acceso.json',import.meta.url),'utf8'))
    transaction(() => {
      if (read('settings', 'identity')) return
      writeIdentity()
      write('user', userId(username), { username, name, role: 'admin', enabled: true, auth })
    })
  }
}
if (read('settings', 'identity').demo !== demo) throw new Error('Usa directorios de datos independientes para la demo y la operación real.')
delete process.env.ADMIN_PASSWORD
const unknownCredential = await credential(randomBytes(32).toString('hex'))

function content() {
  const snapshot = combineCatalog(catalog,all('post'))
  bySku.clear()
  for (const product of snapshot.products) bySku.set(product.sku,product)
  return snapshot
}
content()
function publish(body,user) {
  const post=publication(body,catalog.categories)
  const key=post.type+':'+post.id
  transaction(()=>{
    const previous=read('post',key)
    if(!body.edit && !post.removed && (previous && !previous.removed || post.type==='product' && bySku.has(post.id))) problem(409,'Ya existe. Selecciona Editar.')
    if (!post.removed && post.type!=='quote') {
      post.photo=previous?.photo
      if (body.image) {
        const jpeg=normalizeImage(body.image)
        const id=randomUUID()
        write('photo',id,{jpeg})
        post.photo='/media/'+id
      }
      if(post.type==='work' && !post.photo) problem(400,'Selecciona una imagen.')
    }
    if (previous?.photo && previous.photo!==post.photo) db.prepare("DELETE FROM vault WHERE kind='photo' AND id=?").run(previous.photo.slice(7))
    write('post',key,post)
    write('activity',randomUUID(),{key, removed:!!post.removed, ...stamp(user)})
  })
  return content()
}

function cookieValue(req) {
  return (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1)
}
function userFrom(req) {
  const token = cookieValue(req)
  const session = sessions.get(token)
  const now = Date.now()
  if (!session || session.until < now || session.idle < now) {
    sessions.delete(token)
    return null
  }
  const user = read('user', userId(session.username))
  if (!user?.enabled) {
    sessions.delete(token)
    return null
  }
  session.idle = now + 30 * 60_000
  return user
}
function setCookie(res, token, lifetime) {
  res.setHeader('Set-Cookie', `${cookie}=${token}; Max-Age=${lifetime}; Path=/; HttpOnly; SameSite=Strict${demo && publicOrigin?.protocol !== 'https:' ? '' : '; Secure'}`)
}
function checkOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') problem(403, 'Origen de la solicitud inválido.')
  const origin = req.headers.origin
  if (publicOrigin) {
    if (origin !== publicOrigin.origin) problem(403, 'Origen de la solicitud inválido.')
    return
  }
  let parsed
  try { parsed = new URL(origin) } catch { problem(403, 'Origen de la solicitud inválido.') }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.host !== req.headers.host) problem(403, 'Origen de la solicitud inválido.')
}
async function jsonBody(req) {
  if ((req.headers['content-type'] || '').split(';')[0] !== 'application/json') problem(415, 'Usa el formato JSON.')
  const limit = req.url === '/api/content' ? 710000 : 24000
  if (Number(req.headers['content-length'] || 0) > limit) problem(413, 'La solicitud excede el tamaño permitido.')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) problem(413, 'La solicitud excede el tamaño permitido.')
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { problem(400, 'El formato de la solicitud es inválido.') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) problem(400, 'El formato de la solicitud es inválido.')
  return body
}
function takeLoginAttempt(keyName, limit) {
  const now = Date.now()
  const current = loginLimits.get(keyName)
  const entry = current && current.until > now ? current : { count: 0, until: now + 15 * 60_000 }
  if (++entry.count > limit) problem(429, 'Demasiados intentos. Prueba de nuevo en unos minutos.')
  loginLimits.set(keyName, entry)
}
setInterval(() => {
  const now = Date.now()
  for (const [token, item] of sessions) if (item.until < now || item.idle < now) sessions.delete(token)
  for (const [id, item] of loginLimits) if (item.until < now) loginLimits.delete(id)
}, 60_000).unref()

// Se conservan cuatro derivaciones scrypt simultáneas y se acotan las esperas.
const loginQueue = []
async function enterLoginQueue() {
  if (runningLogins < 4) { runningLogins++; return }
  if (loginQueue.length >= 320) problem(429,'Demasiados accesos simultáneos. Intenta de nuevo.')
  await new Promise(resolve => loginQueue.push(resolve))
}
function leaveLoginQueue() {
  if (loginQueue.length) loginQueue.shift()()
  else runningLogins--
}
async function login(req, res, body) {
  const username = usernameFrom(body.username)
  if (body.accepted !== true || body.version !== legalVersion) problem(400, 'Revisa y acepta los términos de uso vigentes.')
  const password = typeof body.password === 'string' && body.password.length <= 128 ? body.password : ''
  const ipKey = 'ip:' + req.socket.remoteAddress
  const userKey = 'user:' + username
  await enterLoginQueue()
  let user
  try {
    if (res.destroyed) problem(408,'Acceso interrumpido.')
    takeLoginAttempt(ipKey,75)
    user = read('user', userId(username))
    if (user?.enabled) takeLoginAttempt(userKey,12)
    const auth = user?.auth || unknownCredential
    const generated = await credential(password,auth.salt)
    user = read('user',userId(username))
    if (!user?.enabled || auth.digest !== user.auth.digest || !timingSafeEqual(Buffer.from(generated.digest,'base64'), Buffer.from(auth.digest,'base64'))) problem(401,'Usuario o contraseña incorrectos.')
    loginLimits.delete(userKey)
    const counter = loginLimits.get(ipKey)
    if (counter && --counter.count === 0) loginLimits.delete(ipKey)
  } finally { leaveLoginQueue() }
  if (!read('acceptance', userId(username) + ':' + legalVersion)) {
    write('acceptance', userId(username) + ':' + legalVersion, { version: legalVersion, ...stamp(user) })
  }
  sessions.delete(cookieValue(req))
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  sessions.set(token, { username, until: now + 8 * 3_600_000, idle: now + 30 * 60_000 })
  setCookie(res, token, 8 * 3600)
  return { user: accountView(user) }
}

function orderFrom(body, user, id) {
  if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 12) problem(400, 'Agrega entre 1 y 12 renglones al pedido.')
  const lines = body.lines.map(line => {
    const product = bySku.get(line?.sku)
    if (!product) problem(400, 'Selecciona un SKU del catálogo.')
    const quantity = Number(line.quantity)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) problem(400, 'La cantidad por renglón debe estar entre 1 y 100.')
    const unitUsd = decimal(line.unitUsd, 'precio unitario en USD', 1_000_000)
    return { sku: product.sku, category: product.category, name: product.name, quantity, unitUsd }
  })
  const usd = lines.reduce((sum, line) => sum + line.quantity * line.unitUsd, 0)
  if (usd > 100_000_000) problem(400, 'El total del pedido está fuera de rango.')
  const rate = demandRate(body)
  const note = string(body.note, 'nota de entrega', 1200, true)
  return {
    id, lines, usd, rate, ves: toVes(usd, rate), status: states[0], operatedOn: registeredOn(body.operatedOn),
    customer: string(body.customer, 'cliente o código', 100),
    vehicle: string(body.vehicle, 'vehículo', 100, true),
    notes: note ? [{ id: randomUUID(), text: note, ...stamp(user) }] : [], ...stamp(user)
  }
}

function connectionRepository(value) {
  const repo = string(value, 'repositorio', 140, true)
  if (repo && !/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9._-]{1,100}$/i.test(repo)) problem(400, 'Indica el repositorio en formato propietario/repositorio.')
  if (repo.split('/').some(part => part === '.' || part === '..')) problem(400, 'El nombre del repositorio es inválido.')
  return repo
}

function connectionToken() {
  if (demo) return { value: '', source: null }
  const saved = read('settings', 'connection-token')
  if (saved?.token) return { value: saved.token, source: 'panel' }
  const fromEnvironment = process.env.REPOSITORY_TOKEN?.trim()
  return fromEnvironment ? { value: fromEnvironment, source: 'server' } : { value: '', source: null }
}

function connectionTokenFrom(value) {
  const token = string(value, 'token del conector', 255)
  if (!/^[A-Za-z0-9_.-]{24,255}$/.test(token)) problem(400, 'Ingresa un token de acceso personal válido.')
  return token
}

async function connectionStatus(repo) {
  if (!repo) problem(409, 'Configura un repositorio para comprobarlo.')
  if (demo) problem(409, 'La conexión requiere el servidor operativo.')
  if (!serviceOrigin) problem(409, 'Falta configurar el origen de la API en el servidor.')
  const headers = { 'User-Agent': 'Auto-Artes-Nexus-Hub', Accept: 'application/json' }
  const token = connectionToken().value
  if (token) headers.Authorization = 'Bearer ' + token
  let response
  try {
    response = await fetch(serviceOrigin + '/repos/' + repo, { headers, signal: AbortSignal.timeout(6000), redirect: 'error' })
  } catch { problem(502, 'El servicio no respondió. Intenta de nuevo.') }
  if (!response.ok) problem(502, response.status === 404 ? 'El servicio no encontró el repositorio con los permisos actuales.' : 'El servicio rechazó la consulta (' + response.status + ').')
  const details = await response.json()
  if (typeof details.full_name !== 'string' || typeof details.default_branch !== 'string' || typeof details.private !== 'boolean') problem(502, 'Respuesta de conexión inválida.')
  return { name: details.full_name, branch: details.default_branch, private: details.private }
}

function createOnce(kind, user, keyValue, create) {
  const key = selectRequestId(keyValue)
  const id = createHmac('sha256', userId(user.username)).update(kind + ':' + key).digest('hex').slice(0, 32)
  return transaction(() => {
    const previous = read(kind, id)
    if (previous) return previous
    const saved = create(id)
    write(kind, id, saved)
    return saved
  })
}
function selectRequestId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9-]{36}$/i.test(value)) problem(400, 'Identificador de solicitud inválido.')
  return value
}

async function api(req, res, path) {
  syncVersion()
  const method = req.method
  if (method === 'POST') checkOrigin(req)
  if (method === 'GET' && path === '/api/content') return report('content',content)
  if (method === 'GET' && path === '/api/meta') { await refreshRate(); return metadata() }
  if (method === 'GET' && path === '/api/session') {
    const user = userFrom(req)
    return { user: user ? accountView(user) : null }
  }
  if (method === 'POST' && path === '/api/login') return login(req, res, await jsonBody(req))
  const user = userFrom(req)
  requireRole(user, ...roles)
  if (method === 'POST' && path === '/api/logout') {
    sessions.delete(cookieValue(req))
    setCookie(res, '', 0)
    return { ok: true }
  }
  if (method === 'GET' && path === '/api/orders') {
    return report(user.role === 'caja' ? 'orders-cash' : 'orders',() => {
      const payments = receivedByOrder()
      return { orders: all('order').map(record => publicOrder(record, payments, user)) }
    })
  }
  if (method === 'GET' && path === '/api/ledger') {
    requireRole(user, 'admin', 'caja')
    const fromVault = kind => all(kind).map(record => ({ ...record, operatedOn: operationDate(record) }))
    return report('ledger',() => ({ payments: fromVault('payment'), expenses: fromVault('expense') }))
  }
  if (method === 'GET' && path === '/api/settings/rate') {
    requireRole(user,'admin')
    await refreshRate()
    return { rate: currentRate(), unavailable: !activeRate(), stale:failedRefresh && automatic(currentRate()) }
  }
  if (method === 'GET' && path === '/api/settings') {
    requireRole(user, 'admin')
    const repo = read('settings', 'connection')?.repo ?? process.env.REPOSITORY_NAME ?? ''
    return report('settings',() => ({ rate: currentRate(), repo: connectionRepository(repo), connectionTokenSource: connectionToken().source, users: all('user').map(accountView) }))
  }
  if (method !== 'POST') problem(404, 'Ruta inválida.')
  const body = await jsonBody(req)
  if (path === '/api/orders') {
    requireRole(user, 'admin', 'ventas')
    return publicOrder(createOnce('order', user, body.requestId, id => orderFrom(body, user, id)), receivedByOrder(), user)
  }
  const orderRoute = path.match(/^\/api\/orders\/([a-f0-9-]{32,36})\/(note|status)$/)
  if (orderRoute) {
    requireRole(user, 'admin', 'ventas')
    return transaction(() => {
      const record = order(orderRoute[1])
      if (orderRoute[2] === 'note') {
        const id = selectRequestId(body.requestId)
        if (!record.notes.some(note => note.id === id)) record.notes.push({ id, text: string(body.note, 'nota de entrega', 1200), ...stamp(user) })
      } else {
        record.status = select(body.status, states, 'estado')
        record.statusChange = stamp(user)
      }
      write('order', record.id, record)
      return publicOrder(record, receivedByOrder(), user)
    })
  }
  if (path === '/api/payments') {
    requireRole(user, 'admin', 'caja')
    return createOnce('payment', user, body.requestId, id => {
      const record = order(string(body.orderId, 'pedido', 36))
      const totals = money(body, demandRate(body))
      if (totals.usd > balances(record, receivedByOrder()).due) problem(409, 'El cobro supera el saldo del pedido.')
      return { id, orderId: record.id, operatedOn: registeredOn(body.operatedOn), method: select(body.method, methods, 'medio de pago'), reference: string(body.reference, 'referencia', 80, true), ...totals, ...stamp(user) }
    })
  }
  if (path === '/api/expenses') {
    requireRole(user, 'admin', 'caja')
    return createOnce('expense', user, body.requestId, id => {
      const kind = select(body.kind, ['Gasto', 'Compra'], 'tipo')
      const sku = string(body.sku, 'SKU', 32, true)
      if (sku && !bySku.has(sku)) problem(400, 'Selecciona un SKU del catálogo.')
      return { id, kind, sku, operatedOn: registeredOn(body.operatedOn), concept: string(body.concept, 'concepto', 120), supplier: string(body.supplier, 'proveedor', 100, true), method: select(body.method, methods, 'medio de pago'), ...money(body, demandRate(body)), ...stamp(user) }
    })
  }
  requireRole(user, 'admin')
  if (path === '/api/content') return publish(body,user)
  if (path === '/api/settings/rate/auto') return { rate: await refreshRate(user) }
  if (path === '/api/settings/rate') {
    const date = registeredOn(body.date)
    if (date > caracasDate()) problem(400,'La fecha valor no puede ser futura.')
    const next = { value: rateFrom(body.rate), mode:'manual', date, source: string(body.source || 'Manual', 'fuente de la tasa', 100), ...stamp(user) }
    failedRefresh = false
    write('settings', 'rate', next)
    return { rate: next }
  }
  if (path === '/api/settings/connection') {
    const repo = connectionRepository(body.repo)
    write('settings', 'connection', { repo, ...stamp(user) })
    return { repo }
  }
  if (path === '/api/settings/connection/token') {
    if (demo) problem(409, 'El guardado de tokens está disponible en el portal operativo.')
    if (body.remove === true) {
      reports.clear()
      db.prepare('DELETE FROM vault WHERE kind=? AND id=?').run('settings', 'connection-token')
    } else {
      write('settings', 'connection-token', { token: connectionTokenFrom(body.token), ...stamp(user) })
    }
    return { connectionTokenSource: connectionToken().source }
  }
  if (path === '/api/settings/connection/check') {
    const repo = read('settings', 'connection')?.repo ?? process.env.REPOSITORY_NAME ?? ''
    return connectionStatus(connectionRepository(repo))
  }
  if (path === '/api/settings/users') {
    const username = usernameFrom(body.username)
    const id = userId(username)
    const profile = { username, name: string(body.name, 'nombre visible', 80), role: select(body.role, roles, 'perfil'), enabled: true }
    const password = passwordFrom(body.password)
    const auth = await credential(password)
    return transaction(() => {
      if (read('user', id)) problem(409, 'Ese nombre de usuario ya está registrado.')
      write('user', id, { ...profile, auth })
      return { user: profile }
    })
  }
  if (path === '/api/settings/users/update') {
    const username = usernameFrom(body.username)
    if (username === user.username && body.enabled === false) problem(409, 'Mantén habilitada tu cuenta de administración.')
    const replacement = body.password ? await credential(passwordFrom(body.password)) : null
    return transaction(() => {
      const target = read('user', userId(username))
      if (!target) problem(404, 'Cuenta no encontrada.')
      target.enabled = typeof body.enabled === 'boolean' ? body.enabled : target.enabled
      if (replacement) target.auth = replacement
      write('user', userId(username), target)
      if (replacement || !target.enabled) {
        for (const [token, session] of sessions) if (session.username === username) sessions.delete(token)
      }
      return { user: accountView(target) }
    })
  }
  problem(404, 'Ruta inválida.')
}

const types = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' }
function headers(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self' https://ve.dolarapi.com; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  if (!demo) res.setHeader('Strict-Transport-Security', 'max-age=31536000')
}
function respond(res, status, value) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' }
  let body
  if (value instanceof Report) {
    const compress = value.plain.length > 1024 && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(res.req.headers['accept-encoding'] || '')
    if (compress) headers['Content-Encoding'] = 'gzip'
    headers.Vary = 'Accept-Encoding'
    body = compress ? (value.compressed ??= gzipSync(value.plain,{ level:1 })) : value.plain
  } else body = Buffer.from(JSON.stringify(value))
  headers['Content-Length'] = body.length
  res.writeHead(status,headers)
  res.end(body)
}

const downloads = demo && process.env.PREVIEW_DOWNLOAD_DIR ? resolve(process.env.PREVIEW_DOWNLOAD_DIR) : null
const previewFiles = new Map([
  ['/descargas/auto-artes-nexus-hub.zip', ['auto-artes-nexus-hub.zip', 'application/zip']],
  ['/descargas/guia-de-marca.html', ['guia-de-marca.html', 'text/html; charset=utf-8']]
])
const server = http.createServer(async (req, res) => {
  headers(res)
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    if (path.startsWith('/api/')) return respond(res, 200, await api(req, res, path))
    if (!['GET', 'HEAD'].includes(req.method)) problem(405, 'Método inválido.')
    if (/^\/media\/[0-9a-f-]{36}$/.test(path)) {
      const photo=read('photo',path.slice(7))
      if (!photo) problem(404,'Foto no encontrada.')
      res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'public,max-age=60'})
      return res.end(req.method==='HEAD'?undefined:Buffer.from(photo.jpeg,'base64'))
    }
    const download = downloads && previewFiles.get(path)
    if (download) {
      const file = resolve(downloads, download[0])
      if (!existsSync(file)) problem(404, 'Archivo no encontrado.')
      res.writeHead(200, { 'Content-Type': download[1], 'Content-Disposition': 'attachment; filename="' + download[0] + '"', 'Content-Length': statSync(file).size })
      if (req.method === 'HEAD') return res.end()
      return createReadStream(file).on('error', () => res.destroy()).pipe(res)
    }
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    const type = types[extname(file)]
    if (!file.startsWith(root + sep) || !type || !existsSync(file) || !realpathSync(file).startsWith(root + sep) || !statSync(file).isFile()) problem(404, 'Página no encontrada.')
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': file.includes(sep + 'assets' + sep) ? 'public, max-age=3600' : 'no-cache', 'Content-Length': statSync(file).size })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  } catch (error) {
    if (!error.status) console.error(error.code || error.name)
    if (!res.headersSent) respond(res, error.status || 500, { error: error.status ? error.message : 'El servidor no pudo completar la operación.' })
    else res.destroy()
  }
})
setInterval(() => { refreshRate().catch(() => { failedRefresh = true }) },60_000).unref()
server.requestTimeout = 12_000
server.headersTimeout = 10_000
server.listen(port, bind, () => console.log('Auto Artes' + (demo ? ' · demostración' : '') + ' · puerto ' + server.address().port))
