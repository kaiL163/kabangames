import React,{useEffect,useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {useAccount} from './Account.jsx'
import {PackPicker} from './SiGame.jsx'
import {AdjustmentsHorizontalIcon,ArrowLeftIcon,LockClosedIcon,CubeIcon} from '@heroicons/react/24/solid'
import './siHall.css'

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
  const [voice,setVoice]=useState(''),[capacity,setCapacity]=useState(4),[pack,setPack]=useState(null)
  const [timers,set]=useState(config.defaults)
  const change=(key,value)=>set(prev=>({...prev,[key]:value}))
  return <form className="sh-setup" onSubmit={e=>{
    e.preventDefault()
    create(name,'sigame',undefined,{title,password,voice,capacity,timers},pack?.payload)
  }}>
    <header><h2>Новая игра</h2><button type="button" onClick={close} aria-label="Закрыть">×</button></header>
    <nav>{['Комната','Правила','Время'].map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</nav>
    <section hidden={tab!=='Комната'}>
      <Field label="Ваше имя" value={name} onChange={setName} maxLength={20} required/>
      <Field label="Название" value={title} onChange={setTitle} maxLength={60} placeholder={'Игра · '+(name||'ваше имя')}/>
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
  const [config,load]=useState(null),[offline,fail]=useState(false),[setup,open]=useState(false)
  const [query,search]=useState(''),[code,select]=useState(params.get('code')?.toUpperCase()),[free,filter]=useState(false)
  const [nick,setName]=useState(null)
  const name=nick??profile?.nickname??''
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
  const available=r=>!r.started&&!r.locked&&r.count<r.capacity
  const list=(config?.rooms||[]).filter(r=>(!free||available(r))&&
    [r.title,r.code,r.host].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>a.title.localeCompare(b.title,'ru',{numeric:true}))
  const choices=list.filter(available)
  const room=code?list.find(r=>r.code===code):list.find(r=>localStorage.getItem('si-seat-'+r.code))
  const resume=room&&localStorage.getItem('si-seat-'+room.code)
  return <main className="sh sh-hall">
    {setup?<Setup {...{config,name,setName,create,error,busy}} close={()=>open(false)}/>:<>
    <header className="sh-tools">
      <Link to="/" title="На сайт" aria-label="На сайт"><ArrowLeftIcon/></Link>
      <strong>Игры ({list.length})</strong>
      <input type="search" aria-label="Поиск комнат" placeholder="Поиск комнат" value={query} onChange={e=>search(e.target.value)}/>
      <button className="sh-filter" aria-label="Только свободные комнаты без пароля" title="Только свободные комнаты без пароля" aria-pressed={free} onClick={()=>filter(!free)}><AdjustmentsHorizontalIcon/></button>
      <button className="sh-random" aria-label="Случайная комната" title="Случайная свободная комната" disabled={!choices.length}
        onClick={()=>select(choices[Math.floor(Math.random()*choices.length)].code)}><CubeIcon/></button>
      <button className="sh-new" disabled={!config} onClick={()=>open(true)}>Новая игра</button>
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
          <button className="sh-go" disabled={busy}>{resume?'Вернуться':'Войти'}</button>
        </form>:code&&config&&!query&&!free?<p>Комната {code} недоступна.</p>:null}
      </article>
    </div></>}
  </main>
}

export function SiWaiting({room,data,start,toggleReady,leave,managePlayer,busy,error}){
  const si=data.si
  const [presenter,pick]=useState("")
  return <main className="sh">
    <header><strong>SiGame · {room.code}</strong><button onClick={leave}>Выйти</button></header>
    <div className="sh-grid">
      <aside><h3>Хост · {si.host}</h3>
        {data.players.map(p=><div key={p.id} className="sh-member">
          <strong>{p.name}</strong> · {!p.connected?'вне комнаты':p.ready?'готов':'ожидает'}
          {data.is_host&&<nav>{p.connected&&<button onClick={()=>managePlayer(p,'transfer')}>Передать хоста</button>}<button onClick={()=>managePlayer(p,'kick')}>Исключить</button></nav>}
        </div>)}
      </aside>
      <article><img src="/images/si-professor.png" alt=""/><div>
        <small>{si.locked?'Закрытая игра':'Открытая игра'} · {si.count} / {si.capacity}</small>
        <h2>{si.title}</h2><p>{si.pack} · {si.timers.written?'Письменная':'Устная'} игра</p>
        {data.is_host&&<label>Ведущий<select value={presenter} onChange={e=>pick(e.target.value)}>
          <option value="">Я веду игру</option>
          {data.players.filter(p=>p.connected).map(p=><option key={p.id} value={p.id}>{p.name} · я играю</option>)}
        </select></label>}
        <input aria-label="Приглашение"  readOnly onClick={e=>e.target.select()} value={location.origin+'/sigame?code='+room.code}/>
        {si.voice&&<p><a href={si.voice} target="_blank" rel="noreferrer">Голосовой чат ↗</a></p>}
        {error&&<p role="alert">{error}</p>}
        <button className="sh-go" disabled={busy} onClick={data.is_host?()=>start('sigame',10,undefined,null,presenter):toggleReady}>{data.is_host?'Начать игру':data.me_ready?'Отменить готовность':'Я готов'}</button>
      </div></article>
    </div>
  </main>
}
