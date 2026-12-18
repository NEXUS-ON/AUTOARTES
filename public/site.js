import { setupBrand } from './brand.js'
import { setupLegal } from './legal-ui.js'
import { setupGallery } from './gallery.js'
import { api, escape, showDialog, usd, ves, rateLabel } from './ui.js'

const $ = id => document.getElementById(id)
const slides = [
  ['ESTÉTICA AUTOMOTRIZ','EL CARÁCTER ESTÁ','EN EL DETALLE.','Papel ahumado, accesorios, iluminación y sonido.\nPersonaliza tu vehículo en Auto Artes.','hero',''],
  ['PAPEL AHUMADO','OTRA FORMA','DE VER TU AUTO.','Explora las películas para cristales y sus tonos de referencia.','peliculas','peliculas'],
  ['ILUMINACIÓN AUTOMOTRIZ','CADA LUZ','MARCA EL CAMINO.','Encuentra kits LED y luz ambiental para tu vehículo.','iluminacion','iluminacion']
]
let slide = 0
let filter = ''
let query = ''
let catalog = { categories:{}, products:[] }
let meta = { rate:{ value:1000000, source:'Ejemplo de demostración' }, legalVersion:'1.2', legalContact:'0424 163 8493' }

function setSlide(index) {
  slide = (index + slides.length) % slides.length
  const [tag, line1, line2, description, photo, category] = slides[slide]
  $('hero-tag').textContent = tag
  $('hero-title').innerHTML = escape(line1) + '<br><em>' + escape(line2) + '</em>'
  $('hero-desc').innerHTML = escape(description).replaceAll('\n','<br>')
  $('hero-image').src = 'assets/' + photo + '.webp'
  $('hero-image').classList.toggle('secondary', slide !== 0)
  $('hero-link').dataset.filter = category
  $('slide-count').innerHTML = '0' + (slide + 1) + ' <small>/ 0' + slides.length + '</small>'
}
$('slide-prev').addEventListener('click', () => setSlide(slide - 1))
$('slide-next').addEventListener('click', () => setSlide(slide + 1))
$('hero-link').addEventListener('click', event => setFilter(event.currentTarget.dataset.filter || ''))

function normalize(text) { return text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'') }
function productView(item) {
  return '<article class="product"><p class="eyebrow">' + escape(catalog.categories[item.category]) + '</p><h3>' + escape(item.name) + '</h3><span class="muted">' + escape(item.sku) + '</span><p class="price">' + usd(item.cents) + '<small>' + (meta.rate ? ves(Math.round(item.cents * meta.rate.value / 10000)) : 'Tasa sin configurar') + '</small></p><button type="button" data-product="' + item.sku + '">Ver detalle <span class="arrow-ne" aria-hidden="true"></span></button></article>'
}
function products() {
  const rate = meta.rate
  $('catalog-rate').textContent = rate ? 'Precios de muestra · Tasa ' + rateLabel(rate.value) + ' · ' + rate.source : 'Precios de muestra · Conversión a bolívares pendiente de tasa.'
  const search = normalize(query)
  const results = catalog.products.filter(item => (!filter || item.category === filter) && normalize(item.name + ' ' + item.sku + ' ' + catalog.categories[item.category]).includes(search))
  $('product-list').innerHTML = results.length ? results.map(productView).join('') : '<p class="muted">No hay productos con ese filtro.</p>'
}
function setFilter(value) {
  filter = value
  for (const button of document.querySelectorAll('[data-category]')) button.setAttribute('aria-pressed',String(button.dataset.category === filter))
  products()
}
$('all-products').addEventListener('click', () => {
  query = ''
  $('catalog-search').value = ''
  setFilter('')
})
$('categories').addEventListener('click', event => {
  const button = event.target.closest('[data-category]')
  if (!button) return
  setFilter(button.dataset.category)
  $('productos').scrollIntoView()
})
$('filters').addEventListener('click', event => {
  const button = event.target.closest('[data-category]')
  if (button) setFilter(button.dataset.category)
})
$('catalog-search').addEventListener('input', event => { query = event.target.value.trim(); products() })
$('product-list').addEventListener('click', event => {
  const sku = event.target.closest('[data-product]')?.dataset.product
  const product = catalog.products.find(item => item.sku === sku)
  if (product) showDialog(product.name, '<p class="eyebrow">' + escape(catalog.categories[product.category]) + ' · ' + escape(sku) + '</p><p>' + escape(product.description) + '</p><p class="price">' + usd(product.cents) + '<small>' + (meta.rate ? ves(Math.round(product.cents * meta.rate.value / 10000)) + ' · ' : '') + escape(product.unit) + '</small></p><a class="button button-gold" href="tel:+584241638493">Llamar para consultar <span class="arrow-ne" aria-hidden="true"></span></a>')
})
setupLegal(() => meta)
function navState() {
  const current = location.hash === '#productos' ? '#catalogo' : location.hash || '#inicio'
  for (const node of document.querySelectorAll('.head nav a')) {
    if (node.getAttribute('href') === current) node.setAttribute('aria-current','location')
    else node.removeAttribute('aria-current')
  }
}
window.addEventListener('hashchange', navState)
navState()
setupGallery($('work-gallery'))
setupBrand()

const catalogRequest = fetch(new URL('./catalog-data.json',import.meta.url)).then(response => {
  if (!response.ok) throw new Error('Catálogo no disponible.')
  return response.json()
})
const metaRequest = ['http:','https:'].includes(location.protocol) ? api('meta').catch(() => null) : Promise.resolve(null)
const [data, settings] = await Promise.allSettled([catalogRequest, metaRequest])
if (data.status === 'fulfilled') {
  catalog = data.value
  $('filters').innerHTML = [['','Todos'],...Object.entries(catalog.categories)].map(([key,title]) => '<button type="button" data-category="' + key + '">' + escape(title) + '</button>').join('')
} else $('catalog-rate').textContent = 'El catálogo requiere un servidor HTTP para cargar.'
if (settings.status === 'fulfilled' && settings.value) meta = settings.value
if (data.status === 'fulfilled') setFilter('')
