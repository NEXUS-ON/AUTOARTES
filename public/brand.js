export const directions = [
  { id: 'gran-turismo', name: 'Gran Turismo', note: 'Identidad aplicada al portal', palette: ['#100E0B','#EAB656','#F2E6CF'], look: 'Negro de taller, oro cálido y una firma inclinada. La tipografía condensada lleva el movimiento del monograma a la rotulación.', uses: 'Barlow Condensed + DM Sans · Fachada, uniformes y portada web', font: '800 116px Barlow', mark: 'speed' },
  { id: 'oro-clasico', name: 'Oro Clásico', note: 'Continuidad con el logo original', palette: ['#100D0A','#F0C26F','#D3A14F'], look: 'Un perfil de carro acompaña la firma de oro. La composición clásica conserva la presencia del logo recibido y eleva el contraste.', uses: 'Georgia + DM Sans · Rótulos, tarjetas y etiquetas', font: 'bold 100px Georgia', mark: 'car' },
  { id: 'carbono', name: 'Carbono', note: 'Identidad técnica', palette: ['#191A1B','#E8B74D','#CCD0D1'], look: 'Gris carbón, geometría precisa y un sello hexagonal. Una dirección para expresar especificaciones y acabados.', uses: 'Monoespaciada + DM Sans · Fichas técnicas, empaques y cotizaciones', font: 'bold 91px monospace', mark: 'hex' },
  { id: 'custom-garage', name: 'Custom Garage', note: 'Identidad de taller', palette: ['#201611','#DF9254','#F3DFC5'], look: 'Cobre tostado, crema y un sello circular. La firma remite a la rotulación de taller y funciona bien a una tinta.', uses: 'Barlow Condensed + DM Sans · Calcomanías, gorras y garantías', font: '800 109px Barlow', mark: 'round' },
  { id: 'night-edition', name: 'Night Edition', note: 'Identidad digital', palette: ['#0D1118','#F6CE76','#99A8BB'], look: 'Un fondo de noche azulado, una firma espaciada y un destello ámbar para destacar iluminación y sonido.', uses: 'DM Sans + Barlow Condensed · Redes, portadas y displays', font: '700 81px DM', mark: 'signal' }
]
const logoCaption = 'PAPEL AHUMADO  ·  ACCESORIOS  ·  ILUMINACIÓN  ·  SONIDO'

