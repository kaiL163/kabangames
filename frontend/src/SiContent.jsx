import React,{useEffect,useRef,useState} from 'react'

const percent=n=>n*100+'%'

// The pack stores "x,y" or "x,y,aspect ratio"; x and y are shares of the image size.
export function pointTarget(q){
  if(q?.mode!=='point')return null
  const [x,y,aspect=1]=q.right.split(',').map(Number)
  return {x,y,aspect:aspect||1,radius:Math.max(.02,q.deviation||0)}
}

export function PointImage({children,target,points=[],pick}){
  const box=useRef(null)
  const [mark,setMark]=useState(null)
  const active=!!pick
  useEffect(()=>{if(!active)setMark(null)},[active])
  function place(e){
    const image=box.current.querySelector('img')
    if(!pick||!image)return
    const r=image.getBoundingClientRect()
    const share=(value,size)=>Math.max(0,Math.min(1,value/size))
    setMark({x:share(e.clientX-r.left,r.width),y:share(e.clientY-r.top,r.height)})
  }
  return <>
    <div className="si-point" ref={box} data-active={active||undefined} onClick={place}>
      {children}
      {target&&<i className="area" style={{left:percent(target.x),top:percent(target.y),width:percent(2*target.radius/target.aspect),height:percent(2*target.radius)}}/>}
      {points.map((p,i)=><i key={i} className={p.good?'dot good':'dot bad'} style={{left:percent(p.x),top:percent(p.y)}}><span>{p.name}</span></i>)}
      {mark&&<i className="dot" style={{left:percent(mark.x),top:percent(mark.y)}}/>}
    </div>
    {pick&&<button type="button" className="si-point-send" disabled={!mark} onClick={()=>pick(mark.x.toFixed(4)+','+mark.y.toFixed(4))}>{mark?'Подтвердить точку':'Отметь точку на картинке'}</button>}
  </>
}

// Pages from packs are foreign code. Without allow-same-origin they can't reach the site, its cookies or storage.
export function HtmlContent({blob,me,role,active,paused,onResult}){
  const frame=useRef(null)
  const [page,setPage]=useState(null)
  const latest=useRef({})
  latest.current={me,role,active,paused,onResult}
  const send=(action,extra)=>frame.current?.contentWindow?.postMessage({type:'si:media-control',action,...extra},'*')
  const hello=()=>{
    const {me,role}=latest.current
    send('hello',{name:me?.name||'',role,sum:role==='player'?me?.score:undefined})
  }
  useEffect(()=>{
    let alive=true
    blob.text().then(text=>{if(alive)setPage(text)})
    return ()=>{alive=false}
  },[blob])
  useEffect(()=>{
    function listen(e){
      if(!frame.current||e.source!==frame.current.contentWindow||e.data?.type!=='si:media-event')return
      const {event}=e.data
      if(event==='hello')hello()
      if(latest.current.active&&(event==='answer-right'||event==='answer-wrong'))latest.current.onResult?.(event==='answer-right')
    }
    window.addEventListener('message',listen)
    return ()=>window.removeEventListener('message',listen)
  },[])
  const ready=useRef(false)
  useEffect(()=>{if(ready.current)send(paused?'pause':'play')},[paused])
  useEffect(()=>{
    if(!ready.current)return
    send(active?'answer':'answer-end')
    // Keys pressed inside the page don't reach the game, so take the focus back.
    if(active)frame.current?.focus()
    else window.focus()
  },[active])
  useEffect(()=>()=>window.focus(),[])
  function load(){
    ready.current=true
    hello()
    send('set-volume',{volume:1})
    send(paused?'pause':'play')
    if(active){send('answer');frame.current.focus()}
  }
  if(page===null)return <p>Загружаем страницу…</p>
  return <iframe className="si-html" ref={frame} title="Страница из пака" srcDoc={page} onLoad={load} tabIndex={active?0:-1}
    data-active={active||undefined} sandbox="allow-scripts allow-presentation" allow="autoplay" referrerPolicy="no-referrer"/>
}
