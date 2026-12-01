import React,{useEffect,useState} from 'react'
import {PlayerName} from './RoomPeople.jsx'
import {useChatScroll} from './chatScroll.js'
import './spy.css'

const TALK=['ask','answer','discuss']

function RoleCard({game,result}){
 if(!game.eligible&&!result)return <div className="spy-role is-watch"><span>НАБЛЮДАТЕЛЬ</span><strong>Ты присоединишься со следующего раунда</strong></div>
 if(game.is_spy&&!result)return <div className="spy-role is-spy"><span>ТВОЯ РОЛЬ</span><strong>Ты шпион</strong><small>Локацию ты не знаешь. Слушай ответы и не выдай себя.</small></div>
 return <div className="spy-role"><span>{result?'ЛОКАЦИЯ РАУНДА':'ТВОЯ ЛОКАЦИЯ'}</span><strong>{game.location}</strong>{!result&&<small>Не называй её прямо — среди вас шпион.</small>}</div>
}

function EarlyVote({game,busy,act}){
 const need=game.early_needed,have=game.early_votes
 return <div className="spy-early">
  <div><b>Досрочное голосование</b><small>Начнётся, когда согласятся {need} из {game.players_count}.</small></div>
  <div className="spy-early-dots" aria-label={`Согласны ${have} из ${need}`}>{Array.from({length:need},(_,i)=><i key={i} className={i<have?'on':''}/>)}</div>
  <button className={game.my_early?'button':'outline-button'} disabled={busy} onClick={()=>act('early_vote')}>{game.my_early?'Я за ✓ (отменить)':'Голосовать сейчас'}</button>
 </div>
}

function SpyGuess({game,busy,act}){
 const [place,setPlace]=useState('')
 const early=game.phase!=='locate'
 return <section className="spy-guess">
  <h3>{early?'Знаешь, где вы?':'Последний шанс: где вы?'}</h3>
  <p>{early?'Назови локацию досрочно: угадал — +300, ошибся — поражение. ':'Тебя не вычислили. Угадаешь локацию — победа. '}Напиши её или скажи вслух — тогда игроки подтвердят ответ.</p>
  <form onSubmit={async e=>{e.preventDefault();if(window.confirm(`Назвать локацию «${place.trim()}»? Ответ окончательный.`)&&await act('spy_guess',place))setPlace('')}}>
   <input aria-label="Локация" maxLength={60} required value={place} onChange={e=>setPlace(e.target.value)} placeholder="Например: аэропорт"/>
   <button className="button" disabled={busy||!place.trim()}>Назвать</button>
  </form>
  <button className="outline-button" disabled={busy} onClick={()=>{if(window.confirm('Ты назвал локацию вслух? Игроки подтвердят, угадал ли ты.'))act('spy_said')}}>🎙 Сказал вслух</button>
 </section>
}

function Vote({game,busy,act}){
 const share=game.players_count?game.votes_count/game.players_count:0
 return <section className="spy-vote">
  <h3>Кто шпион?</h3>
  <p className="spy-vote-count">Проголосовали {game.votes_count} / {game.players_count}</p><div className="spy-vote-progress" aria-hidden="true"><i style={{width:`${share*100}%`}}/></div>
  <div className="spy-vote-grid">{game.choices.map((c,i)=><button key={c.id} style={{'--i':i}} className={`${c.own?'is-own':''}`} disabled={busy||game.voted||c.own||!game.eligible} onClick={()=>act('vote',c.id)}>
   <span className="spy-vote-face" aria-hidden="true">{c.text.trim().slice(0,1).toUpperCase()}</span><PlayerName name={c.text}/>{c.own&&<small>это ты</small>}
  </button>)}</div>
  {game.voted&&<p className="spy-voted">Голос принят. Ждём остальных…</p>}
 </section>
}

function Result({game}){
 const max=Math.max(1,...(game.tally||[]).map(t=>t.votes))
 return <section className={`spy-result ${game.winner==='spy'?'spy-won':'spy-caught'}`}>
  <div className="spy-reveal"><span>ШПИОНОМ БЫЛ</span><strong>{game.spy_name}</strong></div>
  {game.guess&&<p className="spy-guess-result">{game.guess.how==='voice'?'Шпион назвал локацию вслух':`Шпион написал: «${game.guess.text}»`} · {game.guess.verdict||'—'}</p>}
  {game.tally?.length>0&&<div className="spy-tally">{game.tally.map((t,i)=><div key={t.name} style={{'--i':i}} className={t.spy?'is-spy':''}><span><PlayerName name={t.name}/>{t.spy&&' 🕵'}</span><i style={{'--w':t.votes/max}}/><b>{t.votes}</b></div>)}</div>}
 </section>
}

