import {useEffect,useRef,useSyncExternalStore} from 'react'
import {claimFiles,loadMedia,mediaSlot,openFile} from './siq.js'

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
const unhex=text=>Uint8Array.from(text.match(/../g),pair=>parseInt(pair,16))
// Every file has its own random key, so a constant IV is safe.
const cipher={name:'AES-GCM',iv:new Uint8Array(12)}
const aes=(key,use)=>crypto.subtle.importKey('raw',key,'AES-GCM',false,[use])

// Encrypted files of the current round: id -> {promise, received, done, stop}.
const cache=new Map()
let round=''

function enter(section){
  if(round&&round!==section){
    for(const item of cache.values())item.stop.abort()
    cache.clear()
  }
  round=section
}

function download(id){
  let item=cache.get(id)
  if(!item){
    item={received:0,done:false,stop:new AbortController()}
    cache.set(id,item)
    item.promise=(async()=>{
      const res=await fetch('/api/si/media/'+id,{signal:item.stop.signal})
      if(!res.ok)throw Error('Файл недоступен')
      const reader=res.body.getReader(),parts=[]
      for(;;){
        const {done,value}=await reader.read()
        if(done)break
        parts.push(value)
        item.received+=value.length
      }
      item.done=true
      return new Blob(parts)
    })()
    item.promise.catch(()=>{if(cache.get(id)===item)cache.delete(id)})
  }
  return item.promise
}

async function decrypt({id,key}){
  const data=await (await download(id)).arrayBuffer()
  return new Blob([await crypto.subtle.decrypt(cipher,await aes(unhex(key),'decrypt'),data)])
}

export function percentLoaded({files,ready,total},received){
  if(!total)return 100
  const size=files.reduce((sum,f)=>sum+f.size,0)
  const got=files.reduce((sum,f)=>sum+Math.min(f.size,received(f.id)),0)
  return size?Math.floor(100*ready/total*got/size):0
}

async function preload({section,call,active}){
  enter(section)
  if(!globalThis.crypto?.subtle)return
  let list={files:[],ready:0,total:1}
  const measure=()=>percentLoaded(list,id=>cache.get(id)?.received||0)
  function pump(){
    if(!active())return
    const busy=list.files.filter(f=>cache.has(f.id)&&!cache.get(f.id).done).length
    list.files.filter(f=>!cache.has(f.id)).slice(0,Math.max(0,3-busy)).forEach(f=>download(f.id).then(pump,()=>{}))
  }
  while(active()){
    const loaded=measure()
    try{list=await call('si/media/list',{section,loaded})}
    catch(e){
      if(e.status===409)return
      await sleep(2000)
      continue
    }
    pump()
    if(loaded===100&&measure()===100)return
    await sleep(1000)
  }
}

async function sendFile(slot,{section,room,active}){
  const post=(key,size,offset,body)=>fetch('/api/si/media/upload',{method:'POST',body,headers:{'Content-Type':'application/octet-stream',
    'x-si-room':room.code,'x-si-token':room.token,'x-si-section':section,'x-si-slot':slot,'x-si-key':key,'x-si-size':size,'x-si-offset':offset}})
  const file=await openFile(slot).catch(()=>null)
  if(!file?.size){
    await post('',0,0)
    return
  }
  const key=crypto.getRandomValues(new Uint8Array(32))
  const data=new Uint8Array(await crypto.subtle.encrypt(cipher,await aes(key,'encrypt'),await file.arrayBuffer()))
  const step=384*1024
  for(let offset=0;offset<data.length&&active();offset+=step){
    const res=await post(hex(key),data.length,offset,data.subarray(offset,offset+step))
    if(!res.ok)throw Error('Не удалось загрузить файл')
    if((await res.json()).skip)return
  }
}

async function upload(context){
  const {section,call,active,current}=context
  enter(section)
  if(!globalThis.crypto?.subtle||!await claimFiles(section.split(':')[0]))return
  let delay=1500
  while(active()){
    let need
    try{need=(await call('si/media/list',{section})).need}
    catch(e){
      if(e.status===409)return
      await sleep(2000)
      continue
    }
    if(!need?.length)return
    const queue=new Set(need)
    const work=async()=>{
      while(active()&&queue.size){
        const open=current()
        const slot=[...queue].find(name=>open&&name.startsWith(open))||queue.values().next().value
        queue.delete(slot)
        await sendFile(slot,context)
        delay=1500
      }
    }
    const results=await Promise.allSettled([work(),work()])
    if(results.some(r=>r.status==='rejected')){
      await sleep(delay)
      delay=Math.min(30000,delay*2)
    }
  }
}

