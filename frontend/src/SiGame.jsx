import React,{useEffect,useState} from 'react'
import {readPack,loadMedia} from './siq'
import './sigame.css'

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
    <label>Свой пак .siq<input type="file" accept=".siq" disabled={pack?.pending&&!pack.error} onChange={pick}/></label>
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
    loadMedia(params,room.host,body=>api('party/media',{...params,...body}),()=>active)
      .then(blob=>{if(active){src=URL.createObjectURL(blob);setUrl(src)}})
      .catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false;if(src) URL.revokeObjectURL(src)}
  },[game.instance,game.board,game.cell,item,room.host,room.token])
  if(!url||error)return <p>{error||'Загружаем медиа…'}</p>
  const props={src:url,onError:()=>setError('Браузер не смог открыть файл')}
  return type==='image'?<img {...props} alt="Иллюстрация к вопросу"/>:type==='audio'?<audio {...props} controls/>:<video {...props} controls playsInline/>
}

export default function SiGame({game:g,room,act,back,rules,busy,error,api}){
  if(g?.game_id!=='sigame')return <div className="game-wait">Подключаемся к табло… <button onClick={back}>В лобби</button></div>
  const {phase,scores}=g, host=room.host, me=scores.find(p=>p.me)
  const send=(action,value='')=>act('action',{action,value:String(value),round:g.round,instance:g.instance})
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
  return <main className="si">
    <nav><strong>БИТВА УМОВ <span> / {room.code}</span></strong><button onClick={rules}>Правила</button><button onClick={()=>{if(!host||phase==='finished'||confirm('Остановить игру для всех?'))back()}}>В лобби</button></nav>
    <section className="si-stage">
      <div className="si-line"><span>{g.pack}</span><b>{phase==='finished'?'Итоги':g.ending?'Финал':'Раунд '+(g.board+1)+' / '+g.boards}</b></div>
      {phase==='board'?<>
        <h2>{g.canPick&&!host?'Твой выбор':'Выбирает '+g.chooser}</h2>
        <div className="si-grid">{[...groups].map(([topic,row])=><div className="si-row" key={topic}>
          <strong>{topic}</strong>{row.map(({price,i})=><button key={i} aria-label={topic+' за '+price} disabled={busy||!g.canPick||g.used.includes(i)} onClick={()=>send('pick',i)}>{g.used.includes(i)?'·':price}</button>)}
        </div>)}</div>
        {host&&<div className="si-line"><small>Можешь выбрать за игрока</small><button onClick={()=>{if(confirm('Пропустить оставшиеся вопросы?'))send('final')}} disabled={busy}>{next} →</button></div>}
      </>:<div className="si-question" aria-live="polite">
        {!g.ending&&<h3>{{stake:'Аукцион',secret:'Кот в мешке',secretPublicPrice:'Кот с открытой ценой',secretNoQuestion:'Кот · подарок',noRisk:'Без риска · двойная цена',stakeAll:'Ставки всех игроков'}[g.kind]}</h3>}
        {phase==='remove'&&<><h2>{g.turn} вычёркивает тему</h2><div className="si-actions">{g.themes.map(t=><button key={t.index} disabled={busy||!g.canMove} onClick={()=>send('remove',t.index)}>{t.name}</button>)}</div></>}
        {g.topic&&<strong>{g.topic} {g.price!=null&&' · '+g.price} {g.remaining>0&&' / '+g.remaining+' с'}</strong>}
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
        {g.answer&&<p>{['buzz','judge'].includes(phase)?'Только ведущему':'Ответ'} · <b>{g.answer}</b></p>}
        {phase==='buzz'&&(host?<button disabled={busy} onClick={()=>send('skip')}>Открыть ответ</button>:<button className="hit" disabled={busy||!g.canBuzz} onClick={()=>send('buzz')}>{g.canBuzz?'Отвечаю!':'Ждём других игроков'}</button>)}
        {phase==='judge'&&<><h3>Отвечает {g.actor}</h3>{host&&verdict()}</>}
        {phase==='result'&&(host?<button className="hit" disabled={busy} onClick={()=>act('next',{})}>Дальше →</button>:<p>Ведущий откроет следующий экран</p>)}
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
      {error&&<p role="alert">{error}</p>}
    </section>
    {!host&&!me&&<p>Ты зритель до следующей партии</p>}
    <section className="si-scores">{scores.map(p=><article key={p.index}>
      <strong>{p.name}{p.me?' · ты':''}</strong><b>{p.score}</b>
      {p.bet!=null&&<p>{p.answer||'Нет ответа'} · {p.verdict==='yes'?'+':p.verdict==='no'?'−':'ставка '}{p.bet}</p>}
      {phase==='review'&&host&&!p.verdict&&(p.answer?verdict(p.index):<button disabled={busy} onClick={()=>send('no',p.index)}>Засчитать пропуск</button>)}
    </article>)}</section>
  </main>
}
