import React,{useEffect,useState} from 'react'
import {PlayerName} from './RoomPeople.jsx'
import {useChatScroll} from './chatScroll.js'
import './boss.css'

const TEAM={red:'Красные',blue:'Синие'}
const TEAM_OF={red:'красных',blue:'синих'}
const OTHER={red:'blue',blue:'red'}
const CARD={red:'красная',blue:'синяя'}
const SHADE={red:'красный',blue:'синий'}
const ROLE_HINT={
 boss:'Ты — Босс синих. Синие побеждают, если после третьего обмена ты окажешься в другой комнате, чем Подрывник.',
 saboteur:'Ты — Подрывник красных. Красные побеждают, если после третьего обмена ты окажешься в одной комнате с Боссом.',
 commissar:'Один раз за партию проверь карту игрока своей комнаты: увидишь её цвет и роль. Результат видишь только ты.',
 quiet:'Ты не показываешь карту и не называешь роль. Назвать свою команду можно.',
 spy:'Цвет твоей карты обманчив: на самом деле ты играешь за противоположную команду.',
 civilian:'Помогай своей команде: вычисляй своих, выбирай лидера и решай, кого отправить за дверь.',
}
export const DECK=[['blue','boss'],['red','saboteur'],['blue','commissar'],['red','commissar'],['blue','quiet'],['red','quiet'],['blue','spy'],['red','spy'],['blue','civilian'],['red','civilian']]
export const cardSrc=(color,role)=>`/images/boss-cards/${color}-${role}.webp`
const teamOf=p=>p.role==='spy'?OTHER[p.color]:p.color

export function BossCard({color,role,label,size='md',faceDown=false}){
 if(!faceDown&&role)return <img className={`boss-card boss-card-${size}`} src={cardSrc(color,role)} alt={label||role} draggable="false"/>
 return <span className={`boss-card boss-card-${size} boss-back ${color||''}`} role="img" aria-label={label||(color?`${TEAM[color]} карта`:'Карта скрыта')}><i>◆</i></span>
}

export function DeckStrip({roles}){
 return <div className="boss-deck">{DECK.map(([color,role])=><BossCard key={color+role} color={color} role={role} label={roles[role]} size="sm"/>)}</div>
}

function Seat({p,g,me,index,count,selected,onSelect,finished}){
 const angle=Math.PI/2+index*2*Math.PI/count
 const style={left:`${50+41*Math.cos(angle)}%`,top:`${50+41*Math.sin(angle)}%`}
 const hat=g.hats[p.room]===p.id,votes=g.vote_counts?.[p.id]||0,mine=me?.id===p.id
 const key=finished&&(p.role==='boss'||p.role==='saboteur')
 const content=<>
  {hat&&<span className="boss-hat" title="Лидер комнаты" aria-label="Лидер">🎩</span>}
  <BossCard color={p.color} role={finished?p.role:null} faceDown={!finished} label={finished?g.roles[p.role]:undefined} size="xs"/>
  <PlayerName name={p.name}/>
  <span className="boss-seat-tags">{mine&&<em>ты</em>}{finished&&<em className={teamOf(p)}>{g.roles[p.role]}</em>}{!finished&&g.my_vote===p.id&&<em className="vote">мой голос</em>}{votes>0&&<em className="count" title="Голосов за лидерство">🗳 {votes}</em>}</span>
 </>
 const className=`boss-seat ${hat?'is-hat':''} ${mine?'is-me':''} ${selected?'is-selected':''} ${key?'is-key':''}`
 if(!onSelect)return <div className={className} style={style}>{content}</div>
 return <button type="button" className={className} style={style} aria-pressed={selected} onClick={()=>onSelect(selected?null:p.id)}>{content}</button>
}

