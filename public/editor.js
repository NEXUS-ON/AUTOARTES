import {officialURL} from './exchange.js'
import { escape as e, usd, option, notice, formData, rateLabel } from './ui.js'
import { caracasDate, operationDateLabel } from './business.js'
const field = (label,html) => '<label class="field"><span>'+label+'</span>'+html+'</label>'
const sectionLabels = {product:'Productos',work:'Trabajos',quote:'Testimonios'}
const saveButton = {product:'Guardar producto',work:'Guardar trabajo',quote:'Guardar testimonio'}
async function encode(file) {
  if (file.size>16000000 || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('Usa un JPG, PNG o WebP de hasta 16 MB.')
  const photo = await createImageBitmap(file)
  try {
    const c=document.createElement('canvas')
    for (const limit of [1600,1200,900,640]) {
      const ratio = Math.min(1,limit/Math.max(photo.width,photo.height))
      c.width=Math.max(1,Math.round(ratio*photo.width)); c.height=Math.max(1,Math.round(ratio*photo.height))
      const context=c.getContext('2d',{alpha:false})
      context.drawImage(photo,0,0,c.width,c.height)
      const data=c.toDataURL('image/jpeg',.84)
      if (data.length<=700000) return data
    }
    throw Error('Reduce el tamaño de la imagen.')
  } finally { photo.close() }
}
export function editPublic(target,type,catalog,request,update,sample) {
  const isProduct = type==='product'
  const isQuote = type==='quote'
  const list = catalog[isProduct?'products':isQuote?'quotes':'works'] || []
  target.innerHTML = '<div class="record-toolbar"><h3 class="panel-title">'+sectionLabels[type]+'</h3><button class="button button-outline" id="new-entry">Agregar</button></div><div id="entry-form"></div><div class="published"></div>'
  const frame = target.querySelector('#entry-form')
  const rows = target.querySelector('.published')
  function open(item = {}) {
    const value = (key,n,required=true)=>'<input name="'+key+'" maxlength="'+n+'" '+(required?'required ':'')+'value="'+e(item[key]||'')+'">'
    const title = field(isQuote?'Nombre público':'Título',value(isQuote?'author':'name',isQuote?60:90))
    const image = field('Foto JPG, PNG o WebP','<input type="file" accept="image/jpeg,image/png,image/webp" name="photo" '+(!isProduct&&!item.photo?'required':'')+'>')
    const product = isProduct ? field('SKU','<input name="sku" required maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]*" value="'+e(item.sku||'')+'" '+(item.sku?'readonly':'')+'>')+
      field('Categoría','<select name="category">'+Object.entries(catalog.categories).map(([k,v])=>option(k,v)).join('')+'</select>')+
      field('Precio en USD','<input name="price" required inputmode="decimal" value="'+(item.cents?(item.cents/100).toFixed(2):'')+'">')+
      field('Unidad',value('unit',64))+field('Descripción','<textarea name="description" required maxlength="600">'+e(item.description)+'</textarea>'):''
    frame.innerHTML='<form class="editor-form"><div class="field-grid">'+title+product+(isQuote?field('Testimonio','<textarea name="text" required maxlength="480">'+e(item.text)+'</textarea>'):image)+'</div><img class="preview-photo" alt="Vista previa" hidden><label class="field check"><input required type="checkbox" name="permission">Tengo permiso para publicar este contenido.</label><div class="form-actions"><button type="submit" class="button button-gold">'+saveButton[type]+'</button><button type="button" class="button button-quiet" data-cancel>Cancelar</button></div><p role="alert" class="form-error"></p></form>'
    const form=frame.querySelector('form')
    if(item.category) form.elements.category.value=item.category
    const preview=form.querySelector('img')
    if (item.photo) { preview.src=item.photo; preview.hidden=false }
    let fileData
    form.elements.photo?.addEventListener('change',()=>{
      const file = form.elements.photo.files[0]
      form.querySelector('[role=alert]').textContent=''
      fileData = file ? encode(file) : Promise.resolve('')
      fileData.then(v=>{preview.hidden=!v; if(v)preview.src=v}).catch(error=>{form.querySelector('[role=alert]').textContent=error.message})
    })
    form.querySelector('[data-cancel]').onclick=()=>frame.replaceChildren()
    const id = item.id || crypto.randomUUID()
    form.onsubmit=async event=>{
      event.preventDefault()
      const btn=form.querySelector('[type=submit]')
      btn.disabled=true
      try {
        const body=formData(form)
        delete body.photo
        if(isProduct && !item.sku && list.some(v=>v.sku===body.sku.toUpperCase())) throw Error('El SKU ya existe. Selecciona Editar.')
        const next=await request('content',{...body,type,id,image:await fileData,authorized:form.elements.permission.checked,edit:!!item.id})
        update(next)
        notice(sample?'Cambio de muestra.':'Publicado.')
      } catch(error) {form.querySelector('[role=alert]').textContent=error.message}
      finally {btn.disabled=false}
    }
    frame.scrollIntoView({block:'nearest'})
  }
  target.querySelector('#new-entry').onclick=()=>open()
  if (!list.length) open()
  for (const item of list) {
    const row=document.createElement('article')
    row.innerHTML=(item.photo?'<img loading="lazy" src="'+e(item.photo)+'" alt="">':'')+'<div><strong>'+e(item.name||item.author)+'</strong><p class="muted">'+(item.sku?e(item.sku)+' · '+usd(item.cents)+(item.sample?' · Muestra':''):e(item.text))+'</p></div><div class="button-row"><button class="button button-outline">Editar</button><button class="button button-quiet">Retirar</button></div>'
    const [edit,remove]=row.querySelectorAll('button')
    edit.onclick=()=>open(item)
    remove.onclick=async()=>{
      if (!confirm('¿Retirar esta publicación? Los registros históricos se conservan.')) return
      try {update(await request('content',{type,id:item.id||item.sku,sku:item.sku,remove:true})); notice('Publicación retirada.')}
      catch (error) { notice(error.message) }
    }
    rows.append(row)
  }
}
export function exchangePanel(target,settings,request,done) {
  const rate=settings.rate
  const auto=rate?.mode==='auto'
  const date=rate?.date || (rate?.at ? caracasDate(rate.at) : caracasDate())
  const info=rate ? (auto?'Automática':'Manual')+' · '+e(rate.source)+' · '+operationDateLabel(date):''
  target.innerHTML='<h3 class="panel-title">Tipo de cambio</h3><div class="exchange-current"><strong>'+(rate&&!settings.unavailable?rateLabel(rate.value):'Sin tasa vigente')+'</strong><p>'+info+'</p>'+(settings.stale?'<p role="alert">Fuente sin conexión. Comprueba la última tasa.</p>':'')+'</div><div class="button-row"><button id="activate-auto" class="button '+(auto?'button-gold':'button-outline')+'">'+(auto?'Actualizar desde el BCV':'Usar tasa automática')+'</button></div><form id="rate-form" class="editor-form"><h4>Tasa manual</h4><div class="field-grid">'+field('Bs. por USD','<input required name="rate" inputmode="decimal" placeholder="0,0000" value="'+(!auto&&rate?String(rate.value/10000).replace('.',','):'')+'">')+field('Fecha valor','<input required type="date" name="date" max="'+caracasDate()+'" value="'+caracasDate()+'">')+field('Referencia opcional','<input name="source" maxlength="100" placeholder="Manual">')+'</div><div class="form-actions"><button type="submit" class="button button-gold">Guardar tasa manual</button></div></form><p class="form-error" role="alert"></p>'
  async function save(path,data){
    const buttons=target.querySelectorAll('button')
    buttons.forEach(b=>b.disabled=true)
    try{
      if(path==='/auto') {
        try {
          const answer=await fetch(officialURL,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(3200)})
          const {promedio,venta,compra,moneda,fuente,fechaActualizacion}=await answer.json()
          data.sourceData={promedio,venta,compra,moneda,fuente,fechaActualizacion}
        }catch{}
      }
      const response=await request('settings/rate'+path,data)
      await done(response.rate)
      notice('Tasa actualizada.')
    }catch(error){target.querySelector('.form-error').textContent=error.message}
    finally{buttons.forEach(b=>b.disabled=false)}
  }
  target.querySelector('#activate-auto').onclick=()=>save('/auto',{})
  target.querySelector('form').onsubmit=event=>{event.preventDefault();save('',formData(event.target))}
}
