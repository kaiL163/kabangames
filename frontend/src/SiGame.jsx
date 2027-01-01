import {Library} from './SiSocial.jsx'
import {useSiTheme,TimeBar,useGameClock,useBindings,keyName} from './SiTiming.jsx'
import {GlobeAltIcon,MusicalNoteIcon,FilmIcon,TrophyIcon,BookOpenIcon,CalculatorIcon,BeakerIcon,StarIcon,SunIcon,MapIcon,CakeIcon,LanguageIcon,PuzzlePieceIcon,AcademicCapIcon,FireIcon} from '@heroicons/react/24/solid'
import {ArrowRightStartOnRectangleIcon,ChatBubbleOvalLeftIcon,ArrowsPointingOutIcon,ArrowsPointingInIcon} from '@heroicons/react/24/solid'
import {CameraContext} from './CameraStrip.jsx'
import {SeatPortrait,Sidebar,usePortraits} from './SiPanel.jsx'
import React,{useEffect,useState} from 'react'
import {readPack,loadMedia} from './siq'
import './sigame.css'

const symbols=[
  [/космос|звезд|space/i,StarIcon],[/музык|music|ost/i,MusicalNoteIcon],[/фильм|кино|film/i,FilmIcon],
  [/спорт|sport/i,TrophyIcon],[/игр|game/i,PuzzlePieceIcon],[/числ|матем/i,CalculatorIcon],
  [/карт|страны|город/i,MapIcon],[/геогр|мир/i,GlobeAltIcon],[/слов|язык/i,LanguageIcon],
  [/кухн|стол|еда/i,CakeIcon],[/наук|хими/i,BeakerIcon],[/литер|книг/i,BookOpenIcon],
  [/ужас|horror/i,FireIcon]
]
function Topic({topic,index}){
  const Icon=symbols.find(([pattern])=>pattern.test(topic))?.[1]||[AcademicCapIcon,BookOpenIcon,SunIcon,StarIcon,BeakerIcon][index%5]
  const cell=React.useRef(null)
  React.useLayoutEffect(()=>{
    const box=cell.current, label=box.querySelector('span')
    const fit=()=>{
      if(!box.clientWidth)return
      let min=8,max=parseFloat(getComputedStyle(box).fontSize)
      for(let i=0;i<7;i++){
        const size=(min+max)/2
        label.style.fontSize=size+'px'
        if(label.scrollHeight>box.clientHeight-2*parseFloat(getComputedStyle(box).paddingTop)||label.scrollWidth>label.clientWidth+1)max=size
        else min=size
      }
      label.style.fontSize=min+'px'
    }
    const observer=new ResizeObserver(fit)
    observer.observe(box)
    fit()
    document.fonts.ready.then(()=>{if(box.isConnected)fit()})
    return ()=>observer.disconnect()
  },[topic])
  return <strong ref={cell} title={topic}><Icon aria-hidden="true"/><span>{topic}</span></strong>
}

export function reservation(seconds){
  return seconds?'Бронь '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'Вышел'
}

export function OpenSeat({number,reserved,seconds}){
  return <article className="si-vacant">
    <span>{number}</span><strong>{reserved||'Свободно'}</strong><b>{reserved?reservation(seconds):'Ожидание'}</b>
  </article>
}

export function PackPicker({pack,setPack}){
  async function pick(e){
    const file=e.target.files[0]
    if(!file)return
    setPack({pending:true})
    try{setPack(await readPack(file))}
    catch(err){setPack({pending:true,error:err.message})}
    e.target.value=''
  }
  const p=pack?.payload
  return <section className="si-picker">
    <strong>{p?p.name:pack?.error|| (pack?.pending?'Читаем пак…':'Разминка · 25 вопросов + финал')}</strong>
    {p&&<p>Раундов — {p.boards.length}, вопросов — {p.boards.flat().length}, пропущено — {pack.skipped}. {p.finals.length?'Тем в финале — '+p.finals.length+'.':'Без финала.'}</p>}
    <Library setPack={setPack}/><label>Свой пак .siq<input type="file" accept=".siq" disabled={pack?.pending&&!pack.error} onChange={pick}/></label>
    {pack&&<button type="button" disabled={pack.pending&&!pack.error} onClick={()=>setPack(null)}>Встроенный набор</button>}
    <small>Аукцион, кот, без риска и ставки всех игроков. Медиа до 24 МБ на файл. Оставь вкладку открытой для передачи файлов.</small>
  </section>
}

