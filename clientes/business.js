const businessClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit'
})

export function caracasDate(value = new Date()) {
  const parts = Object.fromEntries(businessClock.formatToParts(new Date(value)).map(({ type, value }) => [type, value]))
  return parts.year + '-' + parts.month + '-' + parts.day
}

export function validBusinessDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false
  const parsed = new Date(value + 'T12:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function shiftBusinessDate(value, days) {
  const date = new Date(value + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function operationDate(row) {
  return row.operatedOn || caracasDate(row.at)
}

export function operationDateLabel(value) {
  if (!value) return ''
  const [year, month, day] = value.split('-')
  return day + '/' + month + '/' + year
}

export function newestFirst(left, right) {
  return operationDate(right).localeCompare(operationDate(left)) || right.at.localeCompare(left.at)
}
