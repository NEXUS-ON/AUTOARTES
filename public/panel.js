import { createRecordsDemo, recordsDemoMeta } from './demo-records.js'
import { setupOperations } from './ops.js'
import { setupLegal } from './legal-ui.js'
import { api } from './ui.js'

const root = document.getElementById('ops-root')
let metadata = recordsDemoMeta
setupLegal(() => metadata)

try {
  const response = await fetch(new URL('./catalog-data.json',import.meta.url))
  if (!response.ok) throw new Error('Catálogo no disponible.')
  const catalog = await response.json()
  const forceSample = new URLSearchParams(location.search).get('muestra') === '1' && (await api('meta').catch(()=>({}))).demo
  if (!forceSample) {
    metadata = await api('meta')
    Object.assign(catalog,await api('content').catch(()=>({})))
    await setupOperations({ catalog, meta:metadata, onMeta:value => { metadata = value } })
  } else {
    await setupOperations({ catalog, meta:metadata, onMeta:() => {}, request:createRecordsDemo(catalog), sample:true })
  }
} catch {
  root.innerHTML = '<div class="ops-surface"><p>Para consultar registros del equipo, inicia el servidor del proyecto.</p><a class="button button-outline" href="panel.html?muestra=1">Abrir panel de muestra</a></div>'
  root.setAttribute('aria-busy','false')
}
