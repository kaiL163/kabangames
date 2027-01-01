import React,{createContext,useContext,useEffect,useRef,useState} from 'react'
import {CameraContext} from './CameraStrip.jsx'
export const Media=createContext(null)
export function Live({stream,audio=false,volume=1}){
 const ref=useRef(null)
 const [blocked,set]=useState(false)
 useEffect(()=>{
   const el=ref.current
   el.srcObject=stream
   if(stream)el.play().catch(()=>{if(audio)set(true)})
   return ()=>{el.srcObject=null}
 },[stream])
 useEffect(()=>{ref.current.volume=volume},[volume])
 return audio?<><audio autoPlay ref={ref}/>{blocked&&<button style={{position:'fixed',bottom:10,right:10,zIndex:9999}} onClick={()=>ref.current.play().then(()=>set(false))}>Включить звук</button>}</>:<video ref={ref} muted playsInline autoPlay style={{width:'100%',height:'100%',objectFit:'cover'}}/>
}
export function RoomMedia({room,viewer=false,children}){
 const cam=useContext(CameraContext)
 const local=useRef(null),connections=useRef(new Map())
 if(!local.current)local.current=new MediaStream()
 const [streams,render]=useState({}),[error,warn]=useState(''),[network,status]=useState('')
 const [volume,adjust]=useState({}),[pending,lock]=useState(false)
 const [ptt,toggle]=useState(()=>localStorage.getItem('si-ptt')==='1')
 const alive=useRef(null)
 const mic=local.current.getAudioTracks()[0]
 useEffect(()=>{
   if(!mic)return
   mic.enabled=!ptt
   if(!ptt)return
   function press(e){if(e.code==='KeyV'&&!e.target.closest?.('input,textarea,[contenteditable=true]'))mic.enabled=true}
   function release(e){if(e.type==='blur'||e.code==='KeyV')mic.enabled=false}
   window.addEventListener('keydown',press);window.addEventListener('keyup',release);window.addEventListener('blur',release)
   return ()=>{window.removeEventListener('keydown',press);window.removeEventListener('keyup',release);window.removeEventListener('blur',release)}
 },[mic,ptt])
 function update(){
   const next={[cam.myCamera]:new MediaStream(local.current.getTracks())}
   for(const p of connections.current.values())if(!p.viewer)next[p.camera]=p.stream
   render(next)
 }
 async function switchTrack(kind,device){
   const generation=alive.current
   const old=local.current.getTracks().find(t=>t.kind===kind)
   warn('');lock(true)
   try{
     let track
     if(!old||device){
       const constraints=kind==='video'?{width:{ideal:480},height:{ideal:360},frameRate:{ideal:18}}:{echoCancellation:true,noiseSuppression:true}
       const name=localStorage.getItem('si-camera')
       if(!device&&kind==='video'&&name)device=(await navigator.mediaDevices.enumerateDevices()).find(d=>d.kind==='videoinput'&&d.label===name)?.deviceId
       if(device)constraints.deviceId={exact:device}
       track=(await navigator.mediaDevices.getUserMedia({[kind]:constraints})).getTracks()[0]
       if(!generation||generation!==alive.current){track.stop();return}
       if(kind==='audio'&&ptt)track.enabled=false
       track.onended=()=>{if(local.current.getTracks().includes(track))switchTrack(kind)}
     }
     if(old){local.current.removeTrack(old);old.stop()}
     if(track)local.current.addTrack(track)
     if(kind==='video'){
       cam.setEnabled(!!track)
       if(track&&device)localStorage.setItem('si-camera',track.label)
     }
     for(const p of connections.current.values())p[kind]?.sender.replaceTrack(track||null).catch(()=>p.pc.close())
     update()
   }catch{warn('Нет доступа к устройству. Проверь разрешения и занятость камеры или микрофона.')}
   finally{lock(false)}
 }
 useEffect(()=>{
   if(!room||!cam.video||!cam.myCamera)return
   render({});status('');warn('')
   alive.current={}
   const peers=connections.current,session=crypto.randomUUID(),queue=[]
   let stopped=false,timer,controller,relays=[]
   function drop(id){peers.get(id)?.pc.close();peers.delete(id)}
   function connect(info){
     const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},...relays]})
     const p={...info,pc,started:Date.now(),stream:new MediaStream(),ice:[]}
     peers.set(info.id,p)
     if(session<info.id)for(const kind of ['audio','video']){
       p[kind]=pc.addTransceiver(kind,{direction:'sendrecv'})
       const track=local.current.getTracks().find(t=>t.kind===kind)
       if(track)p[kind].sender.replaceTrack(track)
     }
     p.send=(kind,data)=>{if(!stopped&&peers.get(info.id)===p)queue.push({to:info.id,kind,data:JSON.stringify(data)})}
     pc.onicecandidate=e=>{if(e.candidate)p.send('ice',e.candidate)}
     pc.ontrack=e=>{p.stream.addTrack(e.track);update()}
     pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')status('Связь прервалась. Переподключение…')}
     return p
   }
   async function offer(p){
     await p.pc.setLocalDescription(await p.pc.createOffer())
     p.send('offer',p.pc.localDescription)
   }
   async function poll(){
     controller=new AbortController()
     const timeout=setTimeout(()=>controller.abort(),6000)
     try{
       const events=queue.splice(0,64)
       const res=await fetch('/api/rtc',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
        body:JSON.stringify({code:room.code,token:room.token,session,events,viewer,video:!!local.current.getVideoTracks().length,mic:!!local.current.getAudioTracks().length})})
       if([403,404].includes(res.status)){
         alive.current=null
         stopped=true
         for(const id of peers.keys())drop(id)
         local.current.getTracks().forEach(t=>{t.stop();local.current.removeTrack(t)})
         render({})
         status('Комната закрыта')
         return
       }
       if(!res.ok)throw Error()
       const data=await res.json()
       relays=data.iceServers||[]
       if(stopped)return
       status('')
       for(const [id,p] of peers)if(!data.peers.some(x=>x.id===id)||['failed','closed'].includes(p.pc.connectionState)||(p.pc.connectionState!=='connected'&&Date.now()-p.started>20000)){drop(id);update()}
       for(const info of data.peers){
         if(!peers.has(info.id)&&session<info.id)await offer(connect(info))
       }
       for(const msg of data.messages){
         const info=data.peers.find(x=>x.id===msg.sender)
         if(!info||stopped)continue
         let p=peers.get(info.id)
         if(msg.kind==='offer'&&session>info.id&&p?.pc.remoteDescription){drop(info.id);p=null}
         if(!p&&session>info.id)p=connect(info)
         if(!p)continue
         const value=JSON.parse(msg.data)
         if(msg.kind==='ice'){
           if(p.pc.remoteDescription)await p.pc.addIceCandidate(value)
           else p.ice.push(value)
         }else if((msg.kind==='offer')===(session>info.id)){
           await p.pc.setRemoteDescription(value)
           if(msg.kind==='offer'){
             for(const tr of p.pc.getTransceivers()){
               const kind=tr.receiver.track.kind
               p[kind]=tr
               tr.direction='sendrecv'
               await tr.sender.replaceTrack(local.current.getTracks().find(t=>t.kind===kind)||null)
             }
             await p.pc.setLocalDescription(await p.pc.createAnswer())
             p.send('answer',p.pc.localDescription)
           }
           for(const c of p.ice.splice(0))await p.pc.addIceCandidate(c)
         }
       }
     }catch{if(!stopped){status('Восстанавливаем связь…');for(const id of peers.keys())drop(id);queue.length=0;update()}}
     finally{clearTimeout(timeout);if(!stopped)timer=setTimeout(poll,queue.length?90:1300)}
   }
   poll()
   return ()=>{stopped=true;alive.current=null;clearTimeout(timer);controller?.abort();for(const id of peers.keys())drop(id)
     local.current.getTracks().forEach(t=>{t.stop();local.current.removeTrack(t)})}
 },[room?.code,room?.token,cam.myCamera,!!cam.video])
 const others=Object.entries(streams).filter(([id])=>id!==cam.myCamera)
 return <Media.Provider value={{streams,switchTrack,mic,pending,ptt,toggle,error:error||network,others,volume,adjust}}>
 {children}
 {!viewer&&others.map(([id,s])=><Live key={id} stream={s} audio volume={volume[id]??1}/>)}
 </Media.Provider>
}
export function Controls(){
 const cam=useContext(CameraContext)
 const {switchTrack,mic,pending,ptt,toggle,error,others,volume,adjust}=useContext(Media)
 const [devices,set]=useState([])
 useEffect(()=>{if(cam.enabled||mic)navigator.mediaDevices?.enumerateDevices().then(set).catch(()=>{})},[cam.enabled,mic])
 return <div style={{display:'grid',gap:6,minWidth:0}}>
 {['audio','video'].map(kind=>{
   const active=kind==='audio'?!!mic:cam.enabled
   const inputs=devices.filter(d=>d.kind===kind+'input')
   return <React.Fragment key={kind}><button type="button" disabled={pending} aria-pressed={active} onClick={()=>switchTrack(kind)}>{kind==='audio'?'Микрофон':'Камера'} · {active?'Вкл':'Выкл'}</button>
   {active&&inputs.length>1&&<select style={{maxWidth:'100%'}} value="" onChange={e=>switchTrack(kind,e.target.value)}><option value="" disabled>Сменить устройство</option>{inputs.map(d=><option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select>}</React.Fragment>
 })}
 {mic&&<label><input type="checkbox" checked={ptt} onChange={()=>{toggle(!ptt);localStorage.setItem('si-ptt',ptt?'0':'1')}}/>Говорить по V</label>}
 {others.map(([id])=><label key={id}>{cam.hostCamera===id?cam.hostName:cam.players.find(p=>p.camera_id===id)?.name}<input type="range" min="0" max="1" step=".05" value={volume[id]??1} onChange={e=>adjust({...volume,[id]:+e.target.value})}/></label>)}
 {error&&<small role="alert">{error}</small>}
 </div>
}
