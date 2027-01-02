import React,{useEffect,useState} from 'react'
import {PointImage} from './SiContent.jsx'
import './stage.css'
const pc=import.meta.env.MODE==='desktop'
export function BackgroundPicker({value,change}){
 const [error,warn]=useState('')
 async function select(e){
  const file=e.target.files[0]
  if(!file)return
  try{
   const image=await createImageBitmap(file)
   const canvas=document.createElement('canvas')
   for(const width of [1280,960,640,480]){
    canvas.width=width;canvas.height=width*9/16
    const scale=Math.max(width/image.width,canvas.height/image.height)
    const w=image.width*scale,h=image.height*scale
    canvas.getContext('2d').drawImage(image,(width-w)/2,(canvas.height-h)/2,w,h)
    const data=canvas.toDataURL('image/jpeg',.72)
    if(data.length<=120000){image.close();change(data);warn('');return}
   }
   image.close();throw Error()
  }catch{warn('Не удалось открыть фон. Выберите другую картинку.')}
 }
 return <div className="kg-bg"><label>Фон комнаты<input type="file" accept="image/png,image/jpeg,image/webp" onChange={select}/></label>
 {value&&<><img src={value} alt="Фон"/><button type="button" onClick={()=>change('')}>Убрать фон</button></>}{error}</div>
}
export const backdrop=image=>image?{backgroundImage:'linear-gradient(#08182666,#08182688),url('+image+')',backgroundSize:'cover',backgroundPosition:'center'}:undefined
export function useBackdrop(room,enabled){
 const [image,set]=useState('')
 const {code,token}=room||{}
 useEffect(()=>{
  set('')
  if(!enabled)return
  const c=new AbortController()
  fetch('/api/si/background',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,token}),signal:c.signal}).then(r=>r.json()).then(r=>set(r.image)).catch(()=>{})
  return ()=>c.abort()
 },[enabled,code,token])
 return backdrop(image)
}
export function Results({scores,back,answer,children}){
 const rows=[...scores].sort((a,b)=>b.score-a.score)
 return <section className="kg-results">
 <img src="/images/si-professor.png" alt=""/><small>ИТОГИ ИГРЫ</small>
 <h2>🏆 {rows.filter(p=>p.score===rows[0].score).map(p=>p.name).join(' · ')}</h2>
 {answer&&<p>Ответ · {answer}</p>}{children}<table><thead><tr><th>Игрок</th><th>Верно</th><th>Ошибки</th><th>Точность</th><th>Очки</th></tr></thead><tbody>
 {rows.map(({name,attempts=0,right=0,score},i)=><tr key={name+i} style={{animationDelay:i*85+'ms'}}><td>{name}</td><td>{right}</td><td>{attempts-right}</td><td>{attempts?Math.round(right*100/attempts)+'%':'—'}</td><td>{score}</td></tr>)}
 </tbody></table>{back&&<button onClick={back}>Выйти из партии</button>}</section>
}
const screenId=pc?'desktop':location.pathname==='/display'?location.hash.slice(1):Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
const screenChannel=pc?'kaban-table':'kaban-table-'+screenId
export function ScreenButton(){
 if(!pc)return typeof BroadcastChannel==='undefined'?null:<button onClick={()=>window.open('/display#'+screenId,'_blank','noopener')}>Второй экран</button>
 return pc?<button onClick={()=>window.chrome?.webview?.postMessage('screen')}>Второй экран</button>:null
}
export function useScreen(g,style){
 useEffect(()=>{
  if(typeof BroadcastChannel==='undefined')return
  const channel=new BroadcastChannel(screenChannel)
  let last=''
  function send(force=false){
   const {phase,topic,price,highlight,used,chooser,paused,question,options,missed}=g
   const open=['result','review','finished'].includes(phase)
   const pictures=part=>[...document.querySelectorAll('.si-question img,.kg-local img.question')].filter(i=>('answer' in i.dataset)===part).map(i=>i.src).filter(s=>s.startsWith('blob:'))
   const frame={phase,topic,price,highlight,used,chooser,paused,question,options,missed,style,
    answer:open?g.answer:null,comment:open?g.comment:null,
    point:open&&g.target?{src:document.querySelector('.si-point img')?.src,target:g.target,points:g.points}:null,
    cells:g.cells?.map(({topic,price})=>({topic,price})),
    scores:g.scores.map(({name,score,right,attempts})=>({name,score,right,attempts})),
    images:pictures(open)}
   const data=JSON.stringify(frame)
   if(force||last!==data){channel.postMessage(frame);last=data}
  }
  channel.onmessage=()=>send(true)
  send()
  const timer=setInterval(()=>send(),500)
  return ()=>{clearInterval(timer);channel.close()}
 },[JSON.stringify(g),style?.backgroundImage])
 useEffect(()=>{
  if(typeof BroadcastChannel==='undefined')return
  window.chrome?.webview?.postMessage('playing')
  return ()=>{const c=new BroadcastChannel(screenChannel);c.postMessage(null);c.close();window.chrome?.webview?.postMessage('menu')}
 },[])
}
export function Display(){
 const [g,set]=useState(null)
 useEffect(()=>{const c=new BroadcastChannel(screenChannel);c.onmessage=e=>set(e.data);c.postMessage('ready');return ()=>c.close()},[])
 return <main className="kg-display" style={g?.style}>
 {!g?'Ожидаем игру…':g.paused?'Пауза':g.phase==='finished'?<Results scores={g.scores} answer={g.answer}/>:<>
 <section>{g.phase==='board'?<div>{[...new Set(g.cells.map(q=>q.topic))].map(topic=><div className="kg-line" key={topic}><b>{topic}</b>{g.cells.map((q,i)=>q.topic===topic&&<span key={i} className={g.highlight===i?'hot':''}>{g.used?.includes(i)?'':q.price}</span>)}</div>)}</div>:<>
 <small>{g.topic} {g.price}</small><h2>{g.answer||g.question||'Ожидаем выбор'}</h2>{g.comment&&<p>{g.comment}</p>}{g.point?.src&&<PointImage target={g.point.target} points={g.point.points}><img src={g.point.src} alt=""/></PointImage>}{g.images.map(src=><img key={src} src={src} alt=""/>)}{!g.answer&&g.options&&<ul className="kg-options">{g.options.map(o=><li key={o.label} data-missed={g.missed?.includes(o.label)||undefined}><b>{o.label}</b> {o.text}</li>)}</ul>}</>}</section>
 <footer>{g.scores.map((p,i)=><div key={i}>{p.name}<br/><b>{p.score}</b></div>)}</footer></>}
 </main>
}
