import React,{useEffect,useRef,useState} from 'react'
import {MusicalNoteIcon,SpeakerWaveIcon} from '@heroicons/react/24/solid'
import {clipState,serverNow,setVolume,useVolume} from './siMedia'

export function Clip({type,src,clip,name,before,lengths,answer,onError}){
  const node=useRef(null)
  const latest=useRef({})
  latest.current={clip,before}
  const [muted,mute]=useState(false)
  const volume=useVolume()
  useEffect(()=>{node.current.volume=volume},[volume])
  useEffect(()=>{
    let timer,moved=-Infinity,alive=true
    const el=node.current
    function play(){
      el.play().catch(e=>{
        if(!alive||e.name!=='NotAllowedError')return
        // The browser allows sound only after a click on the page.
        if(!el.muted){el.muted=true;mute(true);play()}
      })
    }
    function tick(){
      let wait=250
      if(el.readyState>=1){
        const {clip,before}=latest.current
        const length=Number.isFinite(el.duration)?el.duration:Infinity
        const state=clipState(clip,before.map(key=>lengths.get(key)),length,serverNow())
        wait=state.wait
        const far=state.target!=null&&Math.abs(el.currentTime-state.target)>(el.paused?.05:.3)
        const now=performance.now()
        // Seeking too often only makes a slow device stutter.
        if(far&&!el.seeking&&(el.paused||now-moved>2000)){el.currentTime=state.target;moved=now}
        if(state.run&&el.paused)play()
        else if(!state.run&&!el.paused)el.pause()
      }
      timer=setTimeout(tick,wait)
    }
    tick()
    return ()=>{alive=false;clearTimeout(timer);el.pause()}
  },[src])
  useEffect(()=>{
    if(!muted)return
    // iPhones allow sound only for a player that was started by the tap itself. The clock corrects it right after.
    const unmute=()=>{
      node.current.muted=false
      node.current.play().catch(()=>{})
      mute(false)
    }
    window.addEventListener('click',unmute)
    window.addEventListener('keydown',unmute)
    return ()=>{window.removeEventListener('click',unmute);window.removeEventListener('keydown',unmute)}
  },[muted])
  const props={ref:node,src,preload:'auto','data-answer':answer||undefined,
    onLoadedMetadata:e=>lengths.set(name,Number.isFinite(e.target.duration)?e.target.duration:0),
    onError:()=>{lengths.set(name,0);onError()}}
  return <span className={'si-clip '+type}>
    {type==='audio'?<><audio {...props}/><MusicalNoteIcon aria-label="Звук"/></>:<video {...props} playsInline disablePictureInPicture/>}
    {muted&&<em>Нажми, чтобы включить звук</em>}
  </span>
}

export function Volume(){
  const volume=useVolume()
  return <label className="si-volume" title="Громкость"><SpeakerWaveIcon aria-hidden="true"/>
    <input type="range" min="0" max="1" step="0.05" value={volume} aria-label="Громкость" onChange={e=>setVolume(Number(e.target.value))}
      onPointerUp={e=>e.currentTarget.blur()}/></label>
}
