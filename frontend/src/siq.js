let files = new Map()
const normalize = name => {
  try { return decodeURIComponent(name).toLowerCase() } catch { return name.toLowerCase() }
}
const folders = { image:'Images', audio:'Audio', voice:'Audio', video:'Video' }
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
    if(!['false','0'].includes(item.getAttribute('waitForFinish')))cursor+=length
  }
  return end?Math.min(3600,end):null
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
  let skipped = 0
  for(const round of elements(doc,'round')){
    const final = round.getAttribute('type') === 'final'
    const board = []
    for(const theme of elements(round,'theme')){
      const topic = (theme.getAttribute('name') || 'Без темы').slice(0,160)
      for(const q of elements(theme,'question')){
        const params=elements(q,'param')
        const param=name=>params.find(p=>p.getAttribute('name')===name)
        const value=name=>text(param(name))
        const type=q.getAttribute('type') || elements(q,'type')[0]?.getAttribute('name') || 'simple'
        const aliases={auction:'stake',sponsored:'noRisk',cat:'secret',
          bagcat:value('knows')==='before'?'secretPublicPrice':value('knows')==='never'?'secretNoQuestion':'secret'}
        const known=['simple','stake','stakeAll','secret','secretPublicPrice','secretNoQuestion','noRisk']
        const kind=final?'stakeAll':known.includes(type)?type:Object.hasOwn(aliases,type)?aliases[type]:'simple'
        const range=param('price') || param('cost')
        const nums=text(range).match(/\d+/g)?.map(Number) || []
        const lo=Number(range?.getAttribute('minimum')??nums[0])
        const hi=Number(range?.getAttribute('maximum')??nums[1]??lo)
        const step=Number(range?.getAttribute('step')??nums[2]) || hi-lo || 1
        const prices=[]
        if(step>0 && lo>=0 && hi<=1000000)for(let n=lo;n<=hi && prices.length<101;n+=step)prices.push(n)
        const exclude=value('selectionMode')==='exceptCurrent'||value('self')==='false'||type==='cat'
        const themeName=value('theme').slice(0,160)
        const part = elements(q,'param').find(p=>p.getAttribute('name')==='question')
        const items = part ? elements(part,'item') : elements(q,'atom')
        const lines=[], media=[], local=[]
        let missing=false
        for(const item of items){
          const type = item.getAttribute('type') || 'text'
          if(type==='marker') break
          const value=text(item)
          if(type==='text') lines.push(value)
          else if(Object.hasOwn(folders,type)){
            const entry=entries.get(normalize(folders[type]+'/'+value.replace(/^@/,'')))
            if(!entry || entry.uncompressedSize>24*1024*1024 || media.length>=5){missing=true;break}
            local.push(entry)
            media.push(type==='voice'?'audio':type)
          }else if(type!=='pause') missing=true
        }
        const question=lines.join('\n')
        const right=elements(q,'right')[0]
        const answer=kind==='secretNoQuestion'?'Бонус без вопроса':right && elements(right,'answer').map(text).filter(Boolean).join(' / ')
        if(missing || (!question&&!media.length&&kind!=='secretNoQuestion') || !answer){skipped++;continue}
        const price=Math.min(1000000,Math.max(0,parseInt(q.getAttribute('price'),10)||0))
        const data={think:questionTime(q,items,params),kind,theme:themeName,prices,exclude,topic,question:question.slice(0,4000),price,answer:answer.slice(0,2000),media}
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
  if(activate)files=assets
  return {payload,skipped}
}

export async function loadMedia({board,cell,item},host,transfer,active){
  const chunks=[]
  if(host){
    const entry=files.get((cell<0?'final'+(-1-cell):board+'-'+cell)+'-'+item)
    if(!entry) throw Error('Ведущему нужно снова открыть пак')
    const {BlobWriter}=await import('@zip.js/zip.js')
    const blob=await entry.getData(new BlobWriter())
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
