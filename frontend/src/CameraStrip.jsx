import {Media,Live,Controls} from './RoomMedia.jsx'
import {PlayerName} from './RoomPeople.jsx'
import React, {createContext, useContext, useEffect, useRef, useState} from 'react'

export const CameraContext = createContext(null)

function useDesktop() {
 const [desktop,setDesktop]=useState(()=>window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches)
 useEffect(()=>{const query=window.matchMedia('(min-width: 1024px) and (pointer: fine)');const update=()=>setDesktop(query.matches);query.addEventListener('change',update);return()=>query.removeEventListener('change',update)},[])
 return desktop
}
export function AllCamerasButton(){
 const desktop=useDesktop()
 const {video}=useContext(CameraContext)
 if(!desktop||!video||import.meta.env.MODE==='desktop')return null
 return <button type="button" className="all-cameras-button" onClick={()=>{window.open(`/?cameras=${encodeURIComponent(video.code)}`,`kaban-cameras-${video.code}`,'popup=yes,width=1060,height=740,resizable=yes,scrollbars=yes')}}>Все камеры в окно ↗</button>
}

export function CameraTile({stream,name}){
 const {streams}=useContext(Media)
 const ref=useRef(null)
 const src=streams[stream]
 return <div ref={ref} className="player-camera" style={{height:'100%',position:'relative',overflow:'hidden'}}>
 {src?<Live stream={src}/>:<span>…</span>}
 <button type="button" aria-label={'Увеличить камеру: '+name} style={{position:'absolute',right:2,bottom:2,padding:3,width:'auto'}} onClick={()=>document.fullscreenElement?document.exitFullscreen():ref.current.requestFullscreen()}>⛶</button>
 </div>
}
export function CameraPlayers() {
 const {hostCamera,hostName,players,video} = useContext(CameraContext)
 const [open,setOpen] = useState(()=>sessionStorage.getItem('kaban-cameras-open')==='true')
 if (!video) return null
 function toggle(){const next=!open;setOpen(next);sessionStorage.setItem('kaban-cameras-open',String(next))}
 return <section className="game-camera-section" aria-label="Камеры игроков"><button className="game-camera-toggle" onClick={toggle} aria-expanded={open} aria-controls="game-camera-list"><span>Камеры игроков · {players.length+1}</span><span>{open?'Свернуть ↑':'Показать ↓'}</span></button><AllCamerasButton/><div id="game-camera-list" className="game-cameras" hidden={!open}>{open&&[{camera_id:hostCamera,name:hostName},...players].map(player=><div className="game-camera-item" key={player.camera_id}><CameraTile stream={player.camera_id} name={player.name}/><PlayerName name={player.name}/></div>)}</div></section>
}

export default function CameraStrip({inline=false}){
 const {video,myCamera,enabled}=useContext(CameraContext)
 const {mic,streams}=useContext(Media)
 const [open,show]=useState(false)
 if(!video||!myCamera)return null
 return <aside className="camera-publisher camera-tools" style={{height:'auto',maxHeight:'65vh',overflowY:'auto',padding:8}}>
 {!inline&&<button type="button" onClick={()=>show(!open)}>Связь {mic?'🎙':''} {enabled?'📹':''} {open?'×':'▴'}</button>}
 {(inline||open)&&<><Controls/>{enabled&&<div style={{maxHeight:145,overflow:"hidden"}}><Live stream={streams[myCamera]}/></div>}<AllCamerasButton/></>}
 </aside>
}
