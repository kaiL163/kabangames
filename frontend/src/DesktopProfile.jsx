import React,{useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {useAccount} from './Account.jsx'
import {ThemeToggle} from './Theme.jsx'
import {useSiTheme} from './SiTiming.jsx'
import {presets,thumbnail,guestKey} from './SiPanel.jsx'

async function accountPortrait(avatar){
 const r=await fetch('/api/account/si-portrait',avatar===undefined?{cache:'no-store'}:{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({avatar})})
 if(!r.ok)throw Error('Не удалось синхронизировать аватарку. Проверь подключение.')
 return (await r.json()).avatar
}

function Camera(){
 const video=useRef(null),request=useRef(0)
 const [devices,list]=useState([]),[error,warn]=useState(''),[active,show]=useState(false)
 const [device,choose]=useState(localStorage.getItem('si-camera')||'')
 function stop(){
   request.current++
   const el=video.current
   el?.srcObject?.getTracks().forEach(t=>t.stop())
   if(el)el.srcObject=null
 }
 useEffect(()=>{const el=video.current;return ()=>{request.current++;el.srcObject?.getTracks().forEach(t=>t.stop())}},[])
 async function start(id){
   stop();show(false);warn('')
   const ticket=request.current
   try{
     const stream=await navigator.mediaDevices.getUserMedia({video:id?{deviceId:{exact:id}}:true,audio:false})
     if(ticket!==request.current){stream.getTracks().forEach(t=>t.stop());return}
     video.current.srcObject=stream
     show(true)
     const options=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput')
     if(ticket!==request.current)return
     list(options)
     const selected=options.find(d=>d.deviceId===id)||options.find(d=>d.label===device)
     if(!id&&selected&&stream.getVideoTracks()[0].label!==selected.label)return start(selected.deviceId)
     const name=stream.getVideoTracks()[0].label
     choose(name);localStorage.setItem('si-camera',name)
   }catch{if(ticket===request.current){stop();show(false);warn('Проверь доступ к камере в Windows и закрой другие приложения с видео.')}}
 }
 return <><h2>Камера</h2><p>Проверка без звука. В комнате трансляция включается отдельно.</p>
 <video style={{width:'100%',borderRadius:14}} hidden={!active} ref={video} muted autoPlay playsInline/>
 {!!devices.length&&<select aria-label="Камера" value={devices.find(d=>d.label===device)?.deviceId||''} onChange={e=>start(e.target.value)}>{devices.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select>}
 <button onClick={()=>active?(stop(),show(false)):start('')}>{active?'Выключить камеру':'Проверить камеру'}</button>
 {device&&<button onClick={()=>{stop();show(false);list([]);choose('');localStorage.removeItem('si-camera')}}>По умолчанию</button>}
 <p role="status">{error}</p></>
}

function PortraitPicker({account}){
 const [avatar,set]=useState(account?'':localStorage.getItem(guestKey)||'si-0')
 const [busy,lock]=useState(!!account),[message,notify]=useState('')
 useEffect(()=>{
   let active=true
   if(account)accountPortrait().then(a=>{if(active)set(a)}).catch(e=>{if(active)notify(e.message)}).finally(()=>{if(active)lock(false)})
   return ()=>{active=false}
 },[account])
 async function change(value){
   if(!value)return
   lock(true);notify('')
   try{
     const data=typeof value==='string'?value:await thumbnail(value)
     if(account)await accountPortrait(data)
     else localStorage.setItem(guestKey,data)
     set(data);notify(account?'Сохранено в аккаунте SiGame':'Сохранено на этом ПК')
   }catch(e){notify(e.message)}finally{lock(false)}
 }
 return <><h2>Аватарка SiGame</h2>
 <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8}}>
 {presets.map((name,i)=><button disabled={busy} key={name} title={name} aria-label={name} aria-pressed={avatar==='si-'+i} onClick={()=>change('si-'+i)}
 style={{aspectRatio:'1',backgroundImage:'url(/images/si-portraits.png)',backgroundSize:'300% 200%',backgroundPosition:(i%3)*50+'% '+Math.floor(i/3)*100+'%',outline:avatar==='si-'+i?'4px solid #ec9945':'none'}}/>)}</div>
 {avatar?.startsWith('data:image/jpeg;')&&<img src={avatar} alt="Моя аватарка" width="100"/>}
 <label>Своё фото<input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>change(e.target.files[0])}/></label>
 <small role="status">{message}</small></>
}

export default function DesktopProfile(){
 const {profile,loading}=useAccount()
 const {theme,setTheme}=useSiTheme()
 const [name,edit]=useState(localStorage.getItem('si-local-name')||'')
 return <main className="desk-profile">
 <style>{`
 .desk-profile{position:fixed;inset:0;overflow:auto;background:#18392f;color:#18392f;padding:3vh 5vw;font:600 16px system-ui}
 .desk-profile section,.desk-profile nav{max-width:970px;background:#f8efd9;border-radius:18px;padding:22px;margin:0 auto 15px}
 .desk-profile nav{display:flex;align-items:center;gap:14px}
 .desk-profile nav strong{flex:1}
 .desk-profile section{display:grid;grid-template-columns:1fr 1fr;gap:30px}
 .desk-profile article{display:grid;gap:14px;align-content:start;min-width:0}
 .desk-profile :is(button,input,select,a){font:inherit;border:2px solid #537960;border-radius:10px;padding:10px;background:#18392f;color:#f8efd9;text-decoration:none;cursor:pointer}
 .desk-profile :is(input,select){display:block;width:100%;margin-top:5px}
 .desk-profile :is(h2,p){color:inherit;margin:0}
 [data-theme=dark] .desk-profile{background:#0b1420;color:#e5f1fb}
 [data-theme=dark] .desk-profile :is(section,nav){background:#152536}
 [data-theme=dark] .desk-profile :is(button,input,select,a){background-color:#28465e;border-color:#416986}
 `}</style>
 <nav><Link to="/">← Меню</Link><strong>{profile?profile.nickname:'Локальный профиль'}</strong><ThemeToggle/><Link to={profile?'/profile':'/account/login'}>{profile?'Аккаунт сайта':'Войти на сайт'}</Link></nav>
 <section><article>{!profile&&<label>Ник на этом ПК<input maxLength={20} value={name} placeholder="Гость" onChange={e=>{edit(e.target.value);localStorage.setItem('si-local-name',e.target.value.trim())}}/></label>}
 {loading?'Проверяем аккаунт…':<PortraitPicker account={!!profile} key={profile?.username||'guest'}/>}</article>
 <article><label>Оформление игры<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="site">Как в меню</option><option value="classic">Классика</option><option value="blue">Индиго</option><option value="night">Ночь</option></select></label><Camera/></article></section>
 </main>
}
