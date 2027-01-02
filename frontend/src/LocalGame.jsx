import React,{useEffect,useState} from 'react'
import {readPack,loadMedia} from './siq'
import {Results,ScreenButton,useScreen,BackgroundPicker,backdrop} from './Stage.jsx'
import {Options,PackIssues} from './SiGame.jsx'
import {HtmlContent,PointImage,pointTarget} from './SiContent.jsx'
import basic from './localPack.json'

const titles={stake:'Со ставкой',stakeAll:'Ставки всех игроков',secret:'Кот в мешке',secretPublicPrice:'Кот с открытой ценой',secretNoQuestion:'Кот · подарок',noRisk:'Без риска',forAll:'Вопрос для всех'}

function LocalMedia({q,board,cell,missed,revealed}){
 const [urls,set]=useState([])
 useEffect(()=>{
  let active=true
  const files=[]
  Promise.all(q.media.map(async(_,item)=>{
   const blob=await loadMedia({board,cell,item},true,async()=>{},()=>active)
   if(!active)return
   if(q.media[item]==='html')return blob
   const url=URL.createObjectURL(blob);files.push(url);return url
  })).then(list=>{if(active)set(list)}).catch(()=>{if(active)set(null)})
  return ()=>{active=false;files.forEach(u=>URL.revokeObjectURL(u))}
 },[q,board,cell])
 if(!urls)return 'Ошибка чтения медиа'
 const show=i=>{
  const src=urls[i],answer=i>=shown
  if(!src)return null
  if(q.media[i]==='html')return <HtmlContent key={i} blob={src} role="showman" active/>
  const Player=q.media[i]
  return Player==='image'?<img className="question" data-answer={answer||undefined} key={src} src={src} alt=""/>:<Player controls autoPlay={answer} key={src} src={src}/>
 }
 const shown=q.reveal??q.media.length
 const point=q.mode==='point'?q.media.slice(0,shown).lastIndexOf('image'):-1
 return <>{urls.map((_,i)=>i<shown&&!q.options?.some(o=>o.media===i)&&(i===point?<PointImage key="point" target={pointTarget(q)}>{show(i)}</PointImage>:show(i)))}{q.options&&<Options g={{...q,missed}} renderMedia={(_,i)=>show(i)}/>}
 {revealed&&<>{q.comment&&<p>{q.comment}</p>}{urls.map((_,i)=>i>=shown&&show(i))}</>}</>
}