function polygon(ctx, points) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.closePath()
}
function symbol(ctx, shape) {
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (shape === 'speed') {
    for (const points of [
      [[-57,36],[-23,-42],[-3,-42],[-33,36]],
      [[-21,36],[13,-42],[33,-42],[3,36]],
      [[16,36],[33,-6],[53,-6],[37,36]],
      [[5,20],[12,5],[34,5],[27,20]]
    ]) { polygon(ctx, points); ctx.fill() }
    return
  }
  if (shape === 'car') {
    ctx.beginPath()
    ctx.moveTo(-90,19); ctx.lineTo(-69,6); ctx.bezierCurveTo(-43,2,-27,-29,3,-30)
    ctx.bezierCurveTo(43,-34,61,-15,75,1); ctx.quadraticCurveTo(97,5,111,19)
    ctx.lineTo(91,21); ctx.moveTo(-84,20); ctx.lineTo(-54,20); ctx.moveTo(-19,20); ctx.lineTo(63,20)
    ctx.stroke()
    return
  }
  if (shape === 'hex') {
    polygon(ctx, [[0,-52],[49,-25],[49,25],[0,52],[-49,25],[-49,-25]]); ctx.stroke()
    ctx.font = '800 45px Barlow'; ctx.fillText('AA',0,3)
    return
  }
  if (shape === 'round') {
    ctx.beginPath(); ctx.arc(0,0,50,0,Math.PI*2); ctx.stroke()
    ctx.setLineDash([2,5]); ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0,0,41,0,Math.PI*2); ctx.stroke(); ctx.setLineDash([])
    ctx.font = '800 48px Barlow'; ctx.fillText('AA',0,2)
    return
  }
  ctx.beginPath()
  ctx.moveTo(-70,24); ctx.lineTo(-41,24); ctx.lineTo(-20,-23); ctx.lineTo(0,28)
  ctx.lineTo(26,-30); ctx.lineTo(38,-6); ctx.lineTo(69,-6); ctx.stroke()
  ctx.beginPath(); ctx.arc(68,-6,5,0,Math.PI*2); ctx.fill()
}
export function paintLogo(canvas, brand, mode, light) {
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.save()
  ctx.scale(canvas.width / 1000, canvas.height / 560)
  const ink = light ? '#211707' : '#FCF3E2'
  const gold = light ? '#744a11' : brand.palette[1]
  const accent = mode === 'monocromo' ? ink : gold
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = accent
  ctx.strokeStyle = accent
  ctx.save()
  ctx.translate(500, mode === 'monograma' ? 280 : 180)
  if (mode === 'monograma') ctx.scale(3.55,3.55)
  symbol(ctx, brand.mark)
  ctx.restore()
  if (mode !== 'monograma') {
    ctx.fillStyle = mode === 'monocromo' || brand.mark !== 'car' ? ink : accent
    ctx.font = brand.font
    if (brand.mark === 'signal') ctx.letterSpacing = '11px'
    ctx.fillText('AUTO ARTES',500,289,780)
    ctx.letterSpacing = '0px'
    ctx.fillStyle = accent
    ctx.font = '700 15px DM'
    ctx.letterSpacing = '2px'
    ctx.fillText(logoCaption,500,362,865)
  }
  ctx.restore()
}
export async function setupBrand(doc = document) {
  const $ = id => doc.getElementById(id)
  const tabs = $('brand-tabs')
  if (!tabs) return
  const canvas = $('brand-canvas')
  const modes = $('brand-modes')
  let selected = directions[0]
  let mode = 'principal'
  let light = true
  let toastTimer

  function notice(text) {
    const toast = $('toast')
    if (!toast) return
    toast.textContent = text
    toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.hidden = true }, 2500)
  }
  function display() {
    $('brand-tag').textContent = selected.note
    $('brand-name').textContent = selected.name
    $('brand-desc').textContent = selected.look
    $('brand-use').textContent = selected.uses
    $('brand-visual').classList.toggle('light', light)
    canvas.setAttribute('aria-label', 'Logo Auto Artes: ' + selected.name + ', ' + mode)
    $('brand-background').textContent = light ? 'Fondo oscuro' : 'Fondo claro'
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.brand === selected.id))
    for (const button of modes.children) button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    const palette = $('brand-palette')
    palette.replaceChildren()
    for (const code of selected.palette) {
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'swatch'
      button.title = 'Copiar ' + code
      const chip = doc.createElement('canvas')
      chip.width = chip.height = 18
      chip.setAttribute('aria-hidden', 'true')
      const context = chip.getContext('2d')
      context.fillStyle = code
      context.fillRect(0,0,18,18)
      button.append(chip, code)
      button.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(code); notice('Color copiado: ' + code) }
        catch { notice('Color: ' + code) }
      })
      palette.append(button)
    }
    paintLogo(canvas, selected, mode, light)
  }
  for (const brand of directions) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.brand = brand.id
    button.textContent = brand.name
    button.addEventListener('click', () => { selected = brand; display() })
    tabs.append(button)
  }
  modes.addEventListener('click', event => {
    const candidate = event.target.closest('[data-mode]')
    if (candidate) { mode = candidate.dataset.mode; display() }
  })
  $('brand-background').addEventListener('click', () => { light = !light; display() })
  $('brand-export').addEventListener('click', () => {
    const file = doc.createElement('canvas')
    file.width = 2000
    file.height = 1120
    paintLogo(file, selected, mode, light)
    const name = 'auto-artes-' + selected.id + '-' + mode + (light ? '-fondo-claro' : '-fondo-oscuro') + '.png'
    file.toBlob(blob => {
      if (!blob) return notice('No se pudo crear el archivo PNG.')
      const link = doc.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = name
      doc.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 2000)
    })
  })
  await Promise.allSettled([doc.fonts.load('800 32px Barlow'), doc.fonts.load('700 18px DM')])
  display()
}
