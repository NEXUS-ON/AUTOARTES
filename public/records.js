import { caracasDate, newestFirst, operationDate, operationDateLabel, shiftBusinessDate } from './business.js'
import { escape as e } from './ui.js'

export function createPeriodFilter() {
  let from = ''
  let to = ''

  function controls() {
    return '<div class="period-filters" aria-label="Rango de fechas">' +
      '<label class="field"><span>Desde</span><input type="date" name="date-from" value="' + e(from) + '"></label>' +
      '<label class="field"><span>Hasta</span><input type="date" name="date-to" value="' + e(to) + '"></label>' +
      '<div class="period-shortcuts"><button type="button" class="button button-quiet" data-period="week">Últimos 7 días</button>' +
      '<button type="button" class="button button-quiet" data-period="clear">Todas las fechas</button></div>' +
      '<p class="form-error period-error" aria-live="polite"></p></div>'
  }
  function bind(target, update) {
    const panel = target.querySelector('.period-filters')
    const start = panel.querySelector('[name=date-from]')
    const end = panel.querySelector('[name=date-to]')
    const error = panel.querySelector('.period-error')
    function change() {
      from = start.value
      to = end.value
      error.textContent = invalid() ? 'La fecha inicial debe ser anterior o igual a la fecha final.' : ''
      update()
    }
    start.addEventListener('input', change)
    end.addEventListener('input', change)
    panel.querySelector('[data-period=week]').addEventListener('click', () => {
      end.value = caracasDate()
      start.value = shiftBusinessDate(end.value, -6)
      change()
    })
    panel.querySelector('[data-period=clear]').addEventListener('click', () => {
      start.value = ''
      end.value = ''
      change()
    })
    change()
  }
  function invalid() { return Boolean(from && to && from > to) }
  function select(rows) {
    if (invalid()) return []
    return rows.filter(row => {
      const day = operationDate(row)
      return (!from || day >= from) && (!to || day <= to)
    }).sort(newestFirst)
  }
  function label() {
    if (from && to) return operationDateLabel(from) + ' – ' + operationDateLabel(to)
    if (from) return 'Desde ' + operationDateLabel(from)
    if (to) return 'Hasta ' + operationDateLabel(to)
    return 'Todas las fechas'
  }
  return { controls, bind, select, label }
}
