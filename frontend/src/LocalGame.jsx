import React,{useEffect,useState} from 'react'
import {readPack,loadMedia} from './siq'
import {Results,ScreenButton,useScreen,BackgroundPicker,backdrop} from './Stage.jsx'
import basic from './localPack.json'

function LocalMedia({q,board,cell}){
 const [urls,set]=useState([])
 useEffect(()=>{
  let active=true
  const files=[]
  Promise.all(q.media.map(async(_,item)=>{
   const blob=await loadMedia({board,cell,item},true,async()=>{},()=>active)
   if(!active)return
   const url=URL.createObjectURL(blob);files.push(url);return url
  })).then(list=>{if(active)set(list)}).catch(()=>{if(active)set(null)})
  return ()=>{active=false;files.forEach(u=>URL.revokeObjectURL(u))}
 },[q,board,cell])
 return urls?urls.map((src,i)=>q.media[i]==='image'?<img className="question" key={src} src={src} alt=""/>:q.media[i]==='video'?<video controls key={src} src={src}/>:<audio key={src} controls src={src}/>):'Ошибка чтения медиа'
}

export default function LocalGame(){
 const [pack,setPack]=useState(basic),[msg,warn]=useState(''),[names,rename]=useState('Игрок 1, Игрок 2')
 const [scores,score]=useState([]),[board,round]=useState(0),[used,mark]=useState([])
 const [cell,pick]=useState(null),[phase,show]=useState('setup'),[image,setImage]=useState('')
 const [tried,lock]=useState([]),[price,cost]=useState(0)
 const final=board===pack.boards.length
 const cells=final?pack.finals:pack.boards[board]
 const q=cells?.[cell]
 const style=backdrop(image)
 useScreen({phase,cells,used,scores,topic:q?.topic,price,question:q?.question,answer:q?.answer},style)
 function start(){
  const list=names.split(',').map(s=>s.trim()).filter(Boolean)
  if(!list.length||list.length>15||new Set(list).size!==list.length)return warn('Введите от 1 до 15 разных имён.')
  score(list.map(name=>({name,score:0,right:0,attempts:0})))
  mark([]);round(0);pick(null);show('board');warn('')
 }
 async function file(e){
  const f=e.target.files[0];if(!f)return
  warn('Читаем пакет…')
  try{const r=await readPack(f);setPack(r.payload);warn(r.skipped?'Пропущено вопросов — '+r.skipped:'')}
  catch(err){warn(err.message)}
 }
 function grade(i,yes){
  score(scores.map((s,j)=>i!==j?s:{...s,score:s.score+(yes?price:-price),right:s.right+Number(yes),attempts:s.attempts+1}))
  lock([...tried,i])
  if(!final&&(yes||tried.length+1===scores.length))show('result')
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
 <b>Локальная игра · {pack.name}</b><ScreenButton/></header>
 {phase==='setup'?<section><h1>Игра за одним ПК</h1><p>Ведущий открывает вопросы и отмечает устные ответы. Ставки и спецвопросы разыгрываются вручную.</p>
 <label>Игроки через запятую<input value={names} maxLength={280} onChange={e=>rename(e.target.value)}/></label>
 <label>Свой пакет SIQ<input type="file" accept=".siq" onChange={file}/></label>
 <BackgroundPicker value={image} change={setImage}/><p>{msg}</p>
 <button disabled={msg==='Читаем пакет…'} onClick={start}>Начать игру</button></section>:
 phase==='finished'?<Results scores={scores} back={()=>{score([]);show('setup')}}/>:
 <section>{phase==='board'?<>
 <h2>{final?'Выберите тему финала':'Раунд '+(board+1)}</h2>
 {[...new Set(cells.map(q=>q.topic))].map(topic=><div key={topic} className="kg-line"><b>{topic}</b>
 {cells.map((q,i)=>q.topic===topic&&<button key={i} disabled={used.includes(i)} onClick={()=>{pick(i);lock([]);cost(q.price||100);show('buzz')}}>{used.includes(i)?'—':final?'Выбрать':q.price}</button>)}</div>)}
 <button onClick={()=>{if(confirm('Подвести итоги сейчас?'))show('finished')}}>Завершить игру</button></>:<>
 <h2>{q.topic} · {q.kind||'Вопрос'}</h2><h2>{q.question}</h2>
 <LocalMedia q={q} cell={final?-1-cell:cell} board={board}/>
 <p>Ответ для ведущего · <strong>{q.answer}</strong></p>
 {phase==='result'?<button onClick={next}>Дальше</button>:<>
 <label>Цена или ставка<input type="number" min="0" max="1000000" value={price} onChange={e=>cost(Math.max(0,Math.min(1000000,Math.floor(+e.target.value))))}/></label>
 <button onClick={()=>show('result')}>Показать ответ на табло</button></>}</>}
 <footer>{scores.map((s,i)=><div key={i}>{s.name} · {s.score}
 {phase==='buzz'&&!tried.includes(i)&&<div><button onClick={()=>grade(i,true)}>Верно</button> <button onClick={()=>grade(i,false)}>Ошибка</button></div>}</div>)}</footer></section>}
 </main>
}