export default function SpyGame({game,room,act,onNext,busy,seconds}){
 const [chatText,setChatText]=useState(''),[text,setText]=useState(''),[sent,setSent]=useState(0)
 useEffect(()=>{setText('')},[game.phase,game.round,game.instance])
 const result=['result','finished'].includes(game.phase)
 const last=game.chat?.at(-1)
 const chat=useChatScroll(last?.id,sent)
 const talk=TALK.includes(game.phase)
 return <>
  <h1 className="spy-title">{result?(game.winner==='spy'?'ШПИОН ПОБЕДИЛ':'ШПИОН ПОЙМАН'):game.phase==='vote'?'ГОЛОСОВАНИЕ':game.phase==='judge'?'ПРОВЕРКА ОТВЕТА':game.phase==='locate'?'ХОД ШПИОНА':'НАЙДИ ШПИОНА'}</h1>
  <RoleCard game={game} result={result}/>
  {!result&&<p className="quiz-clock">Осталось {seconds} сек</p>}
  {game.phase==='ask'&&<><p className="spy-turn">{game.asker} задаёт вопрос игроку {game.target}.</p>{game.is_asker&&<form className="writing-form" onSubmit={async e=>{e.preventDefault();if(await act('ask',text))setText('')}}><label htmlFor="spyQuestion">Твой вопрос</label><textarea id="spyQuestion" maxLength={300} value={text} onChange={e=>setText(e.target.value)} required placeholder="Спроси так, чтобы не выдать локацию… (Enter — отправить)"/><button className="button" disabled={busy||!text.trim()}>Задать вопрос</button><details><summary>Идеи вопросов</summary>{game.questions.map(q=><button type="button" key={q} onClick={()=>setText(q)}>{q}</button>)}</details></form>}</>}
  {game.phase==='answer'&&<><p className="spy-turn"><strong>{game.asker} → {game.target}:</strong> {game.question}</p>{game.is_target&&<form className="writing-form" onSubmit={async e=>{e.preventDefault();if(await act('answer',text))setText('')}}><label htmlFor="spyAnswer">Ответь уклончиво</label><input id="spyAnswer" maxLength={200} required value={text} onChange={e=>setText(e.target.value)}/><button className="button" disabled={busy}>Ответить текстом</button><button type="button" className="outline-button" disabled={busy} onClick={()=>act('voice_answer')}>Ответил голосом / в Discord ✓</button></form>}</>}
  {game.phase==='discuss'&&<div className="spy-note">Обсудите подозрения в чате или голосом. На обсуждение — две минуты.</div>}
  {game.phase==='discuss'&&game.eligible&&<button className="button" disabled={busy||game.ready_vote} onClick={()=>act('ready_vote')}>{game.ready_vote?'Готов к голосованию ✓':'Обсудили, можно голосовать'}</button>}
  {talk&&game.eligible&&<EarlyVote game={game} busy={busy} act={act}/>}
  {game.is_spy&&(talk||game.phase==='locate')&&<SpyGuess game={game} busy={busy} act={act}/>}
  {game.phase==='judge'&&(game.is_spy?<div className="spy-note">Игроки проверяют твой ответ…</div>:<section className="spy-judge"><h3>{game.spy_name_judge} — шпион и назвал локацию вслух</h3><p>Локация: <b>{game.location}</b>. Он угадал?</p><div><button className="button" disabled={busy||!game.eligible} onClick={()=>act('judge','yes')}>Угадал</button><button className="outline-button" disabled={busy||!game.eligible} onClick={()=>act('judge','no')}>Не угадал</button></div></section>)}
  {game.phase==='vote'&&<Vote game={game} busy={busy} act={act}/>}
  {game.phase==='locate'&&!game.is_spy&&<div className="spy-note">Шпион не пойман и пытается угадать локацию.</div>}
  {result&&<Result game={game}/>}
  {game.history?.length>0&&<details className="spy-history"><summary>Вопросы и ответы ({game.history.length})</summary>{game.history.map((x,i)=><article key={i}><strong>{x.asker} → {x.target}</strong><p>{x.question}<br/>{x.answer}</p></article>)}</details>}
  {game.eligible&&<section className="spy-chat"><h3>Общий чат расследования</h3><div className="spy-chat-log" aria-live="polite" ref={chat.ref} onScroll={chat.onScroll}>{game.chat?.map(m=><p key={m.id}><b>{m.name}</b>: {m.text}</p>)}{!game.chat?.length&&<p className="spy-muted">Пока тихо.</p>}</div>{talk&&<form className="writing-form spy-chat-form" onSubmit={async e=>{e.preventDefault();if(await act('chat',chatText)){setChatText('');setSent(x=>x+1)}}}><label htmlFor="spyChat">Сообщение игрокам</label><textarea id="spyChat" maxLength={500} value={chatText} onChange={e=>setChatText(e.target.value)} required placeholder="Enter — отправить, Shift+Enter — новая строка"/><button className="button" disabled={busy||!chatText.trim()}>Отправить</button></form>}</section>}
  {result&&<><div className="quiz-leaderboard"><div className="eyebrow">ТАБЛИЦА ОЧКОВ</div>{game.scores.map((p,i)=><div key={i}><span className="game-score-rank"><span>{i+1}.</span><PlayerName name={p.name}/></span><strong>{p.score}</strong></div>)}</div>{room.host&&game.phase==='result'&&<button className="button" disabled={busy} onClick={onNext}>{game.round===game.total?'Итоги игры ↗':'Следующий раунд ↗'}</button>}</>}
 </>
}