function Media({game,room,item,type,api}){
  const [url,setUrl]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true,src
    const params={code:room.code,token:room.token,instance:game.instance,board:game.board,cell:game.cell,item}
    loadMedia(params,game.mediaOwner,body=>api('party/media',{...params,...body}),()=>active)
      .then(blob=>{if(active){src=URL.createObjectURL(blob);setUrl(src)}})
      .catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false;if(src) URL.revokeObjectURL(src)}
  },[game.instance,game.board,game.cell,item,game.mediaOwner,room.token])
  if(!url||error)return <p>{error||'Загружаем медиа…'}</p>
  const props={src:url,onError:()=>setError('Браузер не смог открыть файл')}
  return type==='image'?<img {...props} style={game.timers.progressive&&game.reading?{animation:"si-uncover "+game.timers.partial+"s linear both"}:undefined} alt="Иллюстрация к вопросу"/>:type==='audio'?<audio {...props} controls/>:<video {...props} controls playsInline/>
}

export default function SiGame(props){
  const {game:g,back}=props
  if(g?.game_id!=='sigame')return <div className="game-wait">Подключаемся к табло… <button onClick={back}>В лобби</button></div>
  return <Table {...props}/>
}

function Narrator({g,room}){
  const [preference,set]=useState(()=>localStorage.getItem('si-narrate'))
  const enabled=preference?preference==='on':g.autoHost
  const [status,report]=useState('')
  const retry=React.useRef(null)
  const [attempt,setAttempt]=useState(0)
  const text=['buzz','judge','write'].includes(g.phase)&&!g.paused?g.question:''
  const {code,token}=room
  const {instance,board,cell}=g
  useEffect(()=>{
    report('')
    if(!enabled||!text)return
    const controller=new AbortController()
    const player=new Audio()
    let url,active=true
    report('Загрузка голоса…')
    async function load(offset){
      for(let attempt=0;active&&attempt<2;attempt++){
        const timer=setTimeout(()=>controller.abort(),13500)
        try{
          const response=await fetch('/api/si/voice',{method:'POST',signal:controller.signal,
            headers:{'Content-Type':'application/json'},body:JSON.stringify({code,token,instance,board,cell,offset})})
          if(response.status===200){
            const blob=await response.blob()
            if(blob.size>44)return {blob,next:Number(response.headers.get('X-Next-Offset'))}
          }
          if(response.status===403||response.status===409)break
        }catch{if(controller.signal.aborted)break}
        finally{clearTimeout(timer)}
        if(!attempt)await new Promise(resolve=>setTimeout(resolve,750))
      }
      return null
    }
    async function read(offset,request){
      const part=await request
      if(!active)return
      if(!part){
        report('Повторить озвучку')
        retry.current=()=>{setAttempt(n=>n+1)}
        return
      }
      if(url)URL.revokeObjectURL(url)
      player.src=url=URL.createObjectURL(part.blob)
      async function play(){
        try{
          await player.play()
          if(!active)return
          report('')
          retry.current=null
          if(part.next){
            const next=load(part.next)
            player.onended=()=>read(part.next,next)
          }else player.onended=null
        }catch{
          if(!active)return
          report('▶ Воспроизвести')
          retry.current=play
        }
      }
      await play()
    }
    read(0,load(0))
    return ()=>{
      active=false
      retry.current=null
      controller.abort()
      player.pause()
      if(url)URL.revokeObjectURL(url)
    }
  },[enabled,text,instance,board,cell,code,token,attempt])
  return <>{retry.current&&status&&<button onClick={()=>retry.current?.()}>{status}</button>}<button aria-pressed={enabled} onClick={()=>{
    const value=enabled?'off':'on'
    localStorage.setItem('si-narrate',value)
    set(value)
  }}>{enabled?(status&&!retry.current?status:'Голос Кабана · вкл'):'Включить голос Кабана'}</button></>
}

