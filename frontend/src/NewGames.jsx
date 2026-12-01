import {PlayerName, RoundHeader} from './RoomPeople.jsx'
import {CameraPlayers} from './CameraStrip.jsx'
import SpyGame from './SpyGame.jsx'

import React,{useState,useEffect} from 'react'
export default function NewGames({game,room,onAction,onNext,onBack, onRules,busy,error}){
 const [seconds,setSeconds]=useState(0)
 useEffect(()=>{setSeconds(game?.remaining||0);const timer=setInterval(()=>setSeconds(x=>Math.max(0,x-1)),1000);return()=>clearInterval(timer)},[game?.remaining,game?.phase])
 if(!game)return <div className="game-wait">Загружаем игру…</div>
 const act=(action,value='')=>onAction({action,value,instance:game.instance,round:game.round})
 const result=['result','finished'].includes(game.phase)
 return <main className="game-page"><RoundHeader room={room} onBack={onBack} onRules={onRules}/><CameraPlayers/><div className="game-panel"><div className="eyebrow">{game.title.toUpperCase()} · РАУНД {game.round} / {game.total}</div>
 {game.game_id==='reaction'?<><h1>ЖДИ СИГНАЛА.</h1><p className="desc">Зелёный — нажимай, красный — ловушка. За фальстарт −200, за ловушку −300. Скорость зависит и от задержки сети.</p>{!result&&<button aria-label="Кнопка реакции" className={`reaction-pad ${game.color}`} disabled={busy||game.tapped||!game.eligible} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();act('tap')}} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat&&!busy&&!game.tapped&&game.eligible)act('tap')}}}>{game.tapped?'ПРИНЯТО':game.phase==='wait'?'ЖДИ':game.color==='green'?'ЖМИ!':'НЕ ЖМИ!'}</button>}{result&&game.results?.map((r,i)=><p key={i}><PlayerName name={r.name}/> {r.reason} · {r.ms} мс · {r.points} очков</p>)}{!game.eligible&&<p>Ты присоединишься со следующего раунда.</p>}</>:<SpyGame game={game} room={room} act={act} onNext={onNext} busy={busy} seconds={seconds}/>}
 {result&&game.game_id!=='spy'&&<><div className="quiz-leaderboard"><div className="eyebrow">ТАБЛИЦА ОЧКОВ</div>{game.scores.map((p,i)=><div key={i}><span className="game-score-rank"><span>{i+1}.</span><PlayerName name={p.name}/></span><strong>{p.score}</strong></div>)}</div>{room.host&&game.phase==='result'&&<button className="button" disabled={busy} onClick={onNext}>{game.round===game.total?'Итоги игры ↗':'Следующий раунд ↗'}</button>}</>}{error&&<p className="room-error" role="alert">{error}</p>}</div></main>
}
