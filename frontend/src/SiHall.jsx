import {Friends} from './SiSocial.jsx'
import {ThemeToggle} from './Theme.jsx'
import {useBackdrop,BackgroundPicker} from './Stage.jsx'
import React,{useEffect,useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {useAccount} from './Account.jsx'
import {useBindings,useSiTheme} from './SiTiming.jsx'
import {SeatPortrait,Sidebar,usePortraits} from './SiPanel.jsx'
import {ArrowRightStartOnRectangleIcon,ChatBubbleOvalLeftIcon,UserGroupIcon,ArrowsPointingOutIcon} from '@heroicons/react/24/solid'
import {Spectator,PackPicker,OpenSeat,loading,reservation} from './SiGame.jsx'
import {AdjustmentsHorizontalIcon,ArrowLeftIcon,LockClosedIcon,CubeIcon} from '@heroicons/react/24/solid'
import './siHall.css'
import {useWinter} from './Winter.jsx'

export const clocks={
  choice:'Выбор вопроса',remove:'Удаление темы',give:'Передача вопроса',answer:'Нажатие кнопки',
  interval:'Интервал нажатий',oral:'Ответ после нажатия',special:'Ответ на спецвопрос',
  write:'Ответ для всех',bet:'Ставка',verdict:'Решение ведущего',round:'Раунд',
  penalty:'Блокировка при фальстарте',reveal:'Показ правильного ответа',image:'Показ изображения',
  partial:'Постепенное открытие изображения',think:'Чтение без времени из пака'
}
function Field({label,value,onChange,...props}){
  return <label>{label}<input {...props} value={value} onChange={e=>onChange(e.target.value)}/></label>
}
function Setup({config,name,setName,create,close,error,busy}){
  const [tab,setTab]=useState('Комната'),[title,setTitle]=useState(''),[password,setPassword]=useState('')
  const [background,setBackground]=useState('')
  const [voice,setVoice]=useState(''),[capacity,setCapacity]=useState(4),[pack,setPack]=useState(null)
  const [timers,set]=useState(config.defaults)
  const change=(key,value)=>set(prev=>({...prev,[key]:value}))
  return <form className="sh-setup" onSubmit={e=>{
    e.preventDefault()
    create(name,'sigame',undefined,{title,password,voice,capacity,timers,background},pack?.payload)
  }}>
    <header><h2>Новая игра</h2><button type="button" onClick={close} aria-label="Закрыть">×</button></header>
    <nav>{['Комната','Правила','Время'].map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</nav>
    <section hidden={tab!=='Комната'}>
      <Field label="Ваше имя" value={name} onChange={setName} maxLength={20} required/>
      <Field label="Название" value={title} onChange={setTitle} maxLength={60} placeholder={'Игра · '+(name||'ваше имя')}/>
      <BackgroundPicker value={background} change={setBackground}/>
      <Field label="Пароль" type="password" autoComplete="new-password" value={password} onChange={setPassword} maxLength={64} placeholder="Для открытой игры оставьте пустым"/>
      <Field label="Голосовой чат" type="url" pattern="https://.+" value={voice} onChange={setVoice} placeholder="https://…  Ссылка для участников" maxLength={300}/>
      <div className="sh-line">Пакет вопросов<PackPicker {...{pack,setPack}}/></div>
      <div className="sh-line">Ведущий<span>Вы · можно выбрать участника перед стартом</span></div>
      <Field label={'Игроки · '+capacity} type="range" min="1" max="15" value={capacity} onChange={n=>setCapacity(+n)}/>
    </section>
    <section hidden={tab!=='Правила'}>
      <label>Формат ответа<select value={timers.written} onChange={e=>change('written',+e.target.value)}><option value="0">Устный</option><option value="1">Письменный</option></select></label>
      {Object.entries({respect_pack:'Использовать время из пака',managed:'Ждать команды «Дальше» после ответа',deduct:'Вычитать очки за ошибку на одиночном вопросе',progressive:'Открывать изображения постепенно'}).map(([k,label])=>
        <label key={k}>{label}<input type="checkbox" checked={!!timers[k]} onChange={e=>change(k,+e.target.checked)}/></label>)}
      <p>Фальстарт блокирует кнопку. Среди игроков, нажавших в заданном интервале, отвечающий выбирается случайно. Укажите 0 мс, чтобы отвечал первый.</p>
    </section>
    <section hidden={tab!=='Время'}>
      {Object.entries(clocks).map(([k,label])=>{
        const [min,max]=config.limits[k],props={min,max,value:timers[k],onChange:e=>change(k,e.target.value===''?'':+e.target.value)}
        return <label key={k}>{label}<span className="sh-range"><input type="range" {...props}/><input aria-label={label} type="number" required {...props}/>{k==='interval'?'мс':'с'}</span></label>
      })}
      <button type="button" onClick={()=>set({...timers,...Object.fromEntries(Object.keys(clocks).map(k=>[k,config.defaults[k]]))})}>По умолчанию</button>
    </section>
    <footer>{error}<button className="sh-go" disabled={busy||pack?.pending} onClick={e=>{
      const invalid=e.currentTarget.form.querySelector('input:invalid')
      if(invalid)setTab(invalid.type==='number'?'Время':'Комната')
    }}>Создать</button></footer>
  </form>
}

export function SiHall({create,join,error,busy}){
  const {profile}=useAccount(),[params]=useSearchParams()
  const winter=useWinter()
  const [config,load]=useState(null),[offline,fail]=useState(false),[setup,open]=useState(false)
  const [query,search]=useState(''),[code,select]=useState(params.get('code')?.toUpperCase()),[free,filter]=useState(false)
  useEffect(()=>{select(params.get('code')?.toUpperCase());search('');filter(false)},[params])
  const [nick,setName]=useState(null)
  const name=nick??profile?.nickname??(import.meta.env.MODE==='desktop'?localStorage.getItem('si-local-name')||'':'')
  useEffect(()=>{
    const controller=new AbortController()
    async function refresh(){
      try{
        const res=await fetch('/api/si/rooms',{signal:controller.signal,cache:'no-store'})
        if(!res.ok)throw Error()
        load(await res.json())
        fail(false)
      }catch{if(!controller.signal.aborted)fail(true)}
    }
    refresh()
    const id=setInterval(refresh,4000)
    return ()=>{clearInterval(id);controller.abort()}
  },[])
  const available=r=>!r.locked&&r.count<r.capacity
  const list=(config?.rooms||[]).filter(r=>(!free||available(r))&&
    [r.title,r.code,r.host].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>a.title.localeCompare(b.title,'ru',{numeric:true}))
  const choices=list.filter(available)
  const room=code?list.find(r=>r.code===code):list.find(r=>localStorage.getItem('si-seat-'+r.code))
  const [ticket,watch]=useState(null)
  if(ticket)return <Spectator ticket={ticket} exit={()=>watch(null)}/>
  const resume=room&&localStorage.getItem('si-seat-'+room.code)
  return <main className={'sh sh-hall'+(winter&&!setup?' winter-hall':'')}>
    {setup?<Setup {...{config,name,setName,create,error,busy}} close={()=>open(false)}/>:<>
    <header className="sh-tools">
      <Link to="/" title={import.meta.env.MODE==='desktop'?'В меню':'На сайт'} aria-label={import.meta.env.MODE==='desktop'?'В меню':'На сайт'}><ArrowLeftIcon/></Link>
      <strong>Игры ({list.length})</strong>
      <input type="search" aria-label="Поиск комнат" placeholder="Поиск комнат" value={query} onChange={e=>search(e.target.value)}/>
      <ThemeToggle/><Friends/>
      <button className="sh-filter" aria-label="Только свободные комнаты без пароля" title="Только свободные комнаты без пароля" aria-pressed={free} onClick={()=>filter(!free)}><AdjustmentsHorizontalIcon/></button>
      <button className="sh-random" aria-label="Случайная комната" title="Случайная свободная комната" disabled={!choices.length}
        onClick={()=>select(choices[Math.floor(Math.random()*choices.length)].code)}><CubeIcon/></button>
      <Link to="/local">На одном ПК</Link>
      <button className="sh-new"  disabled={!config} onClick={()=>open(true)}>Новая игра</button>
    </header>
    {offline&&<p>Список временно недоступен. Повторяем подключение…</p>}
    <div className="sh-grid">
      <aside aria-label="Комнаты">{list.map(r=><button key={r.code} aria-pressed={r===room} onClick={()=>select(r.code)}>
        <span>{r.title}</span><small>{r.started?'В игре':r.count>=r.capacity?'Занято':''}
        {r.locked&&<LockClosedIcon title="Закрытая комната" aria-hidden={false}/>}</small>
      </button>)}{!list.length&&<p>{config?'Нет подходящих комнат':'Загрузка…'}</p>}</aside>
      <article aria-live="polite">
        {room?<form key={room.code} onSubmit={e=>{e.preventDefault();join(room.code,name||'Гость','sigame',e.currentTarget.elements.password?.value,resume)}}>
          <small>{room.code} · {room.count} / {room.capacity} · {room.started?'Идёт игра':'Сбор игроков'}</small><h2>{room.title}</h2>
          <p>Хост · {room.host}<br/>Пакет · {room.pack}</p>
          <p>В комнате · {room.names.join(', ')||'пока никого'}</p>
          <Field label="Ваше имя" value={name} onChange={setName} maxLength={20} required={!resume&&!profile}/>
          {room.locked&&<label>Пароль<input type="password" name="password" maxLength={64} placeholder="При возврате можно пропустить"/></label>}
          {error&&<p role="alert">{error}</p>}
          {room.started&&<button type="button" className="sh-go" onClick={e=>watch({code:room.code,password:e.currentTarget.form.elements.password?.value||''})}>Смотреть игру</button>}
          <button className="sh-go" disabled={busy}>{resume?'Вернуться':'Войти'}</button>
        </form>:code&&config&&!query&&!free?<p>Комната {code} недоступна.</p>:null}
      </article>
    </div></>}
  </main>
}

export function SiWaiting({api,room,data,start,toggleReady,leave,managePlayer,busy,error}){
  const si=data.si
  const background=useBackdrop(room,si.customBackground)
  const [presenter,...players]=si.seats
  const [tab,open]=useState('')
  const [notice,warn]=useState('')
  const [bot,configureBot]=useState(false)
  const [copied,mark]=useState(false)
  const portraits=usePortraits({instance:'waiting',portraitVersion:si.portraitVersion},room,api)
  const connected=si.seats.filter(p=>p?.connected&&!p.host)
  const ready=connected.filter(p=>p.ready).length
  const invite=location.origin+'/sigame?code='+room.code
  const {theme,palette,setTheme}=useSiTheme()
  const {images}=portraits
  const scores=players.flatMap((p,index)=>p?[{...p,index,owner:p.host,publicId:p.id,offline:!p.connected}]:[])
  const g={...si,phase:'waiting',isPresenter:presenter.me,isOwner:data.is_host,hostName:presenter.name,
    presenterId:presenter.id,presenterOwner:presenter.host,scores,seatCount:si.capacity}
  const me=scores.find(p=>p.me)
  const dispatch=(action,value)=>send(action==='chat'?{message:value}:{control:action,value:String(value)})
  const bindings=useBindings(g,{},dispatch,busy,tab)
  async function send(body){
    warn('')
    try{
      await api('si/waiting',{code:room.code,token:room.token,...body})
      return true
    }catch(e){warn(e.message)}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(invite);mark(true);setTimeout(()=>mark(false),2000)}
    catch{window.prompt('Ссылка на комнату',invite)}
  }
  return <main className="si si-wait" style={background} data-si-theme={palette}>
    <aside className="si-left">
      <nav>
        <button onClick={leave} aria-label="Выйти" title="Выйти"><ArrowRightStartOnRectangleIcon/></button>
        <strong>{room.code}</strong>
        <button className="sw-full" aria-label="Полный экран" onClick={()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()}><ArrowsPointingOutIcon/></button>
        <button className="si-hide" aria-label="Чат" onClick={()=>open('chat')}><ChatBubbleOvalLeftIcon/></button>
        <button className="si-hide" aria-label="Участники" onClick={()=>open('players')}><UserGroupIcon/></button>
      </nav>
      <div className="si-round">Ведущий</div>
      <div className="si-host" data-offline={!presenter.connected}>
        <SeatPortrait name={presenter.name} offline={!presenter.connected} images={images} seat="host"/><strong>{presenter.name}{!presenter.connected?' · '+reservation(presenter.reservedSeconds):loading(presenter.loaded)&&' · '+loading(presenter.loaded)}</strong>
      </div>
      <div className="si-hint">{!presenter.connected?'Ждём ведущего':!connected.length?'Ждём игроков':ready===connected.length?'Все готовы!':'Готовы '+ready+' из '+connected.length}</div>
      <img className="si-professor" src="/images/si-professor.png" alt=""/>
    </aside>
    <section className="si-stage">
      <div className="si-heading"><b>{si.locked?'Закрытая':'Открытая'} игра · {si.count} / {si.capacity}</b><span>{si.timers.written?'Письменно':'Устно'}</span></div>
      <div className="si-content sw-board">
        <div>
          <small>Комната · {room.code}</small>
          <h1>{si.title}</h1>
          <p>Пакет · {si.pack}</p>
          {data.media?.owner&&<p>{data.media.ready<data.media.total?'Загружаем файлы раунда · '+data.media.ready+' из '+data.media.total:data.media.total?'Файлы раунда загружены':''}{data.media.skipped?' · напрямую от тебя пойдут · '+data.media.skipped:''}</p>}
          <button onClick={copy}>{copied?'Ссылка скопирована':'Пригласить игроков'}</button>
          {data.is_host&&si.count<si.capacity&&<button className="sw-bot" onClick={()=>configureBot(true)}>Добавить бота</button>}
          {bot&&<div style={{position:'fixed',inset:0,background:'#071626aa',display:'grid',placeItems:'center',zIndex:4000}}>
            <form style={{background:'var(--paper)',padding:22,borderRadius:18,display:'grid',gap:12}} onSubmit={async e=>{
              e.preventDefault()
              const {skill,styleName,present}=e.currentTarget.elements
              if(await send({add_bot:true,skill:skill.value,style:styleName.value,present:present.checked}))configureBot(false)
            }}>
              <strong>Новый бот</strong>
              <select aria-label="Сложность" name="skill" defaultValue="normal"><option value="easy">Новичок</option><option value="normal">Знаток</option><option value="expert">Эксперт</option></select>
              <select aria-label="Характер" name="styleName" defaultValue="balanced"><option value="careful">Осторожный</option><option value="balanced">Уравновешенный</option><option value="bold">Азартный</option></select>
              <label><input type="checkbox" name="present" disabled={presenter.bot}/> Кабан-ведущий</label>
              <small>Ведущий читает вопросы и проверяет письменные ответы.</small>
              <button>Добавить</button><button type="button" onClick={()=>configureBot(false)}>Отмена</button>
            </form></div>}
          {si.voice&&<a href={si.voice} target="_blank" rel="noreferrer">Голосовой чат ↗</a>}
        </div>
      </div>
      {(notice||error)&&<div className="sw-alert" role="alert">{notice||error}</div>}
      <div className="si-actions si-bar">
        {data.is_host&&<select aria-label="Ведущий" value="0" onChange={e=>send({seat:+e.target.value})}>
          {si.seats.map((p,i)=>p&&(i===0||(!p.bot&&p.connected))&&<option key={i} value={i}>{i===0?'Ведущий · ':'Назначить · '}{p.name}</option>)}
        </select>}
        <button disabled={busy} onClick={data.is_host?()=>start('sigame'):toggleReady}>
          {data.is_host?'Начать игру':data.me_ready?'Отменить готовность':'Я готов'}
        </button>
      </div>
    </section>
    <section className="si-scores">
      {players.map((p,i)=>p?<article key={i} data-offline={!p.connected} className={p.connected&&p.ready?'active':p.me?'mine':''}>
        <SeatPortrait name={p.name} offline={!p.connected} images={images} seat={i}/>
        {p.chooser&&<span className="si-turn">Первый ход</span>}
        <strong title={p.name}>{p.name}{p.me?' · вы':''}</strong>
        <b>{!p.connected?reservation(p.reservedSeconds):loading(p.loaded)?loading(p.loaded):p.host?'Хост':p.ready?'Готов':'В комнате'}{p.score?' · '+p.score:''}</b>
      </article>:<OpenSeat number={i+1} key={i}/>)}
    </section>
    <Sidebar {...{g,room,api,portraits,me,busy,tab,open,managePlayer,bindings,theme,setTheme}} send={dispatch}/>
  </main>
}
