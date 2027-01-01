import React,{useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {useAccount} from './Account.jsx'
import {Link} from 'react-router-dom'
import {readPack} from './siq'

function Panel({title,close,children}){
 const ref=useRef()
 useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close()},[])
 return createPortal(<dialog className="kg-panel" ref={ref} onCancel={close}>
 <style>{`
 .kg-panel{width:min(660px,94vw);max-height:86vh;border:2px solid #537960;border-radius:20px;padding:20px;background:#f8efd9;color:#18392f;font:600 16px system-ui}
 .kg-panel::backdrop{background:#07162eaa}
 .kg-panel :is(header,form,section){position:static;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0;background:none;color:inherit;padding:0}
 .kg-panel section{border-top:1px solid #819688;padding:10px 0}
 .kg-panel :is(button,input,select,a){font:inherit;color:#fff4da;background:#18392f;border-radius:9px;padding:9px;border:1px solid #59796b;width:auto;cursor:pointer}
 .kg-panel :is(input,strong){flex:1;min-width:100px;overflow-wrap:anywhere}
 .kg-panel input{background:#fffaf0;color:#18392f}
 .kg-panel details,.kg-panel article{width:100%;overflow-wrap:anywhere}
 .kg-panel article{padding:10px 0}
 [data-theme=dark] .kg-panel{background:#152536;color:#e5f1fb}
 [data-theme=dark] .kg-panel :is(button,select,a){background:#28465e}
 `}</style>
 <header><strong>{title}</strong><button type="button" onClick={close}>Закрыть ×</button></header>{children}</dialog>,document.body)
}

export function Friends({room}){
 const {profile}=useAccount()
 const [open,show]=useState(false),[rows,set]=useState([]),[error,warn]=useState('')
 const seq=useRef(0)
 async function act(action='list',username,text){
  const n=++seq.current
  try{
   const res=await fetch('/api/si/friends',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,username,text,...(action==='invite'?{code:room.code,token:room.token}:{})})})
   const data=await res.json()
   if(!res.ok)throw Error(typeof data.detail==='string'?data.detail:'Не удалось обновить список')
   if(n===seq.current){set(data);warn('')}
   return true
  }catch(e){if(n===seq.current)warn(e.message)}
 }
 useEffect(()=>{
   set([])
   if(!profile)return
   act()
   const id=setInterval(()=>act(),open?5000:20000)
   return ()=>{seq.current++;clearInterval(id)}
 },[profile?.username,open])
 const pending=rows.filter(x=>x.incoming&&!x.accepted).length
 const invitation=rows.find(f=>f.messages.at(-1)?.code&&!f.messages.at(-1).mine)
 return <><button type="button" onClick={()=>show(true)}>Друзья{pending?' · '+pending:invitation?' ✉':''}</button>
 {open&&<Panel title="Друзья" close={()=>show(false)}>{!profile?<article>Для друзей нужен аккаунт. <Link to="/account/login">Войти</Link></article>:<>
 {invitation&&!room&&<article>{invitation.nickname} приглашает <Link onClick={()=>show(false)} to={'/sigame?code='+invitation.messages.at(-1).code}>В комнату {invitation.messages.at(-1).code}</Link></article>}
 <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await act('add',f.elements.login.value.trim()))f.reset()}}><input name="login" placeholder="Логин друга" required maxLength={24}/><button>Добавить</button></form>
 {error&&<article role="alert">{error}</article>}
 {rows.map(f=><section key={f.username}>
 <strong>{f.nickname} · @{f.username}</strong>
 {f.accepted?<>{f.online?'● В сети':'Не в сети'}{room&&<button onClick={()=>act('invite',f.username)}>Пригласить</button>}</>:f.incoming?<button onClick={()=>act('accept',f.username)}>Принять</button>:'Заявка отправлена'}
 <button onClick={()=>{if(confirm('Убрать контакт и переписку?'))act('remove',f.username)}}>Убрать</button>
 {f.accepted&&<details><summary>Чат · последние 30 сообщений {f.messages.at(-1)?.code?'· Приглашение':''}</summary>
 {f.messages.map((m,i)=><article key={i}>{m.mine?'Вы':f.nickname} · {m.code&&!room?<Link onClick={()=>show(false)} to={'/sigame?code='+m.code}>В комнату {m.code}</Link>:m.code||m.text}</article>)}
 <form onSubmit={async e=>{e.preventDefault();const fEl=e.currentTarget;if(await act('message',f.username,fEl.elements.text.value))fEl.reset()}}><input placeholder="Сообщение" name="text" maxLength={300} required/><button>Отправить</button></form></details>}
 </section>)}</>}</Panel>}</>
}

function store(fn){
 return new Promise((resolve,reject)=>{
  const db=indexedDB.open('kaban-siq',1)
  db.onupgradeneeded=()=>db.result.createObjectStore('packs',{keyPath:'id'})
  db.onerror=()=>reject(db.error)
  db.onsuccess=()=>{
   const tx=db.result.transaction('packs','readwrite')
   const req=fn(tx.objectStore('packs'))
   tx.oncomplete=()=>{db.result.close();resolve(req.result)}
   tx.onabort=()=>{db.result.close();reject(tx.error)}
  }
 })
}
export function Library({setPack}){
 const [rows,set]=useState([]),[open,show]=useState(false),[query,search]=useState(''),[only,filter]=useState(false),[error,warn]=useState(''),[busy,lock]=useState(false)
 async function refresh(){set(await store(s=>s.getAll()))}
 async function run(fn){
   warn('');lock(true)
   try{await fn();await refresh()}catch(e){warn(e.message)}finally{lock(false)}
 }
 async function pick(file,select){
   const pack=await readPack(file,select)
   const id=file.name+'-'+file.size+'-'+file.lastModified
   const item={id,file,title:pack.payload.name,...rows.find(x=>x.id===id)}
   if(select)item.used=Date.now()
   await store(s=>s.put(item))
   if(select){setPack(pack);show(false)}
 }
 return <><button type="button" onClick={()=>{show(true);run(async()=>{})}}>Библиотека SIQ</button>
 {open&&<Panel title="Библиотека на этом устройстве" close={()=>{show(false);set([])}}>
 <label>Добавить пак <input type="file" accept=".siq" disabled={busy} onChange={e=>{const file=e.target.files[0];if(file)run(()=>pick(file,false));e.target.value=''}}/></label>
 <section><input placeholder="Поиск по названию" value={query} onChange={e=>search(e.target.value)}/><button onClick={()=>filter(!only)}>{only?'Показать все':'★ Избранное'}</button></section>
 {error&&<article>{error}</article>}{busy&&'Читаем библиотеку…'}
 {rows.filter(x=>(!only||x.star)&&x.title.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>(b.used||0)-(a.used||0)).map(x=><section key={x.id}>
 <strong>{x.title}<br/><small>{(x.file.size/1048576).toFixed(1)} МБ {x.used?'· Выбран '+new Date(x.used).toLocaleDateString():''}</small></strong>
 <button onClick={()=>run(()=>store(s=>s.put({...x,star:!x.star})))}>{x.star?'★':'☆'}</button>
 <select aria-label="Оценка" value={x.rating||0} onChange={e=>{const rating=+e.target.value;run(()=>store(s=>s.put({...x,rating})))}}>{[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n?n+' / 5':'Оценка'}</option>)}</select>
 <button disabled={busy} onClick={()=>run(()=>pick(x.file,true))}>Выбрать</button>
 <button onClick={()=>{if(confirm('Удалить из библиотеки?'))run(()=>store(s=>s.delete(x.id)))}}>×</button></section>)}
 </Panel>}</>
}