export function Spectator({ticket,exit}){
  const [frame,set]=useState(null),[error,warn]=useState('')
  useEffect(()=>{
    let stopped=false,timer,token='',version=-1,images={}
    async function read(){
      try{
        const res=await fetch('/api/si/watch',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({code:ticket.code,token,version,password:token?'':ticket.password})})
        const data=await res.json()
        if(stopped)return
        if(!res.ok){warn(data.detail||'Нет доступа');return}
        token=data.token
        version=data.game.portraitVersion
        images=data.images||images
        set({game:data.game,room:{token,code:ticket.code},images})
        warn('')
      }catch{if(!stopped)warn('Нет связи. Повторяем подключение…')}
      if(!stopped)timer=setTimeout(read,600)
    }
    read()
    return ()=>{stopped=true;clearTimeout(timer)}
  },[ticket])
  if(!frame||error)return <main className="sh"><button onClick={exit}>← В зал</button>{error||'Подключаемся…'}</main>
  async function media(path,body){
    const res=await fetch('/api/party/media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!res.ok)throw Error('Медиа недоступно')
    return res.json()
  }
  return <Table {...frame} api={media} act={()=>{}} back={exit} leave={exit}/>
}

function Vote({g,send,busy}){
  const v=g.vote
  return <div style={{position:'fixed',inset:0,zIndex:2000,background:'#071626ac',display:'grid',placeItems:'center'}}>
    <section style={{background:'var(--paper,#fff4df)',color:'var(--ink,#18392f)',padding:24,borderRadius:18,maxWidth:'min(92vw,580px)',overflowWrap:'anywhere'}}>
      <h2>Апелляция · {v.left} с</h2>
      <p>{v.question}</p><p>Ответ пакета · {v.answer}</p>
      <p>{v.name} · {v.reply||'Устный ответ или пропуск'}</p>
      <strong>{v.correct?'Отменить зачёт?':'Засчитать ответ?'}</strong>
      <p>За · {v.yes} / {v.total} · Проголосовали {v.count}</p>
      {v.canVote?<div className="si-actions"><button disabled={busy} onClick={()=>send('vote','yes')}>За пересмотр</button><button disabled={busy} onClick={()=>send('vote','no')}>Против</button></div>:<small>Ожидаем решения большинства</small>}
    </section>
  </div>
}


