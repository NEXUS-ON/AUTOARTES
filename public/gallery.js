const projects = [
  { title:'Aplicación de papel ahumado', description:'Película para cristales, con atención al borde y al acabado.' },
  { title:'Accesorios para el interior', description:'Alfombras termoformadas y accesorios elegidos según el vehículo.' },
  { title:'Iluminación LED', description:'Actualización de luminarias y comprobación de compatibilidad.' },
  { title:'Sonido automotriz', description:'Integración de parlantes y subwoofer en el espacio del vehículo.' }
]

export function setupGallery(gallery) {
  const tiles = [...gallery.querySelectorAll('[data-work]')]
  const photos = [...gallery.querySelectorAll('[data-work-photo]')]
  const title = gallery.querySelector('#work-title')
  const description = gallery.querySelector('#work-description')
  let selected = 0

  function select(index) {
    selected = (index + projects.length) % projects.length
    title.textContent = projects[selected].title
    description.textContent = projects[selected].description
    tiles.forEach((tile, position) => tile.setAttribute('aria-pressed',String(position === selected)))
    photos.forEach((photo, position) => {
      photo.classList.toggle('is-current', position === selected)
      photo.setAttribute('aria-hidden',String(position !== selected))
    })
  }
  tiles.forEach((tile, index) => tile.addEventListener('click', () => select(index)))
  gallery.querySelector('[data-work-prev]').addEventListener('click', () => select(selected - 1))
  gallery.querySelector('[data-work-next]').addEventListener('click', () => select(selected + 1))
}
