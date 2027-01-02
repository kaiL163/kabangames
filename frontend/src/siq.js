let files=new Map()
// The opened file and the server id of its pack. They let the tab continue after a reload.
let opened=null,claimed='',restoring=null

function database(action){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('kaban-sigame',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('pack')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const request=action(open.result.transaction('pack','readwrite').objectStore('pack'))
      request.onsuccess=()=>{resolve(request.result);open.result.close()}
      request.onerror=()=>{reject(request.error);open.result.close()}
    }
  })
}

// Check that the files in memory belong to this pack, or reopen the pack saved in the browser.
export async function claimFiles(id){
  if(files.size&&!claimed){
    claimed=id
    const file=opened
    if(file)database(store=>store.put({id,file},'current')).catch(()=>{})
  }
  if(files.size&&claimed===id)return true
  restoring??=(async()=>{
    const saved=await database(store=>store.get('current'))
    if(saved?.id!==id)return false
    await readPack(saved.file)
    claimed=id
    return true
  })().catch(()=>false).finally(()=>{restoring=null})
  return restoring
}

export const mediaSlot=({board,cell,item})=>(cell<0?'final'+(-1-cell):board+'-'+cell)+'-'+item

export async function openFile(slot){
  const entry=files.get(slot)
  if(!entry)throw Error('Ведущему нужно снова открыть пак')
  const {BlobWriter}=await import('@zip.js/zip.js')
  return entry.getData(new BlobWriter())
}

const normalize = name => {
  try { return decodeURIComponent(name).toLowerCase() } catch { return name.toLowerCase() }
}
const folders = { image:'Images', audio:'Audio', voice:'Audio', video:'Video', html:'Html' }
const elements = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag))
const text = node => node?.textContent.trim() || ''

// SIQ 4 uses seconds on atoms. SIQ 5 durations are HH:MM:SS.
function seconds(value){
  if(!value)return 0
  const parts=value.trim().replace(',','.').split(':')
  if(parts.length>3||parts.some(part=>!/^\d+(\.\d+)?$/.test(part)))return 0
  return Math.min(3600,parts.reduce((sum,n)=>sum*60+Number(n),0))
}

export function questionTime(q,items,params){
  const explicit=seconds(q.getAttribute('time'))||seconds(q.getAttribute('duration'))||
    seconds(text(params.find(p=>['thinkTime','thinkingTime','time'].includes(p.getAttribute('name')))))
  if(explicit)return explicit
  let cursor=0,end=0
  for(const item of items){
    const type=item.getAttribute('type')
    if(type==='marker')break
    const length=seconds(item.getAttribute('duration'))||seconds(item.getAttribute('time'))||
      (type==='pause'?seconds(text(item)):0)
    end=Math.max(end,cursor+length)
    if(!['false','0'].includes(item.getAttribute('waitForFinish')?.toLowerCase()))cursor+=length
  }
  return end?Math.min(3600,end):null
}

const maxFile=24*1024*1024
const kinds=['simple','stake','stakeAll','secret','secretPublicPrice','secretNoQuestion','noRisk','forAll']
const aliases={auction:'stake',sponsored:'noRisk',forYourself:'noRisk',cat:'secret',withButton:'simple','':'simple'}

function roundPrices(round){
  const prices=elements(round,'question').map(q=>parseInt(q.getAttribute('price'),10)).filter(n=>n>0&&n<=1000000)
  return prices.length?[Math.min(...prices),Math.max(...prices)]:null
}

function secretPrices(param,round){
  // SIQ 5 keeps the range in a nested <numberSet>, older packs in the param itself.
  const node=param&&(elements(param,'numberSet')[0]||param)
  const nums=text(node).match(/\d+/g)?.map(Number) || []
  let lo=Number(node?.getAttribute('minimum')??nums[0])
  let hi=Number(node?.getAttribute('maximum')??nums[1]??lo)
  let step=Number(node?.getAttribute('step')??nums[2])
  // 0–0 means a choice between the cheapest and the dearest question of the round.
  if(node&&lo===0&&hi===0&&round){[lo,hi]=round;step=0}
  step=step||hi-lo||1
  const prices=[]
  if(step>0 && lo>=0 && hi<=1000000)for(let n=lo;n<=hi && prices.length<101;n+=step)prices.push(n)
  return prices
}

const optionText=o=>[o.label,o.text].filter(Boolean).join(' · ')

