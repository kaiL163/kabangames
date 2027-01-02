import {Results,useBackdrop,ScreenButton,useScreen} from './Stage.jsx'
import {Library} from './SiSocial.jsx'
import {useSiTheme,TimeBar,useGameClock,useBindings,keyName} from './SiTiming.jsx'
import {GlobeAltIcon,MusicalNoteIcon,FilmIcon,TrophyIcon,BookOpenIcon,CalculatorIcon,BeakerIcon,StarIcon,SunIcon,MapIcon,CakeIcon,LanguageIcon,PuzzlePieceIcon,AcademicCapIcon,FireIcon} from '@heroicons/react/24/solid'
import {ArrowRightStartOnRectangleIcon,ChatBubbleOvalLeftIcon,ArrowsPointingOutIcon,ArrowsPointingInIcon} from '@heroicons/react/24/solid'
import {CameraContext} from './CameraStrip.jsx'
import {SeatPortrait,Sidebar,usePortraits} from './SiPanel.jsx'
import React,{useEffect,useRef,useState} from 'react'
import {readPack} from './siq'
import {findMedia,useMediaSync} from './siMedia'
import {Clip,Volume} from './SiClip.jsx'
import {HtmlContent,PointImage} from './SiContent.jsx'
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

function Issues({title,rows}){
  if(!rows?.length)return null
  return <details><summary>{title} · {rows.length}</summary>
    <ul>{rows.map((r,i)=><li key={i}>{r.round&&'Раунд «'+r.round+'», '}{r.topic} {r.price} — {r.reason}</li>)}</ul>
  </details>
}
export function PackIssues({pack}){
  return <><Issues title="Пропущены" rows={pack.skipped}/><Issues title="Сыграют с упрощением" rows={pack.notes}/></>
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
    {p&&<p>Раундов — {p.boards.length}, вопросов — {p.boards.flat().length}, пропущено — {pack.skipped.length}. {p.finals.length?'Тем в финале — '+p.finals.length+'.':'Без финала.'}</p>}
    {p&&<PackIssues pack={pack}/>}
    <Library setPack={setPack}/><label>Свой пак .siq<input type="file" accept=".siq" disabled={pack?.pending&&!pack.error} onChange={pick}/></label>
    {pack&&<button type="button" disabled={pack.pending&&!pack.error} onClick={()=>setPack(null)}>Встроенный набор</button>}
    <small>Все типы вопросов, варианты, числа, точка на картинке и HTML. Медиа до 24 МБ на файл. Не закрывай вкладку: из неё загружаются файлы следующих раундов.</small>
  </section>
}

// Progress is unknown for the uploader, bots and old versions of the app.
export const loading=percent=>percent!=null&&percent<100?'Загрузка '+percent+'%':''

const timed=type=>type==='audio'||type==='video'

function Media({game,room,item,type,api,answer,html,lengths}){
  const [url,setUrl]=useState(null)
  const [page,setPage]=useState(null)
  const [error,setError]=useState('')
  const file=game.files?.[item]
  const loaded=useRef('')
  useEffect(()=>{
    const place=[game.instance,game.board,game.cell,item,room.token].join()
    // The server may get the file after it has already come directly.
    if(loaded.current===place)return
    let active=true
    findMedia({game,room,item,call:api,active:()=>active})
      .then(blob=>{if(!active)return;loaded.current=place;setError('');if(type==='html')setPage(blob);else setUrl(URL.createObjectURL(blob))})
      .catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[game.instance,game.board,game.cell,item,game.mediaOwner,room.token,file?.id??file])
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url])
  const place=i=>game.board+'-'+game.cell+'-'+i
  useEffect(()=>{if(error)lengths.set(place(item),0)},[error])
  if(page)return <HtmlContent blob={page} {...html}/>
  if(!url||error)return <p>{error||'Загружаем медиа…'}</p>
  const fail=()=>setError('Браузер не смог открыть файл')
  if(timed(type)){
    const first=answer?game.reveal:0
    const before=game.media.flatMap((kind,i)=>i>=first&&i<item&&timed(kind)?[place(i)]:[])
    const clip=game.clip?.part===(answer?'answer':'question')?game.clip:null
    return <Clip {...{type,src:url,clip,before,lengths,answer}} name={place(item)} onError={fail}/>
  }
  const props={src:url,'data-answer':answer||undefined,onError:fail}
  return <img {...props} style={game.timers.progressive&&game.reading&&!answer?{animation:"si-uncover "+game.timers.partial+"s linear both"}:undefined} alt="Иллюстрация к вопросу"/>
}