// Server clock. Each device starts sounds and videos at the same server time.
let delta=Date.now()-performance.now()
export const serverNow=()=>performance.now()+delta

async function syncClock(){
  let best=Infinity
  for(let i=0;i<5;i++){
    const start=performance.now()
    const {now}=await (await fetch('/api/si/time',{cache:'no-store'})).json()
    const trip=performance.now()-start
    if(trip<best){best=trip;delta=now-start-trip/2}
  }
}

export function useMediaSync(room,media,game,call){
  const latest=useRef({})
  latest.current={game,call}
  const {section,owner}=media||{}
  const complete=!!media&&media.ready>=media.total
  const code=room?.code,token=room?.token
  useEffect(()=>{
    if(!section)return
    let alive=true
    const run=()=>{if(!document.hidden)syncClock().catch(()=>{})}
    run()
    const timer=setInterval(run,300000)
    document.addEventListener('visibilitychange',run)
    const current=()=>{
      const g=latest.current.game
      return g?.cell==null?'':mediaSlot({...g,item:''})
    }
    ;(owner?upload:preload)({section,room:{code,token},active:()=>alive,current,
      call:(path,body)=>latest.current.call(path,{code,token,...body})}).catch(()=>{})
    return ()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',run)}
  },[section,owner,complete,code,token])
  const wanted=game?.wanted?.join()||''
  useEffect(()=>{
    if(!wanted||!section)return
    let alive=true
    async function pass(){
      if(!await claimFiles(section.split(':')[0]))return
      while(alive){
        const {game,call}=latest.current
        for(const item of wanted.split(',')){
          const params={code,token,instance:game.instance,board:game.board,cell:game.cell,item:Number(item)}
          await loadMedia(params,true,body=>call('party/media',{...params,...body}),()=>alive).catch(()=>{})
        }
        await sleep(4000)
      }
    }
    pass()
    return ()=>{alive=false}
  },[wanted,section,game?.instance,game?.board,game?.cell])
}

// Find the file wherever it is: in the uploader's pack, on the server or, as a last resort, through the uploader's tab.
export async function findMedia({game,room,item,call,active}){
  const file=game.files?.[item]
  if(game.mediaOwner&&(!game.packFiles||await claimFiles(game.packFiles))){
    const own=await openFile(mediaSlot({...game,item})).catch(()=>null)
    if(own)return own
  }
  if(file)try{return await decrypt(file)}catch{}
  if(game.mediaOwner)throw Error('Ведущему нужно снова открыть пак')
  // The uploader sends the open question first, so the file is probably about to arrive.
  if(file===null)await sleep(4000)
  const params={code:room.code,token:room.token,instance:game.instance,board:game.board,cell:game.cell,item}
  return loadMedia(params,false,body=>call('party/media',{...params,...body}),active)
}

// What the player should do at this moment. `before` holds the lengths of the clips that play earlier.
export function clipState(clip,before,duration,now){
  if(!clip||before.some(n=>n==null))return {run:false,wait:250}
  const start=before.reduce((sum,n)=>sum+n,0)
  const begun=clip.at!=null&&now>=clip.at
  const pos=clip.pos+(begun?(now-clip.at)/1000:0)-start
  const run=begun&&pos>=0&&pos<duration
  const left=clip.at==null?250:begun?(pos<0?-pos*1000:250):clip.at-now
  return {run,target:Math.max(0,Math.min(duration,pos)),wait:Math.max(5,Math.min(250,Math.ceil(left-.001)))}
}

const volumeKey='kaban-sigame-volume'
const listeners=new Set()
let volume=null
function readVolume(){
  if(volume===null){
    try{volume=Number(localStorage.getItem(volumeKey)??1)}catch{}
    if(!(volume>=0&&volume<=1))volume=1
  }
  return volume
}
export function setVolume(value){
  volume=value
  try{localStorage.setItem(volumeKey,value)}catch{}
  listeners.forEach(update=>update())
}
export const useVolume=()=>useSyncExternalStore(update=>{listeners.add(update);return ()=>listeners.delete(update)},readVolume)
