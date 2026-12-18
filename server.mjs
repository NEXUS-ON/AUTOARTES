import http from 'node:http'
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
function read(kind, id) {
  return open(db.prepare('SELECT * FROM vault WHERE kind=? AND id=?').get(kind, id))
}
function all(kind) {
  return db.prepare('SELECT * FROM vault WHERE kind=? ORDER BY rowid DESC').all(kind).map(open)
}
function write(kind, id, value) {
  db.prepare('INSERT INTO vault VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload')
    .run(id, kind, seal(kind, id, value))
}
function transaction(work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = work()
    db.exec('COMMIT')
    return value
  } catch (error) {
    db.exec('ROLLBACK')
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
function demandRate() {
  const rate = currentRate()
  if (!rate) problem(409, 'Pide a administración que configure la tasa operativa.')
  return rate.value
}
function metadata() {
  const rate = currentRate()
  const publishedRate = rate ? { value: rate.value, source: rate.source, at: rate.at } : null
  return { rate: publishedRate, demo, demoUsers: demo ? usersInDemo.map(({ username, password, role }) => ({ username, password, role })) : [], legalVersion, legalContact: process.env.LEGAL_CONTACT || '0424 163 8493' }
}
function order(id) {
  const found = read('order', id)
  if (!found) problem(404, 'No se encontró el pedido.')
  return found
}
function balances(orderRecord, payments) {
  const received = payments.filter(payment => payment.orderId === orderRecord.id).reduce((sum, payment) => sum + payment.usd, 0)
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
    const auth = await credential(passwordFrom(process.env.ADMIN_PASSWORD))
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
  if (Number(req.headers['content-length'] || 0) > 24_000) problem(413, 'La solicitud excede el tamaño permitido.')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 24_000) problem(413, 'La solicitud excede el tamaño permitido.')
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

async function login(req, res, body) {
  const username = usernameFrom(body.username)
  if (body.accepted !== true || body.version !== legalVersion) problem(400, 'Revisa y acepta los términos de uso vigentes.')
  const password = typeof body.password === 'string' && body.password.length <= 128 ? body.password : ''
  takeLoginAttempt('ip:' + req.socket.remoteAddress, 75)
  const user = read('user', userId(username))
  if (user?.enabled) takeLoginAttempt('user:' + username, 12)
  if (runningLogins >= 4) problem(429, 'Hay varias solicitudes de acceso. Intenta de nuevo.')
  const auth = user?.auth || unknownCredential
  runningLogins++
  let generated
  try { generated = await credential(password, auth.salt) } finally { runningLogins-- }
  if (!user?.enabled || !timingSafeEqual(Buffer.from(generated.digest, 'base64'), Buffer.from(auth.digest, 'base64'))) problem(401, 'Usuario o contraseña incorrectos.')
  loginLimits.delete('user:' + username)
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
  const rate = demandRate()
  const note = string(body.note, 'nota de entrega', 1200, true)
  return {
    id, lines, usd, rate, ves: toVes(usd, rate), status: states[0], operatedOn: registeredOn(body.operatedOn),
    customer: string(body.customer, 'cliente o código', 100),
    vehicle: string(body.vehicle, 'vehículo', 100, true),
    notes: note ? [{ id: randomUUID(), text: note, ...stamp(user) }] : [], ...stamp(user)
  }
}

function githubRepository(value) {
  const repo = string(value, 'repositorio', 140, true)
  if (repo && !/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9._-]{1,100}$/i.test(repo)) problem(400, 'Indica el repositorio en formato propietario/repositorio.')
  if (repo.split('/').some(part => part === '.' || part === '..')) problem(400, 'El nombre del repositorio es inválido.')
  return repo
}

function githubToken() {
  if (demo) return { value: '', source: null }
  const saved = read('settings', 'github-token')
  if (saved?.token) return { value: saved.token, source: 'panel' }
  const fromEnvironment = process.env.GITHUB_TOKEN?.trim()
  return fromEnvironment ? { value: fromEnvironment, source: 'server' } : { value: '', source: null }
}

