import {Friends} from './SiSocial.jsx'
import {TimingSettings} from './SiTiming.jsx'
import React,{useEffect,useRef,useState} from 'react'
import {ChatBubbleOvalLeftIcon,UserGroupIcon,InformationCircleIcon,Cog6ToothIcon,PaperAirplaneIcon,PauseIcon,PlayIcon,CameraIcon,XMarkIcon} from '@heroicons/react/24/solid'
import CameraStrip,{CameraContext,CameraTile} from './CameraStrip.jsx'
import {useAccount} from './Account.jsx'

export const guestKey='kaban-sigame-avatar'
export const presets=['Профессор','Философ','Сыщик','Дипломат','Космонавт','Лётчик']

function Boar({id}){
  return <span className="si-boar" role="img" aria-label={presets[id]}
    style={{backgroundPosition:(id%3)*50+'% '+Math.floor(id/3)*100+'%'}}/>
}

export function SeatPortrait({name,offline,...props}){
  const camera=React.useContext(CameraContext)
  if(camera?.video&&!offline){
    const player=camera.players.find(p=>p.name===name)
    const owner=camera.hostName===name
    const stream=owner?camera.hostCamera:player?.camera_id
    const self=stream===camera.myCamera
    const live=self?camera.enabled:owner?camera.hostCameraOn:player?.camera_on
    if(stream&&live)return <div className="si-photo si-video"><CameraTile {...{stream,name,self}}/></div>
  }
  return <Portrait {...props}/>
}

export function Portrait({images,seat,edit}){
  const value=images[seat]||''
  const id=/^si-[0-5]$/.test(value)?Number(value[3]):seat==='host'?0:(Number(seat)+1)%presets.length
  const picture=value.startsWith('data:image/jpeg;base64,')?<img src={value} alt=""/>:<Boar id={id}/>
  return edit?<button className="si-photo" onClick={edit} title="Сменить аватарку SiGame" aria-label="Сменить аватарку SiGame">{picture}<CameraIcon/></button>:<div className="si-photo">{picture}</div>
}

