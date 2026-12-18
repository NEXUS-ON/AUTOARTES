export const dialog = document.getElementById('dialog')
const dialogBody = document.getElementById('dialog-body')
const toast = document.getElementById('toast')
let toastTimer

dialog.addEventListener('close', () => {
  if (!dialog.open) {
    dialogBody.replaceChildren()
    document.getElementById('dialog-title').textContent = ''
  }
})

export function escape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char])
}
export const usd = cents => '$' + new Intl.NumberFormat('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents / 100)
export const ves = cents => 'Bs. ' + new Intl.NumberFormat('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents / 100)
export const rateLabel = rate => 'Bs. ' + new Intl.NumberFormat('es-VE',{maximumFractionDigits:4}).format(rate / 10000) + ' por USD'
export const formatterDate = new Intl.DateTimeFormat('es-VE',{dateStyle:'short',timeStyle:'short',timeZone:'America/Caracas'})
export const date = value => value ? formatterDate.format(new Date(value)) : ''
export const orderCode = id => 'AA-' + id.slice(0,8).toUpperCase()

export function showDialog(title, body) {
  document.getElementById('dialog-title').textContent = title
  dialogBody.innerHTML = body
  if (!dialog.open) dialog.showModal()
  return dialogBody
}
export function notice(message) {
  toast.textContent = message
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true }, 3300)
}

export async function api(path,body) {
  const wait = path==='login' ? 45000 : body !== undefined ? 20000 : 4800
  const controller = new AbortController()
  const timer = setTimeout(()=>controller.abort(),wait)
  try {
    return await callApi(path,body,controller.signal)
  } catch(error) {
    if(controller.signal.aborted) throw Error(body === undefined ? 'Tiempo de espera agotado.' : 'No se confirmó el guardado. Revisa el registro antes de volver a intentarlo.')
    throw error
  } finally {clearTimeout(timer)}
}
async function callApi(path, body, signal) {
  let response
  try {
    response = await fetch('/api/' + path, body === undefined ? { signal, cache:'no-store' } : { signal, method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) })
  } catch {
    throw new Error('No se pudo conectar al servidor.')
  }
  let payload
  try { payload = await response.json() }
  catch { throw new Error('El servidor de operaciones no está disponible.') }
  if (!response.ok) throw Object.assign(new Error(payload.error || 'Solicitud incompleta.'), { status:response.status })
  return payload
}
export function formData(form) {
  return Object.fromEntries(new FormData(form))
}
export function option(value, label) { return '<option value="' + escape(value) + '">' + escape(label) + '</option>' }
