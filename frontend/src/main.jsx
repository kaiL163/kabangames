import {RoomMedia} from './RoomMedia.jsx'
import DesktopProfile from './DesktopProfile.jsx'
import {applyTheme as applyDesktopTheme} from './Theme.jsx'
import AdminPage from './Admin.jsx'
import Colonist from './Colonist.jsx'
import {MonopolyGame, MonopolyHub, MonopolyProfile} from './Monopoly.jsx'
import {SandboxControls, SandboxEntry, sandboxRequest, selectTestSeat, testRoomBase, testRoomId} from './Sandbox.jsx'
import Tabletop from './Tabletop.jsx'
import Codenames from './Codenames.jsx'
import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter, Link, Navigate, Route, Routes, matchPath, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom'
import Detective from './Detective.jsx'
import {CaseDialog} from './DetectiveUI.jsx'
import {SiHall,SiWaiting} from './SiHall.jsx'
import SiGame, {PackPicker} from './SiGame.jsx'
import {useMediaSync} from './siMedia'
import QuizGame from './QuizGame.jsx'
import WritingGame from './WritingGame.jsx'
import PartyRound from './PartyRound.jsx'
import BunkerGame from './BunkerGame.jsx'
import NewGames from './NewGames.jsx'
import CameraStrip, {CameraContext, CameraPlayers, CameraTile} from './CameraStrip.jsx'
import {AccountLink, AccountPage, AccountProvider, Avatar, useAccount} from './Account.jsx'
import {PlayerName, ReadyDock, RoomPeopleProvider} from './RoomPeople.jsx'
import './style.css'
import './usability.css'
import './site-polish.css'
import {Display} from './Stage.jsx'
import LocalGame from './LocalGame.jsx'
import {Garland,useWinter} from './Winter.jsx'