function githubTokenFrom(value) {
  const token = string(value, 'token de GitHub', 255)
  if (!/^(?:github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) problem(400, 'Ingresa un token de acceso personal de GitHub válido.')
  return token
}

async function githubStatus(repo) {
  if (!repo) problem(409, 'Configura un repositorio para comprobarlo.')
  const headers = { 'User-Agent': 'Auto-Artes-Nexus-Hub', Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
  const token = githubToken().value
  if (token) headers.Authorization = 'Bearer ' + token
  let response
  try {
    response = await fetch('https://api.github.com/repos/' + repo, { headers, signal: AbortSignal.timeout(6000), redirect: 'error' })
  } catch { problem(502, 'GitHub no respondió. Intenta de nuevo.') }
  if (!response.ok) problem(502, response.status === 404 ? 'GitHub no encontró el repositorio con los permisos actuales.' : 'GitHub rechazó la consulta (' + response.status + ').')
  const details = await response.json()
  return { name: details.full_name, branch: details.default_branch, private: details.private, url: 'https://github.com/' + githubRepository(details.full_name) }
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
  const method = req.method
  if (method === 'POST') checkOrigin(req)
  if (method === 'GET' && path === '/api/meta') return metadata()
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
    const payments = all('payment')
    return { orders: all('order').map(record => publicOrder(record, payments, user)) }
  }
  if (method === 'GET' && path === '/api/ledger') {
    requireRole(user, 'admin', 'caja')
    const fromVault = kind => all(kind).map(record => ({ ...record, operatedOn: operationDate(record) }))
    return { payments: fromVault('payment'), expenses: fromVault('expense') }
  }
  if (method === 'GET' && path === '/api/settings') {
    requireRole(user, 'admin')
    const repo = read('settings', 'github')?.repo ?? process.env.GITHUB_REPOSITORY ?? ''
    return { rate: currentRate(), repo: githubRepository(repo), githubTokenSource: githubToken().source, users: all('user').map(accountView) }
  }
  if (method !== 'POST') problem(404, 'Ruta inválida.')
  const body = await jsonBody(req)
  if (path === '/api/orders') {
    requireRole(user, 'admin', 'ventas')
    return publicOrder(createOnce('order', user, body.requestId, id => orderFrom(body, user, id)), all('payment'), user)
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
      return publicOrder(record, all('payment'), user)
    })
  }
  if (path === '/api/payments') {
    requireRole(user, 'admin', 'caja')
    return createOnce('payment', user, body.requestId, id => {
      const record = order(string(body.orderId, 'pedido', 36))
      const totals = money(body, demandRate())
      if (totals.usd > balances(record, all('payment')).due) problem(409, 'El cobro supera el saldo del pedido.')
      return { id, orderId: record.id, operatedOn: registeredOn(body.operatedOn), method: select(body.method, methods, 'medio de pago'), reference: string(body.reference, 'referencia', 80, true), ...totals, ...stamp(user) }
    })
  }
  if (path === '/api/expenses') {
    requireRole(user, 'admin', 'caja')
    return createOnce('expense', user, body.requestId, id => {
      const kind = select(body.kind, ['Gasto', 'Compra'], 'tipo')
      const sku = string(body.sku, 'SKU', 32, true)
      if (sku && !bySku.has(sku)) problem(400, 'Selecciona un SKU del catálogo.')
      return { id, kind, sku, operatedOn: registeredOn(body.operatedOn), concept: string(body.concept, 'concepto', 120), supplier: string(body.supplier, 'proveedor', 100, true), method: select(body.method, methods, 'medio de pago'), ...money(body, demandRate()), ...stamp(user) }
    })
  }
  requireRole(user, 'admin')
  if (path === '/api/settings/rate') {
    const next = { value: rateFrom(body.rate), source: string(body.source, 'fuente de la tasa', 100), ...stamp(user) }
    write('settings', 'rate', next)
    return { rate: next }
  }
  if (path === '/api/settings/github') {
    const repo = githubRepository(body.repo)
    write('settings', 'github', { repo, ...stamp(user) })
    return { repo }
  }
  if (path === '/api/settings/github/token') {
    if (demo) problem(409, 'El guardado de tokens está disponible en el portal operativo.')
    if (body.remove === true) {
      db.prepare('DELETE FROM vault WHERE kind=? AND id=?').run('settings', 'github-token')
    } else {
      write('settings', 'github-token', { token: githubTokenFrom(body.token), ...stamp(user) })
    }
    return { githubTokenSource: githubToken().source }
  }
  if (path === '/api/settings/github/check') {
    const repo = read('settings', 'github')?.repo ?? process.env.GITHUB_REPOSITORY ?? ''
    return githubStatus(githubRepository(repo))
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

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' }
function headers(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  if (!demo) res.setHeader('Strict-Transport-Security', 'max-age=31536000')
}
function respond(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(value))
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
server.requestTimeout = 12_000
server.headersTimeout = 10_000
server.listen(port, bind, () => console.log('Auto Artes' + (demo ? ' · demostración' : '') + ' · puerto ' + server.address().port))