export function Options({g,pick,renderMedia}){
  return <div className="si-options" data-media={g.options.some(o=>o.media!=null)}>{g.options.map(o=><button type="button" key={o.label}
    disabled={!pick||g.missed?.includes(o.label)} data-missed={g.missed?.includes(o.label)||undefined} onClick={()=>pick(o.label)}>
    <b>{o.label}</b>{o.media!=null?renderMedia(g.media[o.media],o.media):<span>{o.text}</span>}</button>)}</div>
}

export default function SiGame(props){
  const {game:g,back}=props
  if(g?.game_id!=='sigame')return <div className="game-wait">Подключаемся к табло… <button onClick={back}>В лобби</button></div>
  return <Table {...props}/>
}

async function spectate(path,body){
  const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!res.ok)throw Object.assign(Error('Медиа недоступно'),{status:res.status})
  return res.json()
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
        set({game:data.game,media:data.media,room:{token,code:ticket.code},images})
        warn('')
      }catch{if(!stopped)warn('Нет связи. Повторяем подключение…')}
      if(!stopped)timer=setTimeout(read,600)
    }
    read()
    return ()=>{stopped=true;clearTimeout(timer)}
  },[ticket])
  useMediaSync(frame?.room,frame?.media,frame?.game,spectate)
  if(!frame||error)return <main className="sh"><button onClick={exit}>← В зал</button>{error||'Подключаемся…'}</main>
  return <Table {...frame} api={spectate} act={()=>{}} back={exit} leave={exit}/>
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
  const background=useBackdrop(room,g.customBackground)
  useScreen(g,background)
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
  const shown=g.reveal??g.media?.length
  const lengths=useRef(new Map()).current
  const answering=!g.paused&&!busy&&(phase==='judge'&&g.myTurn&&!g.deciding?'reply':phase==='write'&&me&&!me.sent?'write':null)
  const html={me:me||{name:host?g.hostName:''},role:host?'showman':me?'player':'viewer',active:!!answering,paused:!!g.paused,onResult:good=>send('auto',good?'yes':'no')}
  const media=(type,i)=><Media key={g.board+'-'+g.cell+'-'+i} game={g} room={room} api={api} type={type} item={i} answer={i>=shown} html={html} lengths={lengths}/>
  const point=()=><PointImage key={g.board+'-'+g.cell+'-point'} target={g.target} points={g.points} pick={answering?value=>send(answering,value):null}>{media('image',g.pointItem)}</PointImage>
  const extra=<>{g.comment&&<p className="si-comment">{g.comment}</p>}{g.media?.map((type,i)=>i>=shown&&media(type,i))}</>
  const verdict=(index='')=><div className="si-actions">
    <button disabled={busy} onClick={()=>send('yes',index)}>Верно</button>
    <button className="miss" disabled={busy} onClick={()=>send('no',index)}>Ошибка</button>
  </div>
  const hint={
    board:g.canPick&&!host?'Ты выбираешь следующий вопрос':g.chooser+', выбери следующий вопрос',
    buzz:clock.mine?'Фальстарт! Блокировка '+Math.ceil(clock.mine/1000)+' с':clock.reading?'Думаем. Ждём сигнала':host?'Ждём нажатия кнопки':g.eligibleBuzz?'Можно отвечать':'Ждём других игроков',
    judge:g.options?'Выбирает ответ '+g.actor:g.mode==='point'?'Ставит точку '+g.actor:g.deciding?'Ведущий оценивает ответ':(g.written?'Пишет ':'Отвечает ')+g.actor, result:'Правильный ответ', give:g.chooser+' передаёт вопрос',
    auction:'Ставка игрока '+g.turn, cost:g.actor+' выбирает цену',remove:g.turn+' вычёркивает тему',
    bet:'Сделайте ставки', write:g.options?'Выберите ответ':g.mode==='point'?'Отметьте точку':'Запишите ответ',review:'Проверяем ответы',finished:'Игра завершена'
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
  return <main className="si" style={background} data-mood={phase==='finished'?'win':phase==='result'?(scores.some(p=>p.reaction==='right')?'happy':'sad'):phase} data-si-theme={palette}>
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

      {host&&<ScreenButton/>}
      <div className="si-round">{g.ending?'Финал':'Раунд '+(g.board+1)}</div>
      <div className="si-host"><SeatPortrait name={g.hostName} offline={!!g.presenterSeconds} images={portraits.images} seat="host" edit={host?edit:null}/><strong>{g.hostName}{g.presenterSeconds?' · '+reservation(g.presenterSeconds):loading(g.presenterLoaded)&&' · '+loading(g.presenterLoaded)}</strong></div>
      <div className="si-hint" aria-live="polite">{g.paused?'Игра на паузе':g.highlight!=null?'Вопрос за '+g.cells[g.highlight].price:!host&&!me?'Ты зритель':hint}</div>
      {host&&g.answer?<div className="si-private"><small>Правильный ответ</small><b>{g.answer}</b>
        {phase==='judge'&&g.reply&&<><small>{g.actor}</small><b>{g.reply}</b></>}
      </div>:<img className="si-professor"  src="/images/si-professor.png" alt="Кабан-профессор"/>}
    </aside>
    <section className="si-stage">
      <div className="si-heading"><b>{g.highlight!=null?'Выбран вопрос':phase==='board'?'Выбирает · '+g.chooser:g.topic||g.pack}</b><span>{g.options?'Варианты':g.mode==='point'?'Точка':g.mode==='number'?'Число':phase==='write'||(phase==='judge'?g.written:g.timers.written)?'Письменно':'Устно'}</span>{g.media?.some(timed)&&<Volume/>}</div>
      <div className="si-content" inert={g.paused?'':undefined}>
      {phase==='finished'?<Results scores={scores} answer={g.answer} back={leave||back}>{g.ending&&<>{g.mode==='point'&&point()}{extra}</>}</Results>:reveal?<div className="si-question si-reveal"><strong>Правильный ответ</strong><h2>{g.answer}</h2>{g.mode==='point'&&point()}{extra}</div>:phase==='board'?<div className="si-grid"  style={{'--rows':groups.size,'--cols':Math.max(...Array.from(groups.values(),r=>r.length))}}>
        {[...groups].map(([topic,row],index)=><div className="si-row" key={topic}>
          <Topic topic={topic} index={index}/>{row.map(({price,i})=><button key={i} className={g.highlight===i?"si-selected":undefined} aria-label={topic+' за '+price} disabled={busy||!g.canPick||g.used.includes(i)} onClick={()=>send('pick',i)}>{g.used.includes(i)?'':price}</button>)}
        </div>)}
      </div>:<div className={'si-question si-'+phase} aria-live="polite">
        {!g.ending&&g.kind!=='simple'&&<h3>{{stake:'Аукцион',secret:'Кот в мешке',secretPublicPrice:'Кот с открытой ценой',secretNoQuestion:'Кот · подарок',noRisk:'Без риска · двойная цена',stakeAll:'Ставки всех игроков',forAll:'Вопрос для всех'}[g.kind]}</h3>}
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
        {g.media?.map((type,i)=>i<shown&&!g.options?.some(o=>o.media===i)&&(i===g.pointItem?point():media(type,i)))}
        {g.options&&<Options g={g} renderMedia={media} pick={answering?label=>send(answering,label):null}/>}
        {extra}
        {phase==='judge'&&g.written&&!g.options&&g.mode!=='point'&&g.myTurn&&!g.deciding&&<form key={g.round} onSubmit={e=>{e.preventDefault();send('reply',e.target.elements.reply.value)}}>
          <input name="reply" type={g.mode==='number'?'number':'text'} step="any" autoFocus required maxLength={240} placeholder={g.mode==='number'?'Число':'Твой ответ'} aria-label="Твой ответ"/>
          <button disabled={busy}>Отправить</button>
        </form>}
        {phase==='judge'&&!host&&g.reply&&<p>{g.actor} · <b>{g.reply}</b></p>}
        {phase==='judge'&&g.deciding&&host&&<p>Без решения ответ будет засчитан как неверный</p>}
        {phase==='bet'&&<h2>Сделайте ставки</h2>}
        {['bet','write'].includes(phase)&&<>
          {host?<><p>Готовы {scores.filter(p=>phase==='bet'?p.betPlaced:p.sent).length} из {scores.length}</p>
            <button disabled={busy} onClick={()=>send(phase==='bet'?'open':'close')}>{phase==='bet'?'Открыть вопрос':'Завершить приём ответов'}</button></>:
            me&&((phase==='bet'?me.betPlaced:me.sent)?<p>{phase==='bet'?'Ставка принята · '+g.myBet:'Ответ принят'}</p>:
            !(phase==='write'&&(g.options||g.mode==='point'))&&<form key={phase} onSubmit={e=>{e.preventDefault();send(phase,e.target.elements.entry.value)}}>
              <input required name="entry" type={phase==='bet'||g.mode==='number'?'number':'text'} {...(phase==='bet'?{min:0,max:Math.max(0,me.score)}:{step:'any'})} maxLength={160} placeholder={phase==='bet'?'От 0 до '+Math.max(0,me.score):'Твой ответ'}/>
              <button disabled={busy}>Отправить</button>
            </form>)}
        </>}
      </div>}
      </div>
      <TimeBar g={g} clock={clock}/>
      {g.paused?<div className="si-pause">Пауза</div>:controls&&<div className="si-actions si-bar">{controls}</div>}
      {error&&<p role="alert">{error}</p>}
    </section>
    <section className="si-scores">{seats.map((p,i)=>!p?<OpenSeat key={i} number={i+1} reserved={g.reserved?.[i]} seconds={g.reservedSeconds?.[i]}/>:<article key={i} data-reaction={phase==='judge'&&g.actorIndex===p.index?'think':p.reaction} data-offline={p.offline} className={(clock.stun(p)?'si-stunned ':'')+(p.me?'mine ':'')+((phase==='board'?p.chooser:phase==='judge'&&g.actorIndex===p.index)?'active':'')}>
      {p.bet==null?<SeatPortrait name={p.name} offline={p.offline} images={portraits.images} seat={p.index} edit={p.me?edit:null}/>:<div className="si-submission">
        <p>{p.answer||'Нет ответа'} · {p.verdict==='yes'?'+':p.verdict==='no'?'−':'ставка '}{p.bet}</p>
        {phase==='review'&&host&&!p.verdict&&(p.answer?verdict(p.index):<button disabled={busy} onClick={()=>send('no',p.index)}>Засчитать пропуск</button>)}
      </div>}
      {clock.stun(p)>0&&<span className="si-stun-label">Фальстарт · {Math.ceil(clock.stun(p)/1000)} с</span>}
      {phase==='board'&&g.highlight==null&&p.chooser&&<span className="si-turn">Выбирает</span>}
      <strong title={p.name}>{p.name}</strong><b>{p.offline?reservation(p.reservedSeconds)+' · ':loading(p.loaded)&&loading(p.loaded)+' · '}{p.score}</b>
    </article>)}</section>
    {g.spectating?<aside style={{gridColumn:3,gridRow:'1 / -1',padding:12,color:'var(--ink)',background:'var(--paper)'}}><b>Режим зрителя</b><p>{g.pack}</p><button onClick={leave}>В зал</button></aside>:<Sidebar {...{g,room,api,portraits,me,send,busy,rules,tab,open,next,managePlayer,bindings,theme,setTheme}}/>}
  </main>
}