const cards = [
  ['boss','🎩','Босс и Подрывник','Тайные роли, две комнаты и обмен игроками'],
  ['domination','🌍','Мировое господство','Управляйте страной, заключайте союзы и развивайте города'],
  ['codenames','▦','Codenames','Командная игра в ассоциации, капитанов и тайных агентов'],
  ['monopoly','🎲','Монополия','Покупайте кварталы, торгуйте и развивайте город'],
  ['colonist','🏝️','Колонист','Торгуйте ресурсами, прокладывайте дороги и развивайте поселения на острове'],
  ['bunker','🚪','Бункер','Катастрофа, а мест в бункере на всех не хватит: докажи, что ты нужен'],
  ['detective','🕵️','Детективное дело','Изучайте улики, связывайте факты и раскройте преступление вместе'],
  ['sigame','🔔','Битва умов · SiGame','Выбирай тему, жми кнопку и рискуй очками в финале'],
  ['quiz','🧠','Викторина','Вопросы, ответы и немного азарта'],
  ['croc','🐊','Крокодил','Покажи слово без единого звука'],
  ['truth','🔥','Правда или действие','Узнайте друг друга получше'],
  ['who','👀','Кто скорее?','Выбирайте того, кому подходит вопрос'],
  ['finish','💬','Закончи фразу','Придумай неожиданное продолжение'],
  ['twotruths','🤥','Две правды и одна ложь','Угадай, какой факт выдуман'],
  ['screenwriter','🎬','Безумный сценарист','Сочините историю вместе'],
  ['emoji','🎞️','Фильм по эмодзи','Угадайте кино по значкам'],
  ['truefalse','🧐','Правда или фейк','Проверьте свои догадки'],
  ['words','📚','Значения слов','Угадайте смысл необычных слов'],
  ['cinema','🎥','Кино-викторина','Вопросы о фильмах'],
  ['filmguess','🎬','Угадай фильм','Узнайте кино по описанию'],
  ['carquiz','🚘','Угадай марку автомобиля','Угадайте бренд по эмблеме'],
  ['spy','🕵️','Шпион','Найдите шпиона среди игроков · от 4 человек'],
  ['reaction','⚡','Реакция','Ждите зелёного сигнала и избегайте ловушек · от 2 человек'],
]
const GAME_NAMES = Object.fromEntries(cards.map(([id, , title]) => [id, title]))
const NATIVE_ROOM_GAMES = new Set(['codenames', 'boss', 'domination', 'colonist', 'monopoly'])
// Games can opt out of the shared lobby when a standalone-only mode is added.
const GAME_AVAILABILITY = Object.fromEntries(cards.map(([id])=>[id,{party:!['detective','codenames','boss','domination','colonist','monopoly','bunker'].includes(id),standalone:['sigame','detective','codenames','boss','domination','colonist','monopoly','bunker'].includes(id)}]))
const UPCOMING_GAMES = [['hat','🎩','Шляпа','Команды, слова и таймер раунда']]
const PARTY_GAMES = new Set(['croc','truth','twotruths','screenwriter','who','spy','reaction','bunker','sigame'])
const QUIZ_GAMES = new Set(['quiz','emoji','truefalse','words','cinema','filmguess','carquiz'])
const SESSION_KEY = 'kaban-room'
const ruleInfo = {
 boss:{min:10,time:'15–25 мин',needs:'10, 14 или 18 игроков',how:'Три раунда, две комнаты. Выберите лидера голосованием и обменяйтесь игроками. Красным нужно свести Босса и Подрывника к финалу, синим — разделить их.'},
 domination:{min:3,time:'40–90 мин',needs:'Две страны и отдельный ведущий',how:'Пять раундов: приватное развитие, личные переговоры и сводка ведущего. Ведущий следит за странами в реальном времени и на третьем этапе показывает всем экологию мира и города.'},
 codenames:{min:4,time:'15–30 мин',needs:'2 или 3 команды и по капитану в каждой',how:'Капитаны отправляют шифры, агенты ищут свои слова. Открытия не ограничены. Есть отдельные часы команд и темы Minecraft, CS2, Dota 2. Для предателей нужно от трёх игроков на команду.'},
 detective:{min:2,time:'25–45 мин',needs:'Обсуждать улики вместе',how:'Изучайте материалы дела, открывайте связанные улики и сверяйте версии. Ведущий отправляет общее обвинение в финале.'},
 sigame:{min:2,time:'15–30 мин',needs:'Ведущий и голосовая связь',how:'Ведущий проверяет ответы. Выбери тему и цену до конца таймера. На оранжевой полосе читай вопрос. Раннее нажатие временно блокирует кнопку. На зелёной нажми «Ответить» или пробел и отвечай вслух. Клавиши и таймеры можно поменять в настройках. Верный ответ приносит очки и право выбора, ошибка отнимает цену вопроса. В финале сделай тайную ставку и напиши ответ за 30 секунд. За ошибку или пропуск ставка сгорает.'},
 quiz:{min:1,time:'5–15 мин',needs:'Ничего, кроме телефонов',how:'Выбирай ответ на своём устройстве до конца таймера. За правильный ответ — 100 очков плюс до 200 за скорость.'},
 croc:{min:2,time:'5–10 мин',needs:'Камера или личная встреча',how:'Показывай загаданное слово жестами, остальные вводят свои догадки. Угадавший и показывающий получают очки.'},
 truth:{min:2,time:'5–10 мин',needs:'Готовность говорить или выполнять задания',how:'Игрок выбирает правду или действие и выполняет выпавшее задание. Можно пропустить ход.'},
 who:{min:3,time:'5–10 мин',needs:'Ничего, кроме телефонов',how:'Все голосуют, кому больше подходит вопрос. Нельзя выбирать себя.'},
 finish:{min:3,time:'5–10 мин',needs:'Ничего, кроме телефонов',how:'Каждый придумывает продолжение фразы, затем все анонимно голосуют за самое смешное.'},
 twotruths:{min:3,time:'5–10 мин',needs:'Три факта о себе',how:'Все одновременно пишут по три факта о себе, один из них ложь, на это 5 минут. Потом по очереди угадывают выдумку каждого; выбор можно менять, пока не проголосуют все.'},
 screenwriter:{min:2,time:'5–10 мин',needs:'Фантазия и телефоны',how:'Каждый пишет продолжение истории, затем все голосуют анонимно. Победивший текст становится частью общего сюжета.'},
 emoji:{min:1,time:'5–15 мин',needs:'Ничего, кроме телефонов',how:'Угадай фильм по эмодзи. За правильный ответ до таймера получаешь очки.'},
 monopoly:{min:2,time:'20–60 мин',needs:'2–4 участника, можно с ботами',how:'Покупайте объекты, собирайте группы и торгуйте с другими игроками.'},
 colonist:{min:3,time:'40–90 мин',needs:'Можно добавить ботов',how:'Развивайте остров, торгуйте и наберите 10 очков.'},
 truefalse:{min:1,time:'5–15 мин',needs:'Ничего, кроме телефонов',how:'Реши, правда перед тобой или фейк. Отвечай до конца таймера.'},
 words:{min:1,time:'5–15 мин',needs:'Ничего, кроме телефонов',how:'Угадай значение необычного слова и выбери один из вариантов.'},
 cinema:{min:1,time:'5–15 мин',needs:'Ничего, кроме телефонов',how:'Отвечай на вопросы о кино. За верные ответы начисляются очки.'},
 filmguess:{min:1,time:'5–15 мин',needs:'Ничего, кроме телефонов',how:'Узнай фильм по описанию и выбери правильный вариант.'},
 carquiz:{min:1,time:'5–15 мин',needs:'Ничего, кроме телефонов',how:'Рассмотри замаскированную эмблему и выбери марку автомобиля.'},
 bunker:{min:4,time:'30–60 мин',needs:'Голосовой чат или все в одной комнате',how:'Случилась катастрофа, а в бункере мест только для половины. У каждого тайная карта: профессия, здоровье, хобби, фобия, багаж и другое. Каждый раунд все открывают характеристики, спорят, кто полезнее, и голосованием оставляют кого-то за дверью. В первом раунде открывают профессию и ещё одну карту, дальше — по одной. При ничьей лидеры оправдываются, и проходит переголосование. Особую карту можно сыграть один раз. В финале открываются все карты и видно, выживет ли группа.'},
 spy:{min:4,time:'8–15 мин',needs:'Чат или разговор в Discord',how:'У всех, кроме шпиона, одна локация. Задавайте друг другу вопросы, вычислите шпиона и проголосуйте.'},
 reaction:{min:2,time:'3–8 мин',needs:'Ничего, кроме телефонов',how:'Жди зелёный сигнал, нажимай как можно быстрее. Красный — ловушка: за фальстарт и ошибку снимаются очки.'}
}
async function api(action, body={}) {
  const headers={'Content-Type':'application/json'}
  if(testRoomId)headers['X-Kaban-Test-Room']=testRoomId
  const response=await fetch(`/api/${action}`,{method:'POST',headers,body:JSON.stringify(body)})
  const result=await response.json()
  if(!response.ok){
    const error=new Error(typeof result.detail==='string'?result.detail:'Не удалось выполнить запрос')
    error.status=response.status
    throw error
  }
  return result
}
function readSession(){try{const raw=localStorage.getItem(SESSION_KEY)||sessionStorage.getItem(SESSION_KEY);const value=JSON.parse(raw);if(!value?.code||!value?.token)return null;localStorage.setItem(SESSION_KEY,JSON.stringify(value));sessionStorage.removeItem(SESSION_KEY);return value}catch{return null}}
function saveSession(value){if(value)localStorage.setItem(SESSION_KEY,JSON.stringify(value));else localStorage.removeItem(SESSION_KEY);sessionStorage.removeItem(SESSION_KEY)}
function browserId(){let id=localStorage.getItem('kaban-browser-id');if(!id){id=crypto.randomUUID();localStorage.setItem('kaban-browser-id',id)}return id}
function Logo(){return <div className="logo kaban-logo" aria-label="KABAN GAMES — игры для своих"><img src="/images/kaban-brand-v2.webp" alt="" width="56" height="56"/> <span className="brand-lockup"><span className="brand-name">KABAN <b>GAMES</b></span><span className="brand-tagline">ИГРЫ ДЛЯ СВОИХ</span></span></div>}
const GAME_COVERS={sigame:'/images/sigame-boar.png',boss:'/images/boss-boars.webp',codenames:'/images/codenames-boars.webp',detective:'/images/detective-boar.png',domination:'/images/domination-boar.webp',monopoly:'/images/monopoly-boar.webp',hat:'/images/hat-boar.webp',bunker:'/images/bunker-boar.webp',colonist:'/images/colonist-boar.webp'}
const LOBBY_COVERS=['quiz','croc','truth','who','finish','twotruths','screenwriter','emoji','truefalse','words','cinema','filmguess','carquiz','spy','reaction']
function GameArtwork({id,icon,standalone=false}){
 const sprite=LOBBY_COVERS.indexOf(id)
 if(sprite!==-1)return (
  <span className="lobby-cover" aria-hidden="true" style={{backgroundPosition:`${(sprite%5)*25}% ${Math.floor(sprite/5)*50}%`}}/>
 )
 return GAME_COVERS[id]
  ? <img className={standalone?'standalone-cover':'game-cover'} src={GAME_COVERS[id]} alt="" width="1536" height="1024" loading="lazy"/>
  : <span className={standalone?'standalone-icon':'icon'}>{icon}</span>
}
function Header({room, nativeRoomGame}){return <header className="site-header"><Logo/><nav>{room&&<Link className="header-room-link" to={nativeRoomGame?`/lobby/${room.code}/game/${nativeRoomGame}`:`/lobby/${room.code}`}>{nativeRoomGame?'Комната':'Лобби'} {room.code}</Link>}<AccountLink/>{!testRoomId&&<Link className="pill" to="/join">Войти по коду ↗</Link>}</nav></header>}
function DesktopMenu(){
 const navigate=useNavigate()
 return <iframe title="Меню SiGame" src="/desktop-menu.html" allowFullScreen
   style={{position:'fixed',inset:0,width:'100%',height:'100%',border:0,zIndex:999}}
   onLoad={e=>{
     const frame=e.currentTarget.contentWindow
     frame.addEventListener('local',()=>navigate('/local'))
     frame.addEventListener('profile',()=>navigate('/desktop-profile'))
       frame.addEventListener('palette',({detail})=>applyDesktopTheme(detail))
       frame.addEventListener('hall',({detail})=>navigate('/sigame'+(detail?'?code='+encodeURIComponent(detail):'')))
   }}/>
}
function Home({room,data,nativeRoomGame,error}){const season=useWinter();const [variant,choose]=React.useState(()=>localStorage.getItem('kaban-home')||'auto');const winter=variant==='auto'?season:variant!=='classic';const frost=variant==='frost';return <><Header room={room} nativeRoomGame={nativeRoomGame}/>{winter&&<Garland/>}<main className="wrap" data-home={variant}><section className="hero"><div><div className="eyebrow"><span className="dot"/>{winter?'ПРАЗДНИЧНЫЙ ВЕЧЕР ДЛЯ СВОИХ':'ИГРЫ ДЛЯ СВОИХ'}</div><h1>{frost?'СНЕЖНЫЙ ВЕЧЕР?':winter?'НОВЫЙ ГОД?':'СОБРАЛИСЬ?'}<br/><em>ИГРАЕМ.</em></h1><p>Создавай лобби, зови друзей и выбирайте, {winter?'во что сыграть в эти праздники.':'во что сыграть сегодня.'}</p><div className="home-actions">{room?<Link className="button" to={data?.active_game?`/lobby/${room.code}/game/${data.active_game}`:`/lobby/${room.code}`}>{data?.active_game?'Вернуться в игру ↗':'Вернуться в лобби ↗'}</Link>:<Link className="button" to="/create">Создать лобби ↗</Link>}<a className="home-join" href="#games">Выбрать игру <span className="link-icon" aria-hidden="true">↓</span></a><Link className="home-join" to="/join">У меня есть код <span className="link-icon" aria-hidden="true">↗</span></Link></div><select className="home-style" aria-label="Оформление главной" value={variant} onChange={e=>{choose(e.target.value);localStorage.setItem('kaban-home',e.target.value)}}><option value="auto">По сезону</option><option value="classic">Классика</option><option value="holiday">Новогодняя ночь</option><option value="frost">Снежный вечер</option></select>{error&&<p className="room-error"  role="alert">{error}</p>}</div><figure className="party-hero-art"><img src={winter&&!frost?'/images/winter-boars.png':'/images/party-boars-hero.webp'} width="1200" height="1200" alt="Компания кабанов смеётся и играет за столом" fetchPriority="high"/><figcaption><span>ХОРОШИЙ ВЕЧЕР НАЧИНАЕТСЯ ЗДЕСЬ ↗</span><span className="party-hero-slogan"><strong>ВСЕ СВОИ.</strong> <strong>ВСЕ В ИГРЕ.</strong></span></figcaption></figure></section><div className="strip"><span>✳ ОДНО ЛОББИ</span><span>✳ НЕСКОЛЬКО ИГР</span><span>✳ ВСЁ БЕСПЛАТНО</span></div><section className="section" id="games"><div className="section-head"><div><div className="eyebrow"><span className="dot"/>ВЫБИРАЙ, ВО ЧТО ИГРАТЬ</div><h2>ОТДЕЛЬНЫЕ ИГРЫ.</h2><p className="catalog-intro">Большие игры живут в собственных комнатах. Для быстрых игр с переключением режимов создай общее лобби.</p></div></div><div className="grid catalog-games">{cards.filter(([id])=>GAME_AVAILABILITY[id].standalone).map(([id,icon,title,desc],i)=><Link to={id==="sigame"?"/sigame":id==="monopoly"?"/monopoly":`/create?game=${id}`} className={`game catalog-game ${GAME_COVERS[id]?'game--cover':''}`} key={id}><span className="num">{String(i+1).padStart(2,'0')} / KABAN GAMES</span><GameArtwork id={id} icon={icon}/><h3>{title}</h3><p>{desc}</p><div className="game-meta"><span>👥 от {ruleInfo[id].min} · ⏱ {ruleInfo[id].time}</span><span>🎒 {ruleInfo[id].needs}</span></div><span className="go">{id==="monopoly"?"Открыть раздел ↗":"Создать комнату ↗"}</span></Link>)}{UPCOMING_GAMES.map(([id,icon,title,desc])=><article className={`game upcoming-game ${GAME_COVERS[id]?'game--cover':''}`} key={id}><span className="num">СКОРО · ОТДЕЛЬНАЯ КОМНАТА</span><GameArtwork id={id} icon={icon}/><h3>{title}</h3><p>{desc}</p><span className="upcoming-badge">В разработке</span></article>)}</div></section><section className="section party-catalog"><div className="section-head"><div><div className="eyebrow">БЫСТРЫЕ ИГРЫ ДЛЯ КОМПАНИИ</div><h2>ОБЩЕЕ ЛОББИ.</h2><p className="catalog-intro">Одна компания, общий счёт и простые игры, между которыми можно переключаться.</p><Link className="button" to="/create">Создать общее лобби ↗</Link></div></div><div className="party-game-list">{cards.filter(([id])=>GAME_AVAILABILITY[id].party).map(([id,icon,title])=><Link key={id} to="/create" title="Создать общее лобби и выбрать эту игру">{icon} {title}</Link>)}</div></section><section className="section"><div className="section-head"><div><div className="eyebrow"><span className="dot"/>КАК ЭТО РАБОТАЕТ</div><h2>СНАЧАЛА СБОР.<br/>ПОТОМ ИГРА.</h2></div></div><div className="landing-steps"><p><b>01</b> Создай лобби и получи код.</p><p><b>02</b> Друзья входят по коду с телефонов.</p><p><b>03</b> Ведущий выбирает любую игру в лобби.</p></div></section></main></>}
function Create({room,create,busy,error}){const {profile}=useAccount();const [params]=useSearchParams();const gameId=params.get('game');const selectedGame=cards.find(([id])=>id===gameId&&GAME_AVAILABILITY[id]?.standalone);const [name,setName]=useState(null);const visibleName=name??profile?.nickname??'';if(gameId==='sigame')return <Navigate to='/sigame' replace/>;if(gameId==='monopoly')return <Navigate to='/monopoly' replace/>;if(gameId&&!selectedGame)return <Navigate to="/#games" replace/>;return <><Header room={room}/><main className="page-shell"><Link to="/" className="back-link"><span className="link-icon" aria-hidden="true">←</span> На главную</Link><div className="join-panel"><div className="eyebrow"><span className="dot"/>{selectedGame?`КОМНАТА ДЛЯ ИГРЫ · ${selectedGame[2]}`:'ОБЩЕЕ ЛОББИ'}</div><h1>КАК ТЕБЯ<br/>ЗОВУТ?</h1><p>Введи ник, чтобы друзья узнали ведущего.</p><form onSubmit={e=>{e.preventDefault();create(visibleName,selectedGame?.[0]||null)}}><label htmlFor="hostName">Твой ник</label><input id="hostName" autoComplete="nickname" maxLength={20} value={visibleName} onChange={e=>setName(e.target.value)} placeholder="Имя ведущего" required/><button className="button" disabled={busy}>{busy?'Создаём…':selectedGame?'Создать комнату игры ↗':'Создать общее лобби ↗'}</button></form>{error&&<p className="room-error" role="alert">{error}</p>}</div></main></>}
function Join({room,join,busy,error}){const {profile}=useAccount();const [params]=useSearchParams();const [code,setCode]=useState((params.get('code')||'').toUpperCase().slice(0,4));const [name,setName]=useState(null);const visibleName=name??profile?.nickname??'';if(room)return <Navigate to={`/lobby/${room.code}`} replace/>;return <><Header room={room}/><main className="page-shell"><Link to="/" className="back-link"><span className="link-icon" aria-hidden="true">←</span> На главную</Link><div className="join-panel"><div className="eyebrow"><span className="dot"/>КОМПАНИЯ ЖДЁТ</div><h1>ВОЙТИ<br/>В ЛОББИ.</h1><p>Введи четырёхбуквенный код от ведущего и своё имя.</p><form onSubmit={e=>{e.preventDefault();join(code,visibleName)}}><label htmlFor="code">Код лобби</label><input id="code" autoComplete="off" autoCapitalize="characters" maxLength={4} value={code} onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g,''))} placeholder="ABCD" required pattern="[A-Z]{4}"/><label htmlFor="name">Твоё имя</label><input id="name" autoComplete="nickname" maxLength={20} value={visibleName} onChange={e=>setName(e.target.value)} placeholder="Как тебя зовут?" required/><button className="button" disabled={busy}>{busy?'Подключаем…':'Войти в лобби ↗'}</button></form>{error&&<p className="room-error" role="alert">{error}</p>}</div></main></>}
function Lobby({room,data,loading,error,leave,start,busy,toggleReady,sendReaction,managePlayer}){const [copied,setCopied]=useState(false);const [confirmClose,setConfirmClose]=useState(false);const [difficulty,setDifficulty]=useState('hard');const [selected,setSelected]=useState(null);const [pack,setPack]=useState(null);const [rounds,setRounds]=useState(10);const selectedGame=cards.find(([id])=>id===data?.selected_game);const visibleCards=cards.filter(([id])=>data?.selected_game?id===data.selected_game:GAME_AVAILABILITY[id]?.party);const invite=`${location.origin}/join?code=${room.code}`;async function copy(){try{await navigator.clipboard.writeText(invite);setCopied(true)}catch{setCopied(false)}}return <><Header room={room}/><main className="page-shell"><div className="lobby-heading"><div><div className="eyebrow"><span className="dot"/>{selectedGame?`КОМНАТА · ${selectedGame[2]}`:'ОБЩЕЕ ЛОББИ'}</div><h1>КОМНАТА<br/><em>{room.code}</em></h1><p>{testRoomId?'Выбирай участника и запускай действия ботов через панель теста.':'Поделись кодом или ссылкой с друзьями.'}</p>{!testRoomId&&<div className="lobby-share"><div className="lobby-code" aria-label={`Код комнаты ${room.code}`}><span>Код</span><strong>{room.code}</strong></div><button className="button" onClick={copy}>{copied?'Ссылка скопирована ✓':'Скопировать приглашение ↗'}</button></div>}<div className="lobby-status"><div className="lobby-status-head"><strong>{data?.connected_count?`Готовы ${data.ready_count||0} из ${data.connected_count}`:'Ждём друзей'}</strong><small>{room.host?'Друзья отмечают готовность сами — потом выбирай игру.':data?.me_ready?'Ты готов. Ждём ведущего.':'Отметься, когда будешь готов играть.'}</small></div><div className="lobby-progress" role="progressbar" aria-label="Готовность игроков" aria-valuemin={0} aria-valuemax={data?.connected_count||0} aria-valuenow={data?.ready_count||0}><span style={{width:`${data?.connected_count?Math.round((data.ready_count||0)/data.connected_count*100):0}%`}}/></div>{!room.host&&!data?.active_game&&<ReadyDock ready={data?.me_ready} onToggle={toggleReady}/>}</div><div className="quick-reactions"><span>Поддержи игроков</span>{['😂','🔥','👀','👏','❤️','😮'].map(emoji=><button key={emoji} onClick={()=>sendReaction(emoji)} aria-label={`Реакция ${emoji}`}>{emoji}</button>)}<div className="reaction-feed">{data?.reactions?.slice(-5).map(item=><span key={item.id}>{item.emoji} <small>{item.name}</small></span>)}</div></div><div className="lobby-leave">{confirmClose?<><span>Закрыть лобби? Все игроки выйдут.</span><button className="outline-button close-lobby" onClick={leave}>Да, закрыть</button><button className="outline-button" onClick={()=>setConfirmClose(false)}>Отмена</button></>:<button className="outline-button close-lobby" onClick={()=>room.host&&data?.players.length?setConfirmClose(true):leave()}>{room.host?'Закрыть лобби':'Выйти из лобби'}</button>}</div></div><aside className="lobby-people"><div className="eyebrow">В КОМНАТЕ · {(data?.players.length||0)+1}</div><ul className="lobby-player-list"><li className="player-row"><Avatar id={data?.host_avatar} fallback="👑"/><strong>{data?.host_name || room.name || 'Ведущий'}</strong><span className="status-pill is-host">Ведущий</span></li>{data?.players.map(player=><li className="player-row" key={player.id}><Avatar id={player.avatar} fallback={player.name.slice(0,1).toUpperCase()}/><strong>{player.name}</strong><span className={`status-pill ${!player.connected?'is-away':player.ready?'is-ready':''}`}>{!player.connected?'Отошёл':player.ready?'Готов':'Ждём'}</span>{room.host&&<details className="player-menu"><summary aria-label={`Действия: ${player.name}`}>⋯</summary><div><button onClick={()=>managePlayer(player,'transfer')}>Сделать ведущим</button><button className="is-danger" onClick={()=>managePlayer(player,'kick')}>Исключить</button></div></details>}</li>)}</ul>{!data?.players.length&&<p className="lobby-empty">Пока никого. Отправь друзьям код <b>{room.code}</b> — они зайдут с телефона.</p>}{!testRoomId&&<CameraPlayers/>}</aside></div>{data?.scores?.length>0&&<section className="event-scoreboard"><div><span className="eyebrow">СЧЁТ ВЕЧЕРА</span><h3>Лидеры компании</h3></div>{data.scores.slice(0,5).map((player,index)=><div className="score-row" key={player.name+index}><span>{index+1}.</span><PlayerName name={player.name}/><b>{player.score}</b></div>)}</section>}{error&&<p className="room-error" role="alert">{error}</p>}{loading?<p>Подключаемся к лобби…</p>:<><div className="lobby-section"><div><div className="eyebrow"><span className="dot"/>{room.host?'ТВОЙ ВЫБОР':data?.active_game?'ИГРА УЖЕ ИДЁТ':'ЖДЁМ ВЕДУЩЕГО'}</div><h2>{room.host?(selectedGame?'ВСЁ ГОТОВО К ИГРЕ?':'ВЫБЕРИ ИГРУ.'):data?.active_game?'ПРИСОЕДИНЯЙСЯ.':'СКОРО НАЧНЁМ.'}</h2><p>{room.host?(selectedGame?'Пригласи друзей и запусти выбранную игру.':'Выбери игру — все игроки перейдут в неё автоматически.'):data?.active_game?'Вернись в игру по кнопке ниже.':'Ведущий выберет игру, и она откроется у всех.'}</p></div></div><>{selectedGame?<section className="standalone-setup"><GameArtwork id={selectedGame[0]} icon={selectedGame[1]} standalone/><div><div className="eyebrow">ПОДГОТОВКА К ПАРТИИ</div><h2>{selectedGame[2]}</h2><p>{ruleInfo[selectedGame[0]].how}</p><p className="game-hint">{ruleInfo[selectedGame[0]].time} · от {ruleInfo[selectedGame[0]].min} игроков</p>{room.host?<button className="button" disabled={busy} onClick={()=>setSelected({id:selectedGame[0],title:selectedGame[2]})}>Настроить и начать ↗</button>:<p>Ждём начала партии от ведущего.</p>}</div></section>:<div className="grid lobby-games">{visibleCards.map(([id,icon,title,desc])=>{const info=ruleInfo[id]||ruleInfo.quiz;return <button key={id} className={`game ${(id==='sigame'||LOBBY_COVERS.includes(id))?'game--cover':''}`} disabled={!room.host||busy} onClick={()=>{setRounds(10);setSelected({id,title})}}><GameArtwork id={id} icon={icon}/><h3>{title}</h3><p>{desc}</p><div className="game-meta"><span>👥 от {info.min}</span><span>⏱ {info.time}</span><span>🎒 {info.needs}</span></div><span className="go">{room.host?'↗':'⌛'}</span></button>})}</div>}</></>}{data?.active_game&&<div className="actions"><Link className="button" to={`/lobby/${room.code}/game/${data.active_game}`}>Вернуться в игру ↗</Link></div>}{selected&&<div className="room-overlay open" onClick={e=>{if(e.target===e.currentTarget)setSelected(null)}}><div className="room-box" role="dialog" aria-modal="true" aria-labelledby="settingsTitle"><div className="room-top"><span className="eyebrow">НАСТРОЙКИ ИГРЫ</span><button className="close" aria-label="Закрыть" onClick={()=>setSelected(null)}>×</button></div><h2 id="settingsTitle">{selected.title}</h2><p>{ruleInfo[selected.id]?.how}</p><div className="rule-needs">👥 От {ruleInfo[selected.id]?.min} · ⏱ {ruleInfo[selected.id]?.time} · 🎒 {ruleInfo[selected.id]?.needs}</div>{selected.id==='sigame'&&<PackPicker pack={pack} setPack={setPack}/>}{selected.id==='carquiz'&&<label className="logo-difficulty">Сложность эмблем<select value={difficulty} onChange={e=>setDifficulty(e.target.value)}><option value="normal">Обычная · силуэт и мягкие маски</option><option value="hard">Сложная · фрагменты и похожие марки</option></select></label>}{selected.id==='bunker'&&<p className="room-hint">5 раундов · мест в бункере — половина от числа игроков.</p>}{!['detective','bunker','sigame'].includes(selected.id)&&<><p>Сколько раундов сыграем?</p><div className="round-settings" role="group" aria-label="Количество раундов">{[5,10,15,25,50,100].map(n=><button type="button" key={n} className={rounds===n?'selected':''} aria-pressed={rounds===n} onClick={()=>setRounds(n)}>{n}</button>)}</div><p className="room-hint">Если в наборе меньше заданий, игра закончится раньше.</p></>}<div className="actions"><button className="primary" disabled={busy||!room.host||(selected.id==='sigame'&&pack?.pending)||(data?.connected_count>0&&data.ready_count<data.connected_count)} onClick={()=>{start(selected.id,rounds,difficulty,selected.id==='sigame'?pack?.payload:null);setSelected(null)}}>{data?.connected_count>0&&data.ready_count<data.connected_count?'Ждём готовность друзей':'Начать игру ↗'}</button></div></div></div>}</main></>}
function Guard({room,children}){const {code}=useParams();if(!room||room.code!==code.toUpperCase())return <Navigate to={`/join?code=${encodeURIComponent(code)}`} replace/>;return children}
function GameContent({room,data,onRules,codenamesAction,tabletopAction,colonistAction,monopolyAction,toggleReady,leave,managePlayer,back,detectiveAction,quizAction,writingAction,partyAction,error,send,busy}){const {gameId}=useParams();if(!cards.some(c=>c[0]===gameId))return <Navigate to={`/lobby/${room.code}`} replace/>;if(['boss','domination'].includes(gameId))return <Tabletop game={data?.tabletop} room={room} onAction={tabletopAction} onLeave={leave} onManage={managePlayer} players={data?.players||[]} busy={busy} error={error}/>;if(gameId==='monopoly')return <MonopolyGame room={room} data={data} onAction={monopolyAction} toggleReady={toggleReady} managePlayer={managePlayer} leave={leave} busy={busy} error={error}/>;if(gameId==='colonist')return <Colonist game={data?.colonist} data={data} room={room} onAction={colonistAction} onReady={toggleReady} onLeave={leave} onManage={managePlayer} busy={busy} error={error}/>;if(gameId==='codenames')return <Codenames game={data?.codenames} room={room} onAction={codenamesAction} onLeave={leave} onManage={managePlayer} players={data?.players||[]} hostName={data?.host_name} busy={busy} error={error}/>;if(gameId==='sigame')return <SiGame leave={data?.si?leave:null} managePlayer={managePlayer} api={api} key={data?.party?.instance} game={data?.party} room={room} act={partyAction} back={back} rules={onRules} busy={busy} error={error}/>;if(gameId==='bunker')return <BunkerGame game={data?.party} room={room} onAction={body=>partyAction('action',body)} onNext={()=>partyAction('next',{})} onBack={back} onRules={onRules} busy={busy} error={error}/>;if(['spy','reaction'].includes(gameId))return <NewGames game={data?.party} room={room} onAction={body=>partyAction('action',body)} onNext={()=>partyAction('next',{})} onBack={back} onRules={onRules} busy={busy} error={error}/>;if(PARTY_GAMES.has(gameId))return <PartyRound game={data?.party} room={room} onAction={body=>partyAction('action',body)} onNext={()=>partyAction('next',{})} onBack={back} onRules={onRules} busy={busy} error={error}/>;if(gameId==='finish')return <WritingGame game={data?.writing} room={room} onAction={(action,body)=>writingAction(action,body)} onNext={()=>writingAction('next',{})} onBack={back} onRules={onRules} busy={busy} error={error}/>;if(QUIZ_GAMES.has(gameId))return <QuizGame quiz={data?.quiz} room={room} onAnswer={(choice,round,instance)=>quizAction('answer',{choice,round,instance})} onNext={()=>quizAction('next',{})} onBack={back} onRules={onRules} busy={busy} error={error}/>;if(gameId==='detective'){if(!data?.detective)return <div className="game-wait">Загружаем расследование…</div>;return <Detective key={data.detective.instance} caseData={data.detective} isHost={room.host} roomCode={room.code} testSeat={room.seat} onRestart={()=>detectiveAction('start',{})} onInspect={item_id=>detectiveAction('inspect',{item_id})} onAccuse={answers=>detectiveAction('accuse',{answers})} onTheory={(suspect,reason)=>detectiveAction('theory',{suspect,reason})} onBoard={body=>detectiveAction('board',body)} onClose={back} error={error}/>};return <Navigate to={`/lobby/${room.code}`} replace/>}
function GameRoute(props){
 const {gameId}=useParams();const [open,setOpen]=useState(false);const info=ruleInfo[gameId]||ruleInfo.quiz;
 if(!props.data)return <RoomLoading error={props.error}/>;
 if(props.nativeRoomGame&&props.nativeRoomGame!==gameId)return <Navigate to={`/lobby/${props.room.code}/game/${props.nativeRoomGame}`} replace/>;
 if(['codenames','boss','domination','detective','colonist','monopoly'].includes(gameId))return <GameContent {...props}/>;
 return <><GameContent {...props} onRules={()=>setOpen(true)}/>{open&&<CaseDialog title="Как играть" onClose={()=>setOpen(false)}><p>{info.how}</p><div className="rule-needs">От {info.min} игроков · {info.time} · {info.needs}</div><button className="button" onClick={()=>setOpen(false)}>К игре</button></CaseDialog>}</>
}
function RoomLoading({error}){
 return <main className="page-shell"><p role={error?'alert':'status'}>{error||'Подключаемся к комнате…'}</p></main>
}
function QuickReactions({sendReaction,reactions}) {
 const [expanded,setExpanded]=useState(false)
 const toggle=useRef(null)
 return <aside className="reaction-dock" aria-label="Быстрые реакции" onKeyDown={event=>{if(event.key==='Escape'&&expanded){setExpanded(false);toggle.current?.focus()}}}>
  <button type="button" ref={toggle} className="reaction-toggle" aria-expanded={expanded} aria-controls="reaction-options" onClick={()=>setExpanded(value=>!value)}>Реакции</button>
  <div id="reaction-options" className={`reaction-options${expanded?' is-expanded':''}`}>
   {['😂','🔥','👀','👏','❤️','😮'].map(emoji=><button key={emoji} type="button" aria-label={`Отправить реакцию ${emoji}`} onClick={()=>{sendReaction(emoji);setExpanded(false);if(expanded)toggle.current?.focus()}}>{emoji}</button>)}
  </div>
  {reactions?.slice(-3).map(item=><span key={item.id} className="reaction-pop">{item.emoji}</span>)}
 </aside>
}

