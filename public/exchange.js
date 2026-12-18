import { caracasDate, validBusinessDate, shiftBusinessDate } from './business.js'

// Adaptador de los dos formatos que admite CxC y Comisiones.
export const officialURL = 'https://ve.dolarapi.com/v1/dolares/oficial'
export function normalizeRate(data, today = caracasDate()) {
  const local = data?.tasas?.usd != null
  if (!local && (data?.moneda && data.moneda !== 'USD' || data?.fuente && data.fuente !== 'oficial')) throw new Error('Divisa incorrecta.')
  const raw = local ? data.tasas.usd : data?.promedio || data?.venta || data?.compra
  const n = Number(String(raw).trim().replace(',','.'))
  const date = String(local ? data.fecha_valor : data?.fechaActualizacion).slice(0,10)
  const value = Math.round(n * 10000)
  if (!Number.isSafeInteger(value) || value <= 0 || value > 100_000_000 ||
      !validBusinessDate(date) || date > today || date < shiftBusinessDate(today,-7)) throw new Error('Tasa o fecha fuera de rango.')
  return { value, date, mode:'auto', source:local ? 'BCV · CxC' : 'BCV vía DolarApi', at:new Date().toISOString() }
}
export async function fetchRate(url = officialURL) {
  const response = await fetch(url, { signal:AbortSignal.timeout(5500), cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error' })
  if (!response.ok) throw new Error('Fuente no disponible.')
  return normalizeRate(await response.json())
}
export function displayDate(date) { return date ? date.split('-').reverse().join('/') : '' }
export function manualValue(raw) {
  const text = String(raw ?? '').trim().replace(',','.')
  const cents = Math.round(Number(text) * 10000)
  if (!/^\d{1,5}(?:\.\d{1,4})?$/.test(text) || cents < 1 || cents > 100_000_000) throw new Error('Indica una tasa positiva con hasta 4 decimales.')
  return cents
}