function readQuestion(q,{entries,final,range}){
  const params=elements(q,'param')
  const param=name=>params.find(p=>p.getAttribute('name')===name)
  const value=name=>text(param(name))
  const type=q.getAttribute('type') || elements(q,'type')[0]?.getAttribute('name') || 'simple'
  const notes=[]
  let kind=Object.hasOwn(aliases,type)?aliases[type]:type
  if(type==='bagcat')kind=value('knows')==='before'?'secretPublicPrice':value('knows')==='never'?'secretNoQuestion':'secret'
  if(!kinds.includes(kind)){notes.push('неизвестный тип «'+type+'», сыграет как обычный');kind='simple'}
  if(final)kind='stakeAll'
  const part=param('question')
  const items=part ? elements(part,'item') : elements(q,'atom')
  const lines=[], media=[], local=[]
  // Returns a reason when the file can't be played.
  function attach(item,type){
    const name=text(item).replace(/^@/,'')
    if(/^https?:/i.test(name))return 'файл по ссылке не поддерживается'
    const entry=entries.get(normalize(folders[type]+'/'+name))
    if(!entry)return 'нет файла «'+name.slice(0,80)+'»'
    if(entry.uncompressedSize>maxFile)return 'файл больше 24 МБ'
    if(media.length>=16)return 'слишком много файлов'
    local.push(entry)
    media.push(type==='voice'?'audio':type)
  }
  // Old packs keep the answer after a marker in the same list.
  const marker=items.findIndex(i=>i.getAttribute('type')==='marker')
  const answerItems=param('answer')?elements(param('answer'),'item'):marker<0?[]:items.slice(marker+1)
  for(const item of marker<0?items:items.slice(0,marker)){
    const type=item.getAttribute('type') || 'text'
    if(type==='text'||type==='say')lines.push(text(item))
    else if(Object.hasOwn(folders,type)){
      const reason=attach(item,type)
      if(reason)return {reason}
    }else if(type!=='pause')return {reason:'формат «'+type+'» не поддерживается'}
  }
  const shown=media.length
  const question=lines.join('\n')
  const answers=elements(elements(q,'right')[0]||q,'answer').map(text).filter(Boolean)
  const data={think:questionTime(q,items,params),kind,theme:value('theme').slice(0,160),
    prices:secretPrices(param('price')||param('cost'),range),
    exclude:value('selectionMode')==='exceptCurrent'||value('self')==='false'||type==='cat',
    question:question.slice(0,4000),price:Math.min(1000000,Math.max(0,parseInt(q.getAttribute('price'),10)||0)),
    limit:seconds(value('answerDuration'))||null,media}
  if(kind==='secretNoQuestion')return {data:{...data,answer:'Бонус без вопроса'},local,note:notes.join(', ')}
  if(!question&&!media.length)return {reason:'пустой вопрос'}
  if(!answers.length)return {reason:'не указан правильный ответ'}
  let answer=answers.join(' / ')
  const answerType=value('answerType')
  if(answerType==='select'){
    const group=param('answerOptions')
    const options=[]
    for(const node of group?elements(group,'param'):[]){
      const item=elements(node,'item')[0]
      const option={label:(node.getAttribute('name')||'').trim(),text:'',media:null}
      const type=item?.getAttribute('type')||'text'
      if(type==='text')option.text=text(item).slice(0,500)
      else if(Object.hasOwn(folders,type)){
        const reason=attach(item,type)
        if(reason)return {reason}
        option.media=media.length-1
      }else return {reason:'формат «'+type+'» не поддерживается'}
      options.push(option)
    }
    const labels=options.map(o=>o.label)
    if(options.length<2||options.length>12||new Set(labels).size!==labels.length||labels.some(l=>!l||l.length>40))
      return {reason:'некорректные варианты ответа'}
    // The format stores the option label, but people also type the option text there.
    const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
    const right=options.find(o=>o.label===answers[0])||options.find(o=>same(o.label,answers[0]))||options.find(o=>same(o.text,answers[0]))
    if(!right)return {reason:'правильный ответ не совпадает с вариантами'}
    Object.assign(data,{options,right:right.label})
    answer=optionText(right)
  }else if(answerType==='number'||answerType==='point'){
    const right=answers[0].replace(/\s/g,'')
    const deviation=Math.min(1e9,Math.max(0,Number(value('answerDeviation').replace(',','.'))||0))
    const number=right.replace(',','.')
    const [x,y,aspect]=right.split(',')
    const share=n=>/^\d{1,4}(\.\d{1,20})?$/.test(n||'')&&Number(n)<=1
    if(answerType==='number'){
      if(/^[+-]?\d{1,15}(\.\d{1,9})?$/.test(number)){
        Object.assign(data,{mode:'number',right:number,deviation})
        answer=right+(deviation?' (±'+deviation+')':'')
      }else notes.push('в ответе не число, сыграет как обычный')
    }else if(!media.slice(0,shown).includes('image'))return {reason:'нет картинки для точки'}
    else if(!share(x)||!share(y))return {reason:'не указана точка на картинке'}
    else{
      Object.assign(data,{mode:'point',right:[x,y,/^\d{1,4}(\.\d{1,20})?$/.test(aspect||'')?aspect:1].join(','),deviation})
      answer='Точка на картинке'
    }
  }
  const comment=[]
  let length=0
  data.reveal=media.length
  for(const item of answerItems){
    const type=item.getAttribute('type') || 'text'
    if(type==='text'||type==='say')comment.push(text(item))
    else if(Object.hasOwn(folders,type)){
      const reason=attach(item,type)
      if(reason)notes.push('медиа в ответе — '+reason)
      else length=Math.max(length,type==='image'?5:15)
    }else if(type!=='pause')notes.push('ответ в формате «'+type+'» не показывается')
  }
  data.comment=comment.filter(line=>line&&line!==answer).join('\n').slice(0,2000)
  data.showtime=length?Math.min(120,questionTime(q.ownerDocument.createElement('empty'),answerItems,[])||length):null
  return {data:{...data,answer:answer.slice(0,2000)},local,note:notes.join(', ')}
}