export default function LocalGame(){
 const [pack,setPack]=useState(basic),[msg,warn]=useState(''),[names,rename]=useState('Игрок 1, Игрок 2')
 const [scores,score]=useState([]),[board,round]=useState(0),[used,mark]=useState([])
 const [cell,pick]=useState(null),[phase,show]=useState('setup'),[image,setImage]=useState('')
 const [issues,report]=useState(null),[tried,lock]=useState([]),[price,cost]=useState(0)
 const final=board===pack.boards.length
 const cells=final?pack.finals:pack.boards[board]
 const q=cells?.[cell]
 const style=backdrop(image)
 useScreen({phase,cells,used,scores,topic:q?.topic,price,question:q?.question,options:q?.options,answer:q?.answer,comment:q?.comment,target:pointTarget(q)},style)
 function addPlayer(){
  const name=prompt('Имя нового игрока')?.trim()
  if(!name)return
  const list=phase==='setup'?names.split(',').map(s=>s.trim()).filter(Boolean):scores.map(s=>s.name)
  if(name.includes(',')||name.length>40||list.includes(name)||list.length>=15)return alert('Укажите уникальное имя до 40 символов без запятых. Максимум 15 игроков.')
  rename([...list,name].join(', '))
  if(phase!=='setup')score([...scores,{name,score:0,right:0,attempts:0}])
 }
 function dropPlayer(i){
  if(scores.length<=1||!confirm('Удалить игрока '+scores[i].name+' и его очки?'))return
  const next=scores.filter((_,j)=>j!==i)
  score(next);rename(next.map(s=>s.name).join(', '))
  const attempts=tried.filter(j=>j!==i).map(j=>j>i?j-1:j)
  lock(attempts)
  if(phase==='buzz'&&attempts.length===next.length)show('result')
 }
 function start(){
  const list=names.split(',').map(s=>s.trim()).filter(Boolean)
  if(!list.length||list.length>15||new Set(list).size!==list.length)return warn('Введите от 1 до 15 разных имён.')
  score(list.map(name=>({name,score:0,right:0,attempts:0})))
  mark([]);round(0);pick(null);show('board');warn('')
 }
 async function file(e){
  const f=e.target.files[0];if(!f)return
  warn('Читаем пакет…')
  try{const r=await readPack(f);setPack(r.payload);report(r);warn('')}
  catch(err){warn(err.message)}
 }
 function grade(i,yes){
  score(scores.map((s,j)=>i!==j?s:{...s,score:s.score+(yes?price:-price),right:s.right+Number(yes),attempts:s.attempts+1}))
  lock([...tried,i])
  const everyone=final||q.kind==='forAll'
  if(!final&&((yes&&!everyone)||tried.length+1===scores.length))show('result')
 }
 function next(){
  const done=[...used,cell]
  mark(done);pick(null);show('board')
  if(final||done.length===cells.length){
   if(board+1<pack.boards.length||(!final&&pack.finals.length)){round(board+1);mark([])}
   else show('finished')
  }
 }
 return <main className="kg-local" style={style}><header><button onClick={()=>{if(!scores.length||phase==='finished'||confirm('Выйти из партии?'))location.assign('/')}}>← Меню</button>
 <b>Локальная игра · {pack.name}</b> {phase!=='finished'&&<button onClick={addPlayer}>+ Добавить игрока</button>}<ScreenButton/></header>
 {phase==='setup'?<section><h1>Игра за одним ПК</h1><p>Ведущий открывает вопросы и отмечает устные ответы. Ставки и спецвопросы разыгрываются вручную.</p>
 <label>Игроки через запятую<input value={names} maxLength={280} onChange={e=>rename(e.target.value)}/></label>
 <label>Свой пакет SIQ<input type="file" accept=".siq" onChange={file}/></label>
 <BackgroundPicker value={image} change={setImage}/><p>{msg}</p>{issues&&<PackIssues pack={issues}/>}
 <button disabled={msg==='Читаем пакет…'} onClick={start}>Начать игру</button></section>:
 phase==='finished'?<Results scores={scores} back={()=>{score([]);show('setup')}}/>:
 <section>{phase==='board'?<>
 <h2>{final?'Выберите тему финала':'Раунд '+(board+1)}</h2>
 {[...new Set(cells.map(q=>q.topic))].map(topic=><div key={topic} className="kg-line"><b>{topic}</b>
 {cells.map((q,i)=>q.topic===topic&&<button key={i} disabled={used.includes(i)} onClick={()=>{pick(i);lock([]);cost(q.price||100);show('buzz')}}>{used.includes(i)?'—':final?'Выбрать':q.price}</button>)}</div>)}
 <button onClick={()=>{if(confirm('Подвести итоги сейчас?'))show('finished')}}>Завершить игру</button></>:<>
 <h2>{q.topic} · {titles[q.kind]||'Вопрос'}</h2><h2>{q.question}</h2>
 <LocalMedia q={q} cell={final?-1-cell:cell} board={board} revealed={phase==='result'}/>
 <p>Ответ для ведущего · <strong>{q.answer}</strong></p>
 {phase==='result'?<button onClick={next}>Дальше</button>:<>
 <label>Цена или ставка<input type="number" min="0" max="1000000" value={price} onChange={e=>cost(Math.max(0,Math.min(1000000,Math.floor(+e.target.value))))}/></label>
 <button onClick={()=>show('result')}>Показать ответ на табло</button></>}</>}
 <footer>{scores.map((s,i)=><div key={i}>{s.name} · {s.score}
 {scores.length>1&&<button aria-label={'Удалить игрока '+s.name} onClick={()=>dropPlayer(i)}>×</button>}
 {phase==='buzz'&&!tried.includes(i)&&<div><button onClick={()=>grade(i,true)}>Верно</button> <button onClick={()=>grade(i,false)}>Ошибка</button></div>}</div>)}</footer></section>}
 </main>
}