function Table({g,me,players,room,selected,onSelect,finished,children}){
 const ordered=me&&!finished?[...players.slice(players.findIndex(p=>p.id===me.id)),...players.slice(0,players.findIndex(p=>p.id===me.id))]:players
 return <div className={`boss-ring n${Math.min(ordered.length,9)}`}>
  <div className="boss-felt"><span className="boss-felt-room">КОМНАТА {room}</span>{children}</div>
  {ordered.map((p,i)=><Seat key={p.id} p={p} g={g} me={me} index={i} count={ordered.length} selected={selected===p.id} onSelect={onSelect} finished={finished}/>)}
 </div>
}

function Hand({g,me,busy,confirmAct}){
 const [open,setOpen]=useState(false)
 useEffect(()=>setOpen(false),[g.instance])
 const team=teamOf(me),checked=me.checked
 return <section className="tt-panel boss-hand">
  <button type="button" className={`boss-flip ${open?'is-open':''}`} onClick={()=>setOpen(!open)} aria-label={open?'Скрыть карту':'Посмотреть свою карту'}>
   <span className="boss-flip-inner"><BossCard color={null} faceDown size="lg"/><BossCard color={me.color} role={me.role} label={g.roles[me.role]} size="lg"/></span>
  </button>
  <div className="boss-hand-info">
   <span className="tt-eyebrow">ТОЛЬКО ДЛЯ ТЕБЯ · КОМНАТА {me.room}</span>
   {open?<>
    <h2>{g.roles[me.role]} <span className={`boss-team ${team}`}>{TEAM[team]}</span></h2>
    <p>{ROLE_HINT[me.role]}</p>
    {me.role==='spy'&&<p>Карта <b>{CARD[me.color]}</b>, а играешь ты за <b>{TEAM_OF[team]}</b>.</p>}
   </>:<><h2>Твоя тайная карта</h2><p>Нажми на карту, чтобы посмотреть роль. Убедись, что экран никто не видит.</p></>}
   {checked&&<div className="boss-check"><BossCard color={checked.color} role={checked.role} size="xs" label={g.roles[checked.role]}/><p>Проверка: <b>{checked.name}</b> — {g.roles[checked.role]}, карта {CARD[checked.color]}.</p></div>}
   <div className="tt-actions">
    <button disabled={busy||g.phase!=='play'||me.shown||me.role==='quiet'} onClick={()=>confirmAct('Показать цвет карты всем игрокам своей комнаты?',{action:'show'})}>{me.shown?`Цвет показан · ${SHADE[me.color]}`:me.role==='quiet'?'Тихоня не показывает карту':'Показать цвет карты'}</button>
    {me.role==='commissar'&&<span className="tt-muted">{me.used?'Проверка использована.':'Проверка доступна: выбери игрока за столом.'}</span>}
   </div>
  </div>
 </section>
}

function ActionBar({g,me,target,busy,act,confirmAct}){
 const leader=g.hats[me.room]===me.id,sent=g.submitted.includes(me.room),other=me.room==='A'?'B':'A'
 if(g.phase==='exchange'){
  if(!leader)return <p className="boss-hint">{sent?'Лидер сделал выбор. Ждём вторую комнату.':'Лидер выбирает, кого отправить в комнату '+other+'.'}</p>
  if(sent)return <p className="boss-hint">Твой выбор принят. Ждём вторую комнату.</p>
  if(!target)return <p className="boss-hint strong">🎩 Ты лидер. Нажми на игрока (можно на себя), чтобы отправить его в комнату {other}.</p>
  return <div className="boss-actionbar"><span>Отправить <b>{target.name}</b> в комнату {other}?</span><button className="accent" disabled={busy} onClick={()=>confirmAct(`Отправить ${target.name} в комнату ${other}? Выбор окончателен.`,{action:'send',target:target.id})}>Отправить ↗</button></div>
 }
 if(!target)return <p className="boss-hint">Нажми на игрока за столом, чтобы отдать ему голос за лидерство{me.role==='commissar'&&!me.used?' или проверить его карту':''}.</p>
 const canCheck=me.role==='commissar'&&!me.used&&target.id!==me.id
 return <div className="boss-actionbar"><span><b>{target.name}</b>{target.color?` · цвет карты ${SHADE[target.color]}`:''}</span>
  <button disabled={busy||g.my_vote===target.id} onClick={()=>act({action:'vote',target:target.id})}>{g.my_vote===target.id?'Мой голос ✓':target.id===me.id?'Голосовать за себя':'Отдать шапку 🎩'}</button>
  {canCheck&&<button className="secondary" disabled={busy} onClick={()=>confirmAct(`Использовать единственную проверку на ${target.name}?`,{action:'check',target:target.id})}>Проверить карту</button>}
 </div>
}