export async function readPack(file,activate=true) {
  const {ZipReader, BlobReader, TextWriter} = await import('@zip.js/zip.js')
  const reader = new ZipReader(new BlobReader(file), {useWebWorkers:false})
  const entries = new Map((await reader.getEntries()).map(e=>[normalize(e.filename),e]))
  const xml = entries.get('content.xml')
  if(!xml || xml.uncompressedSize > 4000000) throw Error('Нужен content.xml до 4 МБ')
  const source = await xml.getData(new TextWriter())
  if(/<!DOCTYPE/i.test(source)) throw Error('Неподдерживаемый XML')
  const doc = new DOMParser().parseFromString(source,'application/xml')
  if(doc.documentElement.localName !== 'package') throw Error('Не удалось прочитать content.xml')
  const payload = {name:(doc.documentElement.getAttribute('name') || file.name).slice(0,160),boards:[],finals:[]}
  const assets = new Map()
  const skipped = [], notes = []
  for(const round of elements(doc,'round')){
    const final = round.getAttribute('type') === 'final'
    const board = []
    const range = roundPrices(round)
    for(const theme of elements(round,'theme')){
      const topic = (theme.getAttribute('name') || 'Без темы').slice(0,160)
      for(const q of elements(theme,'question')){
        const where={round:round.getAttribute('name')||'',topic,price:q.getAttribute('price')||''}
        const {data,local,reason,note}=readQuestion(q,{entries,final,range})
        if(reason){skipped.push({...where,reason});continue}
        if(note)notes.push({...where,reason:note})
        data.topic=topic
        local.forEach((entry,i)=>assets.set((final?'final'+payload.finals.length:payload.boards.length+'-'+board.length)+'-'+i,entry))
        if(final) payload.finals.push(data)
        else board.push(data)
      }
    }
    if(board.length) payload.boards.push(board)
  }
  if(!payload.boards.length) throw Error('Нет подходящих вопросов с ответами')
  if(payload.boards.length>12 || payload.boards.some(b=>b.length>100) || new Blob([JSON.stringify(payload)]).size>900000)
    throw Error('Пак слишком большой. Лимит — 12 раундов, 100 вопросов в раунде и 900 КБ текста.')
  if(activate){files=assets;opened=file;claimed=''}
  return {payload,skipped,notes}
}

export async function loadMedia({board,cell,item},host,transfer,active){
  const chunks=[]
  if(host){
    const blob=await openFile(mediaSlot({board,cell,item}))
    const size=384*1024
    for(let offset=0;offset<blob.size && active();offset+=size){
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=reject
        reader.readAsDataURL(blob.slice(offset,offset+size))
      })
      await transfer({part:offset/size,data,last:offset+size>=blob.size})
    }
    return blob
  }
  for(let part=0;part<64 && active();part++){
    let chunk
    for(let i=0;i<60 && active() && !chunk;i++){
      chunk=await transfer({part})
      if(!chunk) await new Promise(resolve=>setTimeout(resolve,500))
    }
    if(!chunk) throw Error('Ведущий не передал файл')
    chunks.push(Uint8Array.from(atob(chunk[0]),c=>c.charCodeAt(0)))
    if(chunk[1]) return new Blob(chunks)
  }
  throw Error('Файл недоступен')
}
