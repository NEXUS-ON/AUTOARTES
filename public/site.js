import { setupLegal } from './legal-ui.js'
import { setupGallery } from './gallery.js'
import { displayDate,fetchRate } from './exchange.js'
import { api, escape, showDialog, usd, ves, rateLabel } from './ui.js'

const $ = id => document.getElementById(id)
const slides = [
  ['PAPEL','AHUMADO','hero','peliculas'],
  ['ACCESORIOS','PARA TU AUTO','accesorios','accesorios'],
  ['ILUMINACIÓN','LED','iluminacion','iluminacion'],
  ['SONIDO','AUTOMOTRIZ','sonido','sonido']
]
let slide = 0
let filter = ''
let query = ''
let catalog = { categories:{}, products:[] }
let meta = { rate:null, legalVersion:'1.2', legalContact:'0424 163 8493' }

function setSlide(index) {
  slide = (index + slides.length) % slides.length
  const [line1, line2, photo, category] = slides[slide]
  $('hero-title').innerHTML = escape(line1) + '<br><em>' + escape(line2) + '</em>'
  $('hero-image').src = 'assets/' + photo + '.webp'
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for(const node of [$('hero-image'),$('hero-title')]) node.animate([{opacity:.42},{opacity:1}], {duration:340,easing:'ease-out'})
  }
  $('hero-image').classList.toggle('secondary', slide !== 0)
  $('hero-link').dataset.filter = category
  $('slide-count').innerHTML = '0' + (slide + 1) + ' <small>/ 0' + slides.length + '</small>'
}
$('slide-prev').addEventListener('click', () => setSlide(slide - 1))
$('slide-next').addEventListener('click', () => setSlide(slide + 1))
$('hero-link').addEventListener('click', event => {
  $('catalog-search').value = query = ''
  setFilter(event.currentTarget.dataset.filter || '')
})

function normalize(text) { return text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'') }
function productView(item) {
  return '<article class="product">'+(item.photo?'<img loading="lazy" src="'+escape(item.photo)+'" alt="">':'')+'<p class="eyebrow">' + escape(catalog.categories[item.category]) + '</p><h3>' + escape(item.name) + '</h3><span class="muted">' + escape(item.sku) + (item.sample!==false?' · Muestra':'') + '</span><p class="price">' + usd(item.cents) + '<small>' + (meta.rate ? ves(Math.round(item.cents * meta.rate.value / 10000)) : 'Tasa sin configurar') + '</small></p><button type="button" data-product="' + item.sku + '">Ver detalle <span class="arrow-ne" aria-hidden="true"></span></button></article>'
}
function products() {
  const rate = meta.rate
  $('catalog-rate').textContent = rate ? rateLabel(rate.value)+' · '+rate.source+' · '+displayDate(rate.date)+(rate.stale?' · Última consulta disponible':'') : 'Conversión a bolívares pendiente de tasa.'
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
  $('catalog-search').value = query = ''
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
  if (product) showDialog(product.name, '<p class="eyebrow">' + escape(catalog.categories[product.category]) + ' · ' + escape(sku) + '</p><p>' + escape(product.description) + '</p><p class="price">' + usd(product.cents) + '<small>' + (meta.rate ? ves(Math.round(product.cents * meta.rate.value / 10000)) + ' · ' : '') + escape(product.unit) + (product.sample!==false?' · Muestra':'') + '</small></p><a class="button button-gold" href="tel:+584241638493">Llamar para consultar <span class="arrow-ne" aria-hidden="true"></span></a>')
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



const catalogRequest = api('content').catch(async()=>{
  const response=await fetch(new URL('./catalog-data.json',import.meta.url))
  if (!response.ok) throw new Error('Catálogo no disponible.')
  return response.json()
})
async function updateRate() {
  try { meta=await api('meta'); if (!meta.rate && meta.hosted) meta.rate=await fetchRate() }
  catch {
    try { meta.rate=await fetchRate() } catch { if(meta.rate) meta.rate.stale=true }
  }
  if (catalog.products.length) products()
}
updateRate()
setInterval(()=>{if(!document.hidden) updateRate()},300000)
try {
  catalog=await catalogRequest
  $('filters').innerHTML = [['','Todos'],...Object.entries(catalog.categories)].map(([key,title]) => '<button type="button" data-category="' + key + '">' + escape(title) + '</button>').join('')
  setFilter(filter)
} catch { $('catalog-rate').textContent='Catálogo temporalmente fuera de servicio.' }
setupGallery($('work-gallery'),catalog.works)
if(catalog.quotes?.length) {
  const section=document.createElement('section')
  section.className='wrap quotes'
  section.id='testimonios'
  section.innerHTML='<div class="section-top"><h2>TESTIMONIOS</h2></div>'+catalog.quotes.map(item=>'<figure><blockquote>“'+escape(item.text)+'”</blockquote><figcaption>'+escape(item.author)+'</figcaption></figure>').join('')
  $('trabajos').after(section)
}