export async function thumbnail(file){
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
    if(loading||g.spectating)return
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

function ScoreEditor({player,send,busy}){
  const [amount,setAmount]=useState(String(player.score))
  const value=Number(amount)
  return <form className="si-score-editor" onSubmit={e=>{e.preventDefault();send('score',player.index+':'+value)}}>
    <button type="button" aria-label="Вычесть 100" onClick={()=>setAmount(String(value-100))}>−100</button>
    <input required type="number" step="1" min="-999999999" max="999999999" aria-label={'Баллы · '+player.name}
      value={amount} onChange={e=>setAmount(e.target.value)}/>
    <button type="button" aria-label="Добавить 100" onClick={()=>setAmount(String(value+100))}>+100</button>
    <button type="submit" disabled={busy||!amount||value===player.score}>Сохранить счёт</button>
  </form>
}

function People({g,room,api,images,busy,send,managePlayer}){
  const [saving,setSaving]=useState(false)
  const [problem,setProblem]=useState('')
  const slots=g.isOwner&&g.seatCount>0&&g.phase!=='finished'&&api
  const free=g.seatCount-g.scores.length-Object.keys(g.reserved||{}).length
  async function resize(action,p){
    if(p&&!confirm('Исключить '+p.name+' и удалить место вместе с очками игрока?'))return
    setSaving(true)
    setProblem('')
    try{
      await api('si/slots',{code:room.code,token:room.token,capacity:g.seatCount,action,player_id:p?.publicId})
      select(null)
    }catch(e){setProblem(e.message)}finally{setSaving(false)}
  }
  const [selected,select]=useState(null)
  const canEdit=g.isOwner||g.isPresenter
  const presenter={name:g.hostName,index:'host',owner:g.presenterOwner,publicId:g.presenterId}
  const people=[presenter,...[...g.scores].sort((a,b)=>a.index-b.index)]
  const canChange=g.phase!=='waiting'&&g.phase!=='finished'&&(!g.ending||g.phase==='remove')
  return <div className="si-log si-people">
    <h3>Участники</h3>
     {slots&&<div className="si-manage">
      <strong>Места игроков · {g.seatCount-free} / {g.seatCount}</strong>
      <button disabled={busy||saving||g.seatCount>=15||g.ending} onClick={()=>resize('add')}>+ Добавить слот</button>
      <button disabled={busy||saving||free<1||g.seatCount<=1} onClick={()=>resize('remove')}>− Удалить свободный слот</button>
      {problem&&<small role="alert">{problem}</small>}
    </div>}
    {g.pendingName&&<p>После вопроса ведёт {g.pendingName}
      {g.isOwner&&<button disabled={busy} onClick={()=>{
        if(g.phase==='result'||confirm('Завершить текущий вопрос и сменить ведущего? Уже начисленные очки сохранятся.'))send('presenter','now')
      }}>Сменить сейчас</button>}
      {canEdit&&<button disabled={busy} onClick={()=>send('presenter','cancel')}>Отменить смену</button>}</p>}
    {people.map(p=>{
      const active=selected===p.index
      const judge=p.index==='host'
      const roles=[p.offline&&'Место занято · вне комнаты',p.owner&&'Хост',judge&&'Ведущий',p.me&&'Ты'].filter(Boolean).join(' · ')
      const kick=g.isOwner&&g.seatCount&&!p.owner&&p.publicId
      const transfer=g.isOwner&&!p.offline&&!p.bot&&!p.owner&&p.publicId
      const enabled=kick||transfer||(!judge&&canEdit)
      return <section key={p.index}>
        <button className="si-member" disabled={!enabled} aria-expanded={active} onClick={()=>select(active?null:p.index)}>
          <Portrait images={images} seat={p.index}/><span>{p.name}<small>{roles}</small></span>
          {!judge&&<b>{p.score}</b>}{enabled&&<span>{active?'−':'+'}</span>}
        </button>
        {enabled&&active&&<div className="si-manage">
          {!judge&&canEdit&&<ScoreEditor key={p.name+':'+p.score} player={p} send={send} busy={busy}/>}
          {!judge&&!p.bot&&canChange&&!p.pending&&<button disabled={busy} onClick={async()=>{
            if(confirm('Назначить ведущим '+p.name+(g.deferred?' после текущего вопроса?':'?')+' Прежний ведущий станет игроком.')){
              if(await send('presenter',p.index))select(null)
            }
          }}>{g.deferred?'Ведущий со следующего вопроса':'Назначить ведущим'}</button>}
          {kick&&<button disabled={busy} onClick={()=>managePlayer({id:p.publicId,name:p.name},'kick')}>Исключить</button>}
           {slots&&kick&&!judge&&g.seatCount>1&&<button disabled={busy||saving} onClick={()=>resize('remove',p)}>Исключить и удалить слот</button>}
          {transfer&&<button disabled={busy} onClick={()=>managePlayer({id:p.publicId,name:p.name},'transfer')}>Передать хоста</button>}
        </div>}
      </section>
    })}
    {g.reserves?.map(p=><section key={p.publicId}>
      <strong>{p.name}</strong><small>Место зарезервировано</small>
      {g.isOwner&&<button onClick={()=>managePlayer({id:p.publicId,name:p.name},'kick')}>Исключить</button>}
    </section>)}
  </div>
}

export function Sidebar({g,room,api,portraits,me,send,busy,rules,tab,open,next,managePlayer,bindings,theme,setTheme}){
  const {profile,images,save,saving,error}=portraits
  const list=useRef(null)
  const [draft,setDraft]=useState('')
  const host=g.isPresenter
  const [tool,setTool]=useState('')
  const [seat,pick]=useState('')
  const players=[...g.scores].sort((a,b)=>a.index-b.index)
  const target=players.find(p=>p.name===seat)||players.find(p=>p.chooser)||players[0]
  const canPass=!g.ending&&['waiting','board','result'].includes(g.phase)
  const last=g.chat?.at(-1)
  useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight},[tab,g.chat?.length,last?.text,last?.name])
  const nav=[['chat','Чат',ChatBubbleOvalLeftIcon],['players','Игроки',UserGroupIcon],['help','Правила',InformationCircleIcon],['settings','Аватарка и настройки',Cog6ToothIcon]]
  const mine=host?'host':me?.index
  return <aside className={'si-side '+(tab?'si-expanded':'')}>
    <nav>{nav.filter(([key])=>key!=='help'||rules).map(([key,title,Icon])=><button key={key} title={title} aria-label={title} aria-pressed={(tab||'chat')===key} onClick={()=>key==='help'?rules():open(key)}><Icon/></button>)}
      <button className="si-hide" aria-label="Закрыть панель" onClick={()=>open('')}><XMarkIcon/></button>
    </nav>
    {(!tab||tab==='chat')&&<>
      <div className="si-log" ref={list} role="log">
        {g.phase==='waiting'&&<small>Хост · {g.host}<br/></small>}
        <small>Комната {room.code} · {g.pack}</small>
        {(g.chat||[]).map((m,i)=><p key={i}><b>{m.name}{m.host?' · ведущий':''}</b>{m.text}</p>)}
      </div>
      {(host||me)&&<form onSubmit={async e=>{e.preventDefault();if(draft.trim()&&await send('chat',draft))setDraft('')}}>
        <input aria-label="Сообщение" placeholder="Сообщение" maxLength={240} value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button aria-label="Отправить" disabled={busy||!draft.trim()}><PaperAirplaneIcon/></button>
      </form>}
    </>}
    {tab==='players'&&<People {...{g,room,api,images,busy,send,managePlayer}}/>}
    <div className="si-log si-settings" hidden={tab!=='settings'}>
      <CameraStrip inline/><Friends room={room}/>
      <TimingSettings {...{g,bindings,send,busy,theme,setTheme}}/>
      {mine!=null&&<>
        <h3>Аватарка SiGame</h3>
        <Portrait images={images} seat={mine}/>
        <p>{room.seat?'Тестовая комната':profile?'Для всех партий SiGame в аккаунте '+profile.username:'Для всех партий SiGame в этом браузере'}</p>
        <label className="si-upload">{saving?'Сохранение…':'Загрузить фото'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={saving} onChange={e=>{const file=e.target.files[0];if(file)save(file);e.target.value=''}}/></label>
        <div className="si-presets">{presets.map((name,i)=><button key={name} disabled={saving} title={name} aria-label={name}
          aria-pressed={images[mine]==='si-'+i} onClick={()=>save('si-'+i)}><Boar id={i}/></button>)}</div>
        <button disabled={saving} onClick={()=>save('')}>Сбросить</button>
        {error&&<p role="alert">{error}</p>}
      </>}
      {host&&g.phase==='board'&&<button disabled={busy||g.paused} onClick={()=>{if(confirm('Пропустить оставшиеся вопросы?'))send('final')}}>{next}</button>}
    </div>
    {(host||g.isOwner)&&<>
      {tool&&target&&<div className="si-quick si-people">
        <select aria-label="Выбрать игрока" value={target.name} onChange={e=>pick(e.target.value)}>
          {players.map(p=><option key={p.index} value={p.name}>{p.name} · {p.score}</option>)}
        </select>
        {tool==='score'?<ScoreEditor key={target.name+':'+target.score} player={target} busy={busy} send={send}/>:
          <button disabled={busy||!canPass||target.offline||target.chooser} onClick={async()=>{if(await send('turn',target.index))setTool('')}}>
            {!canPass?'Между вопросами':target.offline?'Игрок вышел':target.chooser?'Сейчас выбирает':'Передать ход'}
          </button>}
      </div>}
      <div className="si-controls">
        {(host||g.autoHost&&g.isOwner)&&g.phase!=='waiting'&&g.phase!=='finished'&&<button disabled={busy} title={g.paused?'Продолжить':'Пауза'} aria-label={g.paused?'Продолжить':'Пауза'} onClick={()=>send('pause')}>{g.paused?<PlayIcon/>:<PauseIcon/>}</button>}
        <button disabled={!target} aria-pressed={tool==='score'} onClick={()=>setTool(tool==='score'?'':'score')}>Баллы</button>
        {!g.ending&&g.phase!=='finished'&&<button disabled={!target} aria-pressed={tool==='turn'} title="Передать ход" onClick={()=>setTool(tool==='turn'?'':'turn')}>Ход</button>}
      </div>
    </>}
  </aside>
}
