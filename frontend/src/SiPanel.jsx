import React,{useEffect,useRef,useState} from 'react'
import {ChatBubbleOvalLeftIcon,UserGroupIcon,InformationCircleIcon,Cog6ToothIcon,PaperAirplaneIcon,PauseIcon,PlayIcon,CameraIcon,XMarkIcon} from '@heroicons/react/24/solid'
import CameraStrip from './CameraStrip.jsx'
import {avatars,useAccount} from './Account.jsx'

const guestKey='kaban-sigame-avatar'
const defaults=Object.keys(avatars)

export function Portrait({images,seat,edit}){
  const value=images[seat] || (seat==='host'?'detective':defaults[(Number(seat)+2)%defaults.length])
  const src=value.startsWith('data:image/jpeg;base64,')?value:'/images/'+avatars[value][1]
  const picture=<img src={src} alt=""/>
  return edit?<button className="si-photo" onClick={edit} title="Сменить аватарку SiGame" aria-label="Сменить аватарку SiGame">{picture}<CameraIcon/></button>:<div className="si-photo">{picture}</div>
}

async function thumbnail(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)
    throw Error('Выбери PNG, JPEG или WebP до 10 МБ')
  const pic=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=192
  const side=Math.min(pic.width,pic.height)
  canvas.getContext('2d').drawImage(pic,(pic.width-side)/2,(pic.height-side)/2,side,side,0,0,192,192)
  pic.close()
  for(const quality of [.86,.7,.5,.32]){
    const data=canvas.toDataURL('image/jpeg',quality)
    if(data.length<=32768)return data
  }
  throw Error('Не удалось уменьшить фото')
}

export function usePortraits(g,room,api){
  const {profile,loading}=useAccount()
  const [pictures,set]=useState({version:-1,images:{}})
  const [error,warn]=useState('')
  const [saving,setSaving]=useState(false)
  const sync=async(mode,avatar='')=>{
    const result=await api('party/portraits',{code:room.code,token:room.token,instance:g.instance,mode,avatar})
    set(prev=>result.version>=prev.version?result:prev)
  }
  useEffect(()=>{
    if(loading)return
    let guest=''
    try{if(!profile&&!room.seat)guest=localStorage.getItem(guestKey)||''}catch{}
    sync('join',guest).catch(e=>warn(e.message))
  },[loading,profile?.username,room.token,g.instance])
  useEffect(()=>{
    if(pictures.version>=0&&pictures.version<g.portraitVersion)sync('read').catch(e=>warn(e.message))
  },[pictures.version,g.portraitVersion])
  async function save(value){
    setSaving(true)
    warn('')
    try{
      const data=typeof value==='string'?value:await thumbnail(value)
      await sync('save',data)
      if(!profile&&!room.seat)localStorage.setItem(guestKey,data)
    }catch(e){warn(e.message)}finally{setSaving(false)}
  }
  return {images:pictures.images,save,saving,error,profile}
}

export function Sidebar({g,room,portraits,me,send,busy,rules,tab,open,next}){
  const {profile,images,save,saving,error}=portraits
  const list=useRef(null)
  const [draft,setDraft]=useState('')
  const host=room.host
  const last=g.chat?.at(-1)
  useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight},[tab,g.chat?.length,last?.text,last?.name])
  const nav=[['chat','Чат',ChatBubbleOvalLeftIcon],['players','Игроки',UserGroupIcon],['help','Правила',InformationCircleIcon],['settings','Аватарка и настройки',Cog6ToothIcon]]
  const mine=host?'host':me?.index
  return <aside className={'si-side '+(tab?'si-expanded':'')}>
    <nav>{nav.map(([key,title,Icon])=><button key={key} title={title} aria-label={title} aria-pressed={(tab||'chat')===key} onClick={()=>key==='help'?rules():open(key)}><Icon/></button>)}
      <button className="si-hide" aria-label="Закрыть панель" onClick={()=>open('')}><XMarkIcon/></button>
    </nav>
    {(!tab||tab==='chat')&&<>
      <div className="si-log" ref={list} role="log">
        <small>Комната {room.code} · {g.pack}</small>
        {(g.chat||[]).map((m,i)=><p key={i}><b>{m.name}{m.host?' · ведущий':''}</b>{m.text}</p>)}
      </div>
      {(host||me)&&<form onSubmit={async e=>{e.preventDefault();if(draft.trim()&&await send('chat',draft))setDraft('')}}>
        <input aria-label="Сообщение" placeholder="Сообщение" maxLength={240} value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button aria-label="Отправить" disabled={busy||!draft.trim()}><PaperAirplaneIcon/></button>
      </form>}
    </>}
    {tab==='players'&&<div className="si-log"><h3>Игроки</h3>{g.scores.map(p=><div className="si-member" key={p.index}><Portrait images={images} seat={p.index}/><span>{p.name}</span><b>{p.score}</b></div>)}</div>}
    <div className="si-log si-settings" hidden={tab!=='settings'}>
      <CameraStrip/>
      {mine!=null&&<>
        <h3>Аватарка SiGame</h3>
        <Portrait images={images} seat={mine}/>
        <p>{room.seat?'Тестовая комната':profile?'Для всех партий SiGame в аккаунте '+profile.username:'Для всех партий SiGame в этом браузере'}</p>
        <label className="si-upload">{saving?'Сохранение…':'Загрузить фото'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={saving} onChange={e=>{const file=e.target.files[0];if(file)save(file);e.target.value=''}}/></label>
        <div className="si-presets">{defaults.map(id=><button key={id} disabled={saving} title={avatars[id][0]} aria-label={avatars[id][0]} onClick={()=>save(id)}><img alt="" src={'/images/'+avatars[id][1]}/></button>)}</div>
        <button disabled={saving} onClick={()=>save('')}>Сбросить</button>
        {error&&<p role="alert">{error}</p>}
      </>}
      {host&&g.phase==='board'&&<button disabled={busy||g.paused} onClick={()=>{if(confirm('Пропустить оставшиеся вопросы?'))send('final')}}>{next}</button>}
    </div>
    {host&&g.phase!=='finished'&&<div className="si-controls">
      <button disabled={busy||g.paused} title="Пауза" aria-label="Пауза" onClick={()=>send('pause')}><PauseIcon/></button>
      <button disabled={busy||!g.paused} title="Продолжить" aria-label="Продолжить" onClick={()=>send('pause')}><PlayIcon/></button>
    </div>}
  </aside>
}