function App({testSession}={}){const [room,setRoom]=useState(()=>testSession??readSession());const [data,setData]=useState(null);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [cameraEnabled,setCameraEnabled]=useState(false);const [online,setOnline]=useState(true);const navigate=useNavigate();const location=useLocation();const revision=useRef(0);const lastActive=useRef(undefined);const [sandboxMessage,setSandboxMessage]=useState('');const roomGame=useRef(null);roomGame.current=data?.selected_game||room?.game_id||(location.pathname.startsWith('/monopoly')||location.pathname.endsWith('/game/monopoly')?'monopoly':null);
 useEffect(()=>{setCameraEnabled(false)},[room?.code,room?.token]);useEffect(()=>{if(!room||testRoomId)return;api('camera',{code:room.code,token:room.token,on:cameraEnabled}).catch(()=>{})},[cameraEnabled,room?.code,room?.token]);
 useEffect(()=>{if(!testRoomId)saveSession(room)},[room]);
 useEffect(()=>{if(testRoomId)return;function sync(event){if(event.key!==SESSION_KEY)return;revision.current++;lastActive.current=undefined;const next=readSession();setData(null);setRoom(next);navigate(next?`/lobby/${next.code}`:'/',{replace:true})}window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync)},[navigate]);
 useEffect(()=>{if(!room){setData(null);setLoading(false);return}let stopped=false;let timer;let interval=1500;async function poll(){const captured=revision.current;try{const result=await api('state',{code:room.code,token:room.token});interval=result.active_game==='sigame'?450:result.active_game==='reaction'?(testRoomId?500:150):['colonist','monopoly'].includes(result.active_game)||result.codenames?.vote_lock?650:1500;if(!stopped&&captured===revision.current){setData(result);setRoom(previous=>previous&&previous.host!==result.is_host?{...previous,host:result.is_host}:previous);setOnline(true);setError(previous=>previous.startsWith('Нет соединения')?'':previous);setLoading(false)}}catch(e){if(stopped||captured!==revision.current)return;if(testRoomId&&[401,403,404].includes(e.status)){setData(null);setError(e.message);setLoading(false);stopped=true;return}if(/не найдена|завершено/.test(e.message)){const monopolyRoom=roomGame.current==='monopoly',siRoom=roomGame.current==='sigame'||room.game_id==='sigame';if(siRoom)localStorage.removeItem('si-seat-'+room.code);revision.current++;lastActive.current=undefined;saveSession(null);setRoom(null);setData(null);setLoading(false);setError(monopolyRoom?'Ты больше не участник этой комнаты.':'Лобби закрыто или срок подключения истёк. Войди снова.');navigate(siRoom?'/sigame':monopolyRoom?'/monopoly':'/join',{replace:true})}else{setOnline(false);setError('Связь пропала. Повторно подключаемся…');setLoading(false)}}finally{if(!stopped)timer=setTimeout(poll,interval)}}setLoading(true);poll();return()=>{stopped=true;clearTimeout(timer)}},[room,navigate]);
 useMediaSync(room,data?.media,data?.party,api)
 const nativeRoomGame=NATIVE_ROOM_GAMES.has(data?.selected_game)?data.selected_game:null
 useEffect(()=>{
   if(!data?.si||!room?.token||testRoomId)return
   const disconnect=()=>navigator.sendBeacon?.('/api/si/disconnect',new Blob([JSON.stringify({code:room.code,token:room.token})],{type:'application/json'}))
   window.addEventListener('pagehide',disconnect)
   return ()=>window.removeEventListener('pagehide',disconnect)
 },[!!data?.si,room?.code,room?.token])
 const roomRoute=matchPath('/lobby/:code/*',location.pathname)
 const inRoom=Boolean(room&&roomRoute?.params.code.toUpperCase()===room.code)
 useEffect(()=>{if(!inRoom||!data||nativeRoomGame)return;const active=data.active_game;const path=`/lobby/${room.code}`;const previous=lastActive.current;lastActive.current=active;if(previous!==active){if(active)navigate(`${path}/game/${active}`,{replace:true});else if(location.pathname.includes('/game/'))navigate(path,{replace:true})}},[data?.active_game,inRoom,nativeRoomGame,room,navigate,location.pathname]);
 async function act(fn){if(busy)return;setBusy(true);setError('');try{await fn();return true}catch(e){setError(e.message);return false}finally{setBusy(false)}}
 async function create(name,game_id=null,monopoly,si,pack){await act(async()=>{const next={...await api('create',{name:name.trim(),game_id,monopoly,si,pack,client_id:browserId()}),game_id};lastActive.current=undefined;setData(null);if(game_id==='sigame')localStorage.setItem('si-seat-'+next.code,next.token);saveSession(next);setRoom(next);navigate(game_id==='monopoly'?'/monopoly':`/lobby/${next.code}`)})}
 async function join(code,name,game_id,password,resume){if(room&&room.code!==code){setError('Сначала выйди из текущего лобби.');return}if(room&&room.code===code){navigate(game_id==='monopoly'?'/monopoly':`/lobby/${code}`);return}await act(async()=>{const next={...await api('join',{code:code.trim().toUpperCase(),name:name.trim(),game_id,password,resume,client_id:browserId()}),game_id};lastActive.current=undefined;setData(null);if(game_id==='sigame')localStorage.setItem('si-seat-'+next.code,next.token);saveSession(next);setRoom(next);navigate(game_id==='monopoly'?'/monopoly':`/lobby/${next.code}`)})}
 async function toggleReady(){try{await api('ready',{code:room.code,token:room.token});revision.current++;setData(await api('state',{code:room.code,token:room.token}))}catch(e){setError(e.message)}}
 async function sendReaction(emoji){try{await api('reaction',{code:room.code,token:room.token,emoji});revision.current++;setData(await api('state',{code:room.code,token:room.token}))}catch(e){setError(e.message)}}
 async function managePlayer(player,action){if(!window.confirm(action==='kick'?`Исключить ${player.name} из лобби?`:data?.party?.game_id==='sigame'?`Передать права хоста игроку ${player.name}? Ведущий игры не изменится.`:`Передать роль ведущего игроку ${player.name}?`))return;await act(async()=>{await api('manage-player',{code:room.code,token:room.token,player_id:player.id,action});revision.current++;setData(await api('state',{code:room.code,token:room.token}))})}
 async function leave(){if(!window.confirm(data?.si?'Выйти из комнаты? Место сохранится на 5 минут.':nativeRoomGame==='monopoly'?'Выйти из партии?':room.host?'Закрыть лобби для всех игроков?':'Выйти из лобби?'))return;await act(async()=>{await api('leave',{code:room.code,token:room.token});if(testRoomId){window.location.assign('/admin');return}revision.current++;lastActive.current=undefined;saveSession(null);setRoom(null);setData(null);navigate(data?.si?'/sigame':nativeRoomGame==='monopoly'?'/monopoly':'/')})}
 async function send(state){return await act(async()=>{await api('update',{code:room.code,token:room.token,state});revision.current++;const result=await api('state',{code:room.code,token:room.token});setData(result)})}
 async function start(id,rounds=10,difficulty='hard',pack=null,presenter){if(PARTY_GAMES.has(id)){const ok=await act(async()=>{await api('party/start',{code:room.code,token:room.token,game_id:id,rounds,pack,presenter});revision.current++;setData(await api('state',{code:room.code,token:room.token}))});if(ok)navigate(`/lobby/${room.code}/game/${id}`);return}if(id==='finish'){const ok=await act(async()=>{await api('writing/start',{code:room.code,token:room.token,rounds});revision.current++;setData(await api('state',{code:room.code,token:room.token}))});if(ok)navigate(`/lobby/${room.code}/game/${id}`);return}if(QUIZ_GAMES.has(id)){const ok=await act(async()=>{await api('quiz/start',{code:room.code,token:room.token,game_id:id,rounds,difficulty});revision.current++;setData(await api('state',{code:room.code,token:room.token}))});if(ok)navigate(`/lobby/${room.code}/game/${id}`);return}if(id==='detective'){const ok=await act(async()=>{await api('detective/start',{code:room.code,token:room.token});revision.current++;setData(await api('state',{code:room.code,token:room.token}))});if(ok)navigate(`/lobby/${room.code}/game/${id}`);return}setError('Режим не найден')}
 async function back(){if(room.host && !(await send(null)))return;navigate(`/lobby/${room.code}`)}
 async function partyAction(action,body){return act(async()=>{await api(`party/${action}`,{code:room.code,token:room.token,...body});revision.current++;setData(await api('state',{code:room.code,token:room.token}))})}
 async function writingAction(action,body){return act(async()=>{await api(action==='next'?'writing-next':`writing/${action}`,{code:room.code,token:room.token,...body});revision.current++;setData(await api('state',{code:room.code,token:room.token}))})}
 async function quizAction(action,body){return act(async()=>{await api(`quiz/${action}`,{code:room.code,token:room.token,...body});revision.current++;setData(await api('state',{code:room.code,token:room.token}))})}
 async function tabletopAction(body){return act(async()=>{await api('tabletop/action',{code:room.code,token:room.token,...body});revision.current++;setData(await api('state',{code:room.code,token:room.token}))})}
 async function colonistAction(body){
  return act(async()=>{
   await api('colonist/action',{code:room.code,token:room.token,...body});
   revision.current++;
   setData(await api('state',{code:room.code,token:room.token}));
  });
 }
 async function monopolyAction(body){
  return act(async()=>{
   const result=await api('monopoly/action',{code:room.code,token:room.token,...body});
   revision.current++;
   setData(previous=>previous?{...previous,monopoly:result.monopoly}:previous);
  });
 }
 async function codenamesAction(body){return act(async()=>{await api('codenames/action',{code:room.code,token:room.token,...body});revision.current++;setData(await api('state',{code:room.code,token:room.token}))})}
 async function detectiveAction(action,body){try{setError('');await api(`detective/${action}`,{code:room.code,token:room.token,...body});revision.current++;setData(await api('state',{code:room.code,token:room.token}));return true}catch(e){setError(e.message);return false}}
 async function switchTestSeat(seat){
  setSandboxMessage('');
  await act(async()=>{
   const next=await selectTestSeat(seat);
   const result=await api('state',{code:next.code,token:next.token});
   revision.current++;
   setRoom(next);
   setData(result);
  });
 }
 async function stepTestBots(){
  setSandboxMessage('');
  await act(async()=>{
   const status=await sandboxRequest(`/${testRoomId}/step`,{method:'POST',body:{seat:room.seat}});
   revision.current++;
   setData(await api('state',{code:room.code,token:room.token}));
   setSandboxMessage(status.actions?`Действий ботов: ${status.actions}`:'Боты сейчас ждут. Проверь, чей ход или у кого ещё есть действие.');
  });
 }
 async function closeTestRoom(){
  if(!window.confirm('Закрыть эту тестовую комнату?'))return;
  await act(async()=>{
   await sandboxRequest(`/${testRoomId}`,{method:'DELETE'});
   window.location.assign('/admin');
  });
 }
 const monopolyOnTable=nativeRoomGame==='monopoly' && data?.monopoly?.phase!=='lobby'
 const returnTo=room ? `/lobby/${room.code}${data?.active_game?`/game/${data.active_game}`:''}` : null
 return <RoomPeopleProvider data={data}><CameraContext.Provider value={{video:testRoomId?null:data?.video,enabled:cameraEnabled,setEnabled:setCameraEnabled,myCamera:data?.my_camera,hostCamera:data?.host_camera,hostCameraOn:data?.host_camera_on,hostName:data?.host_name,players:data?.players||[]}}><RoomMedia room={room}>{testRoomId&&room&&<SandboxControls room={{...room,participants:data?.sandbox_participants??room.participants}} busy={busy} message={error||sandboxMessage} onSwitch={switchTestSeat} onStep={stepTestBots} onClose={closeTestRoom}/>}<div className={online?'network-status is-online':'network-status'}>{online?'● На связи':'◌ Переподключаемся…'}</div><Routes key={testRoomId?room?.seat:undefined}><Route path="/" element={testRoomId?<Navigate to={`/lobby/${room.code}`} replace/>:import.meta.env.MODE==='desktop'?<DesktopMenu/>:<Home room={room} data={data} nativeRoomGame={nativeRoomGame} error={error}/>}/>{import.meta.env.MODE==='desktop'&&<Route path="/desktop-profile" element={<DesktopProfile/>}/>}<Route path="/local" element={<LocalGame/>}/><Route path="/sigame"  element={room?<Navigate to={`/lobby/${room.code}`} replace/>:<SiHall create={create} join={join} error={error} busy={busy}/>}/><Route path="/monopoly"  element={<MonopolyHub room={room} data={data} city={data?.monopoly} create={create} join={join} onAction={monopolyAction} toggleReady={toggleReady} managePlayer={managePlayer} leave={leave} busy={busy} error={error}/>}/><Route path="/monopoly/profile" element={<MonopolyProfile room={room} city={data?.monopoly}/>}/><Route path="/create" element={room?<Navigate to={`/lobby/${room.code}`} replace/>:<Create room={room} create={create} busy={busy} error={error}/>}/><Route path="/account/login" element={<><Header room={room} nativeRoomGame={nativeRoomGame}/><AccountPage mode="login" returnTo={returnTo}/></>}/><Route path="/account/register" element={<><Header room={room} nativeRoomGame={nativeRoomGame}/><AccountPage mode="register" returnTo={returnTo}/></>}/><Route path="/admin" element={<><Header room={room} nativeRoomGame={nativeRoomGame}/><AdminPage gameNames={GAME_NAMES}/></>}/><Route path="/profile" element={<><Header room={room} nativeRoomGame={nativeRoomGame}/><AccountPage mode="profile" returnTo={returnTo}/></>}/><Route path="/join" element={<Join room={room} join={join} busy={busy} error={error}/>}/><Route path="/lobby/:code" element={<Guard room={room}>{!data?<RoomLoading error={error}/>:nativeRoomGame?<Navigate to={nativeRoomGame==='monopoly' && data?.monopoly?.phase==='lobby'?'/monopoly':`/lobby/${room.code}/game/${nativeRoomGame}`} replace/>:data.si&&data.party?<Navigate to={`/lobby/${room.code}/game/sigame`} replace/>:data.si?<SiWaiting {...{api,room,data,start,toggleReady,leave,managePlayer,busy,error}}/>:<Lobby room={room} data={data} loading={loading} error={error} leave={leave} start={start} busy={busy} toggleReady={toggleReady} sendReaction={sendReaction} managePlayer={managePlayer}/>}</Guard>}/><Route path="/lobby/:code/game/:gameId" element={<Guard room={room}><GameRoute room={room} data={data} nativeRoomGame={nativeRoomGame} tabletopAction={tabletopAction} codenamesAction={codenamesAction} colonistAction={colonistAction} monopolyAction={monopolyAction} toggleReady={toggleReady} leave={leave} managePlayer={managePlayer} back={back} detectiveAction={detectiveAction} quizAction={quizAction} writingAction={writingAction} partyAction={partyAction} error={error} send={send} busy={busy}/></Guard>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes><div className={['colonist','monopoly'].includes(nativeRoomGame)&&inRoom&&!monopolyOnTable?'isle-extras':undefined} hidden={!inRoom || monopolyOnTable}><div>{data?.selected_game!=='boss'&&!monopolyOnTable&&data&&!data.si&&roomRoute?.params['*']!=='game/sigame'&&<CameraStrip/>}</div>{inRoom&&roomRoute.params['*']?.startsWith('game/')&&!['boss','monopoly'].includes(data?.selected_game)&&<QuickReactions sendReaction={sendReaction} reactions={data?.reactions}/>}</div></RoomMedia></CameraContext.Provider></RoomPeopleProvider>
}
function CameraWindow(){
 const [data,setData]=useState(null);const [error,setError]=useState('');const [closed,setClosed]=useState(false)
 const session=useRef(readSession()).current
 const code=new URLSearchParams(window.location.search).get('cameras')
 useEffect(()=>{window.opener=null;document.title='Камеры игроков · Kaban Games';if(!session||session.code!==code){setError('Открой окно камер из своего лобби.');setClosed(true);return}let stopped=false;let timer;async function poll(){try{const next=await api('state',{code:session.code,token:session.token});if(!stopped){setData(next);setError('')}}catch(e){if(!stopped){setError(e.message);if(/не найдена|завершено/.test(e.message)){setData(null);setClosed(true);stopped=true;return}}}finally{if(!stopped)timer=setTimeout(poll,2000)}}poll();return()=>{stopped=true;clearTimeout(timer)}},[session,code])
 const people=data?[{camera_id:data.host_camera,name:data.host_name},...data.players]:[]
 return <RoomPeopleProvider data={data}><CameraContext.Provider value={{video:data?.video,myCamera:data?.my_camera||"wall"}}><RoomMedia viewer room={session}><main className="cameras-window"><div className="cameras-window-heading"><div><span className="eyebrow">KABAN GAMES · {code}</span><h1>Камеры компании</h1></div><button className="outline-button" onClick={()=>window.close()}>Закрыть окно ×</button></div><p className="game-hint">Продолжай играть в основном окне. Здесь — только просмотр, без микрофона.</p>{error&&<p role="alert">{error}</p>}{!data&&!closed&&!error&&<p>Подключаем камеры…</p>}<div className="cameras-window-grid">{people.map(person=><article key={person.camera_id}><CameraTile stream={person.camera_id} name={person.name}/><PlayerName name={person.name}/></article>)}</div></main></RoomMedia></CameraContext.Provider></RoomPeopleProvider>
}
// Enter sends any form from a text area across the site; Shift+Enter adds a new line.
// A text area meant for long notes opts out with data-enter="newline".
document.addEventListener('keydown',event=>{
 const field=event.target
 if(event.key!=='Enter'||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||event.isComposing||event.keyCode===229)return
 if(!(field instanceof HTMLTextAreaElement)||field.dataset.enter==='newline'||!field.form)return
 event.preventDefault()
 if(field.value.trim())field.form.requestSubmit()
})
createRoot(document.getElementById('root')).render(location.pathname==='/display'?<Display/>:<BrowserRouter basename={testRoomBase}>{testRoomId
 ? <AccountProvider><SandboxEntry>{session=><App testSession={session}/>}</SandboxEntry></AccountProvider>
 : new URLSearchParams(window.location.search).has('cameras')?<CameraWindow/>:<AccountProvider><App/></AccountProvider>}</BrowserRouter>)