function Chat({g,me,busy,act,finished}){
 const [text,setText]=useState(''),[sent,setSent]=useState(0)
 const scroll=useChatScroll(g.messages.at(-1)?.id,sent)
 return <section className="tt-panel boss-chat"><h2>{finished?'Чат партии':`Чат комнаты ${me?.room||''}`}</h2><div className="tt-chat" aria-live="polite" ref={scroll.ref} onScroll={scroll.onScroll}>{g.messages.slice(-60).map(m=><p key={m.id} className={m.name===me?.name?'mine':''}><b>{m.name}{finished?` · ${m.room}`:''}</b><span>{m.text}</span></p>)}{!g.messages.length&&<p className="tt-muted">Здесь появляются сообщения только вашей комнаты.</p>}</div>
  {me&&!finished&&<form className="tt-chat-form" onSubmit={async e=>{e.preventDefault();if(await act({action:'chat',text})){setText('');setSent(x=>x+1)}}}><input aria-label="Сообщение комнате" maxLength={500} value={text} onChange={e=>setText(e.target.value)} placeholder="Я за синих… Покажите карты…"/><button disabled={busy||!text.trim()}>Отправить</button></form>}</section>
}

export default function BossGame({g,busy,act,confirmAct}){
 const me=g.me,finished=g.phase==='finished'
 const [selected,setSelected]=useState(null)
 useEffect(()=>setSelected(null),[g.phase,g.round,g.instance,me?.room])
 if(finished){
  const boss=g.players.find(p=>p.role==='boss'),bomber=g.players.find(p=>p.role==='saboteur')
  return <>
   <div className="boss-final">{['A','B'].map(room=><section className="tt-panel" key={room}>
    <Table g={g} me={me} players={g.players.filter(p=>p.room===room)} room={room} finished>
     <strong>{[boss,bomber].filter(p=>p?.room===room).map(p=>g.roles[p.role]).join(' и ')||'Без главных ролей'}</strong>
     <small>{boss?.room===room&&bomber?.room===room?'Взрыв! Красные победили.':boss?.room===room?'Босс в безопасности':''}</small>
    </Table></section>)}</div>
   <Chat g={g} me={me} busy={busy} act={act} finished/>
  </>
 }
 if(!me)return null
 const players=g.players,target=players.find(p=>p.id===selected)
 const leader=players.find(p=>p.id===g.hats[me.room])
 return <>
  <Hand g={g} me={me} busy={busy} confirmAct={confirmAct}/>
  <div className="boss-layout">
   <section className="tt-panel boss-table-panel">
    <Table g={g} me={me} players={players} room={me.room} selected={selected} onSelect={setSelected}>
     <strong>Раунд {g.round} / 3</strong>
     <small>{g.phase==='exchange'?'Обмен игроками':'Обсуждение'}</small>
     {leader&&<span className="boss-felt-leader">🎩 {leader.name}</span>}
     {g.phase==='exchange'&&<small>{g.submitted.includes(me.room)?'Выбор сделан':'Лидер выбирает'}</small>}
    </Table>
    <ActionBar g={g} me={me} target={target} busy={busy} act={act} confirmAct={confirmAct}/>
   </section>
   <Chat g={g} me={me} busy={busy} act={act}/>
  </div>
 </>
}
