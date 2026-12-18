const projects = [
  { title:'Papel ahumado' },
  { title:'Accesorios para el interior' },
  { title:'Iluminación LED' },
  { title:'Sonido automotriz' }
]

export function setupGallery(gallery, works=[]) {
  if(works.length) {
    projects.splice(0,projects.length,...works.map(item=>({title:item.name})))
    const images=gallery.querySelector('.work-images')
    const choices=gallery.querySelector('.work-choices')
    images.replaceChildren()
    choices.replaceChildren()
    for(const item of works) {
      const photo=new Image()
      photo.dataset.workPhoto=''
      photo.src=item.photo
      photo.alt=item.name
      photo.loading='lazy'
      images.append(photo)
      const button=document.createElement('button')
      button.type='button'
      button.dataset.work=''
      const thumb=photo.cloneNode()
      thumb.alt=''
      thumb.removeAttribute('data-work-photo')
      const span=document.createElement('span')
      span.textContent=item.name
      button.append(thumb,span)
      choices.append(button)
    }
    document.querySelector('#trabajos .section-desc')?.remove()
  }
  const tiles = [...gallery.querySelectorAll('[data-work]')]
  const photos = [...gallery.querySelectorAll('[data-work-photo]')]
  const title = gallery.querySelector('#work-title')
  let selected = 0

  function select(index) {
    selected = (index + projects.length) % projects.length
    title.textContent = projects[selected].title
    tiles.forEach((tile, position) => tile.setAttribute('aria-pressed',String(position === selected)))
    photos.forEach((photo, position) => {
      photo.classList.toggle('is-current', position === selected)
      photo.setAttribute('aria-hidden',String(position !== selected))
    })
  }
  select(0)
  tiles.forEach((tile, index) => tile.addEventListener('click', () => select(index)))
  gallery.querySelector('[data-work-prev]').addEventListener('click', () => select(selected - 1))
  gallery.querySelector('[data-work-next]').addEventListener('click', () => select(selected + 1))
}