function Table({game:g,images,room,leave,act,back,rules,busy,error,api,managePlayer}){
  const camera=React.useContext(CameraContext)
  const {theme,palette,setTheme}=useSiTheme()
  const [tab,open]=useState('')
  const [full,setFull]=useState(false)
  const loaded=usePortraits(g,room,api)
  const portraits=g.spectating?{images}:loaded
  const edit=()=>open('settings')
  useEffect(()=>{
    const update=()=>setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange',update)
    return ()=>document.removeEventListener('fullscreenchange',update)
  },[])
  const {phase,scores}=g, host=g.isPresenter, me=scores.find(p=>p.me)
  const send=(action,value='')=>act('action',{action,value:String(value),round:g.round,instance:g.instance})
  const clock=useGameClock(g,me)
  const bindings=useBindings(g,clock,send,busy,tab)
  const reveal=!host&&g.answer&&['result','review'].includes(phase)
  const next=g.board+1<g.boards?'Следующий раунд':g.hasFinal?'К финалу':'Завершить игру'
  const groups=new Map()
  g.cells?.forEach((q,i)=>{
    if(!groups.has(q.topic))groups.set(q.topic,[])
    groups.get(q.topic).push({...q,i})
  })
  const verdict=(index='')=><div className="si-actions">
    <button disabled={busy} onClick={()=>send('yes',index)}>Верно</button>
    <button className="miss" disabled={busy} onClick={()=>send('no',index)}>Ошибка</button>
  </div>
  const hint={
    board:g.canPick&&!host?'Ты выбираешь следующий вопрос':g.chooser+', выбери следующий вопрос',
    buzz:clock.mine?'Фальстарт! Блокировка '+Math.ceil(clock.mine/1000)+' с':clock.reading?'Думаем. Ждём сигнала':host?'Ждём нажатия кнопки':g.eligibleBuzz?'Можно отвечать':'Ждём других игроков',
    judge:g.deciding?'Ведущий оценивает ответ':(g.written?'Пишет ':'Отвечает ')+g.actor, result:'Правильный ответ', give:g.chooser+' передаёт вопрос',
    auction:'Ставка игрока '+g.turn, cost:g.actor+' выбирает цену',remove:g.turn+' вычёркивает тему',
    bet:'Сделайте ставки', write:'Запишите ответ',review:'Проверяем ответы',finished:'Игра завершена'
  }[phase]
  const seats=g.seatCount?Array.from({length:g.seatCount},(_,i)=>scores.find(p=>p.position===i)):[...scores].sort((a,b)=>a.index-b.index)
  const appeal=async text=>{if(await send('chat',text))open('chat')}
  const complaints=<div className="si-actions">
    {['Пожаловаться'].map(label=><button key={label} disabled={busy} title="Отправить ведущему в чат" onClick={()=>appeal(label+' · '+(g.topic||'Табло'))}>{label}</button>)}
  </div>
  const controls=g.appeals?.length?<>{g.appeals.map(a=><button key={a.index} disabled={busy} onClick={()=>send('appeal',a.index)}>{a.correct?'Оспорить · '+a.name:'Апелляция'}</button>)}</>:phase==='buzz'?(host?<button disabled={busy} onClick={()=>send('skip')}>Открыть ответ</button>:me&&<>
    <button className="pass" disabled={!bindings.ready||!!clock.reading} onClick={()=>bindings.press('pass')}>Пас <kbd>{keyName(bindings.keys.pass)}</kbd></button>
    <button className={'hit'+(clock.reading?' waiting':'')} disabled={!bindings.ready} onClick={()=>bindings.press('buzz')}>
      {clock.mine?'Фальстарт':clock.reading?'Жди сигнала':'Ответить'} <kbd>{keyName(bindings.keys.buzz)}</kbd>
    </button>
  </>):phase==='judge'&&host?(g.written&&!g.reply?<strong>Ждём ответ игрока</strong>:verdict()):phase==='result'&&host?<button disabled={busy} onClick={()=>act('next',{})}>Дальше</button>:
    ['board','result','judge'].includes(phase)&&me?complaints:null
  const exit=leave||(()=>{if(!g.isOwner||phase==='finished'||confirm('Остановить игру для всех?'))back()})
  return <main className="si" data-si-theme={palette}>
    {g.vote&&<Vote {...{g,send,busy}}/>}
    <aside className="si-left">
      <nav>
        <button onClick={exit} aria-label={leave?"Выйти из комнаты":"В лобби"} title={leave?"Выйти из комнаты":"В лобби"}><ArrowRightStartOnRectangleIcon/></button>
        <strong>{g.ending?'Финал':(g.board+1)+' / '+g.boards}</strong>
        {document.fullscreenEnabled&&<button title="Полный экран" aria-label="Полный экран" onClick={()=>full?document.exitFullscreen():document.documentElement.requestFullscreen()}>{full?<ArrowsPointingInIcon/>:<ArrowsPointingOutIcon/>}</button>}
        <button className="si-hide" aria-label="Открыть чат" onClick={()=>open('chat')}><ChatBubbleOvalLeftIcon/></button>
      </nav>
      {leave&&g.isOwner&&<button className="si-cam-live" onClick={()=>{if(confirm("Завершить игру для всех?"))back()}}>Завершить игру</button>}
      {camera?.enabled&&<button className="si-cam-live" onClick={()=>camera.setEnabled(false)}>Камера включена · выключить</button>}
      <Narrator g={g} room={room}/>
      <div className="si-round">{g.ending?'Финал':'Раунд '+(g.board+1)}</div>
      <div className="si-host"><SeatPortrait name={g.hostName} offline={!!g.presenterSeconds} images={portraits.images} seat="host" edit={host?edit:null}/><strong>{g.hostName}{g.presenterSeconds?' · '+reservation(g.presenterSeconds):''}</strong></div>
      <div className="si-hint" aria-live="polite">{g.paused?'Игра на паузе':g.highlight!=null?'Вопрос за '+g.cells[g.highlight].price:!host&&!me?'Ты зритель':hint}</div>
      {host&&g.answer?<div className="si-private"><small>Правильный ответ</small><b>{g.answer}</b>
        {phase==='judge'&&g.reply&&<><small>{g.actor}</small><b>{g.reply}</b></>}
      </div>:<img className="si-professor"  src="/images/si-professor.png" alt="Кабан-профессор"/>}
    </aside>
    <section className="si-stage">
      <div className="si-heading"><b>{g.highlight!=null?'Выбран вопрос':phase==='board'?'Выбирает · '+g.chooser:g.topic||g.pack}</b><span>{(phase==='judge'?g.written:g.timers.written)?'Письменно':'Устно'}</span></div>
      <div className="si-content" inert={g.paused?'':undefined}>
      {reveal?<div className="si-question si-reveal"><strong>Правильный ответ</strong><h2>{g.answer}</h2></div>:phase==='board'?<div className="si-grid"  style={{'--rows':groups.size,'--cols':Math.max(...Array.from(groups.values(),r=>r.length))}}>
        {[...groups].map(([topic,row],index)=><div className="si-row" key={topic}>
          <Topic topic={topic} index={index}/>{row.map(({price,i})=><button key={i} className={g.highlight===i?"si-selected":undefined} aria-label={topic+' за '+price} disabled={busy||!g.canPick||g.used.includes(i)} onClick={()=>send('pick',i)}>{g.used.includes(i)?'':price}</button>)}
        </div>)}
      </div>:<div className={'si-question si-'+phase} aria-live="polite">
        {!g.ending&&g.kind!=='simple'&&<h3>{{stake:'Аукцион',secret:'Кот в мешке',secretPublicPrice:'Кот с открытой ценой',secretNoQuestion:'Кот · подарок',noRisk:'Без риска · двойная цена',stakeAll:'Ставки всех игроков'}[g.kind]}</h3>}
        {phase==='remove'&&<><div className="si-actions">{g.themes.map(t=><button key={t.index} disabled={busy||!g.canMove} onClick={()=>send('remove',t.index)}>{t.name}</button>)}</div></>}
        {g.topic&&<strong>{g.topic} {g.price!=null&&' · '+g.price}</strong>}
        {phase==='give'&&<><h2>{g.chooser} передаёт вопрос</h2>
          {g.prices&&<p>Цена · {g.prices.join(' / ')}</p>}
          <div className="si-actions">{scores.filter(p=>!g.exclude||!p.chooser).map(p=><button key={p.index} disabled={busy||!g.canPick} onClick={()=>send('give',p.index)}>{p.name}</button>)}</div></>}
        {phase==='cost'&&<><h2>{g.actor} выбирает цену</h2>
          <div className="si-actions">{g.prices.map(n=><button key={n} disabled={busy||!g.canCost} onClick={()=>send('cost',n)}>{n}</button>)}</div></>}
        {phase==='auction'&&<><h2>Ходит {g.turn}</h2><p>{g.leader?g.leader+' · '+g.price:'Номинал · '+g.price}{g.allIn?' · ва-банк':''}</p>
          {g.canMove&&<div className="si-actions">
            {g.leader?<button disabled={busy} onClick={()=>send('pass')}>Пас</button>:<button disabled={busy} onClick={()=>send('bid',g.price)}>Номинал</button>}
            {g.limit>g.price&&<button disabled={busy} onClick={()=>send('bid',g.limit)}>Ва-банк · {g.limit}</button>}
            {!g.allIn&&g.limit>g.price+1&&<form key={g.round} onSubmit={e=>{e.preventDefault();send('bid',e.target.elements.bid.value)}}>
              <input name="bid" type="number" min={g.price+1} max={g.limit} required placeholder="Ставка"/><button disabled={busy}>Повысить</button>
            </form>}
          </div>}
        </>}
        {g.question&&<h2>{g.question}</h2>}
        {g.media?.map((type,i)=><Media key={g.board+'-'+g.cell+'-'+i} game={g} room={room} api={api} type={type} item={i}/>)}
        {phase==='judge'&&g.written&&g.myTurn&&!g.deciding&&<form key={g.round} onSubmit={e=>{e.preventDefault();send('reply',e.target.elements.reply.value)}}>
          <input name="reply" autoFocus required maxLength={240} placeholder="Твой ответ" aria-label="Твой ответ"/>
          <button disabled={busy}>Отправить</button>
        </form>}
        {phase==='judge'&&!host&&g.reply&&<p>{g.actor} · <b>{g.reply}</b></p>}
        {phase==='judge'&&g.deciding&&host&&<p>Без решения ответ будет засчитан как неверный</p>}
        {!host&&phase==='finished'&&g.answer&&<h2>{g.answer}</h2>}
        {phase==='bet'&&<h2>Сделайте ставки</h2>}
        {['bet','write'].includes(phase)&&<>
          {host?<><p>Готовы {scores.filter(p=>phase==='bet'?p.betPlaced:p.sent).length} из {scores.length}</p>
            <button disabled={busy} onClick={()=>send(phase==='bet'?'open':'close')}>{phase==='bet'?'Открыть вопрос':'Завершить приём ответов'}</button></>:
            me&&((phase==='bet'?me.betPlaced:me.sent)?<p>{phase==='bet'?'Ставка принята · '+g.myBet:'Ответ принят'}</p>:
            <form key={phase} onSubmit={e=>{e.preventDefault();send(phase,e.target.elements.entry.value)}}>
              <input required name="entry" type={phase==='bet'?'number':'text'} min="0" max={Math.max(0,me.score)} maxLength={160} placeholder={phase==='bet'?'От 0 до '+Math.max(0,me.score):'Твой ответ'}/>
              <button disabled={busy}>Отправить</button>
            </form>)}
        </>}
        {phase==='finished'&&<><h2>🏆 {scores.filter(p=>p.score===scores[0].score).map(p=>p.name).join(' · ')}</h2><button onClick={back}>В лобби</button></>}
      </div>}
      </div>
      <TimeBar g={g} clock={clock}/>
      {g.paused?<div className="si-pause">Пауза</div>:controls&&<div className="si-actions si-bar">{controls}</div>}
      {error&&<p role="alert">{error}</p>}
    </section>
    <section className="si-scores">{seats.map((p,i)=>!p?<OpenSeat key={i} number={i+1} reserved={g.reserved?.[i]} seconds={g.reservedSeconds?.[i]}/>:<article key={i} data-offline={p.offline} className={(clock.stun(p)?'si-stunned ':'')+(p.me?'mine ':'')+((phase==='board'?p.chooser:phase==='judge'&&g.actorIndex===p.index)?'active':'')}>
      {p.bet==null?<SeatPortrait name={p.name} offline={p.offline} images={portraits.images} seat={p.index} edit={p.me?edit:null}/>:<div className="si-submission">
        <p>{p.answer||'Нет ответа'} · {p.verdict==='yes'?'+':p.verdict==='no'?'−':'ставка '}{p.bet}</p>
        {phase==='review'&&host&&!p.verdict&&(p.answer?verdict(p.index):<button disabled={busy} onClick={()=>send('no',p.index)}>Засчитать пропуск</button>)}
      </div>}
      {clock.stun(p)>0&&<span className="si-stun-label">Фальстарт · {Math.ceil(clock.stun(p)/1000)} с</span>}
      {phase==='board'&&g.highlight==null&&p.chooser&&<span className="si-turn">Выбирает</span>}
      <strong title={p.name}>{p.name}</strong><b>{p.offline?reservation(p.reservedSeconds)+' · ':''}{p.score}</b>
    </article>)}</section>
    {g.spectating?<aside style={{gridColumn:3,gridRow:'1 / -1',padding:12,color:'var(--ink)',background:'var(--paper)'}}><b>Режим зрителя</b><p>{g.pack}</p><button onClick={leave}>В зал</button></aside>:<Sidebar {...{g,room,portraits,me,send,busy,rules,tab,open,next,managePlayer,bindings,theme,setTheme}}/>}
  </main>
}
