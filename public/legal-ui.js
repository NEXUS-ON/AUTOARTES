import { documents } from './legal.js'
import { escape, showDialog } from './ui.js'

export function setupLegal(readMetadata) {
  document.body.addEventListener('click', event => {
    const button = event.target.closest('[data-legal]')
    const doc = button && documents[button.dataset.legal]
    if (!doc) return
    const metadata = readMetadata()
    const contact = metadata.legalContact ? '<p>Canal de Auto Artes: ' + escape(metadata.legalContact) + '</p>' : '<p>Canal de atención pendiente de configuración.</p>'
    showDialog(doc.title, '<div class="legal"><p class="eyebrow">Versión ' + escape(metadata.legalVersion) + ' · Auto Artes · RIF J508126700</p>' + doc.sections.map(([head, copy]) => '<h3>' + escape(head) + '</h3><p>' + escape(copy) + '</p>').join('') + contact + '</div>')
  })
}
