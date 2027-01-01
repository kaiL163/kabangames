import React,{useEffect,useState} from 'react'
import './winter.css'

const start=Date.parse('2027-01-01T00:00:00+04:00')
const end=Date.parse('2027-02-01T00:00:00+04:00')
export function useWinter(){
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    if(now>=end)return
    const id=setTimeout(()=>setNow(Date.now()),Math.min(86400000,(now<start?start:end)-now))
    return ()=>clearTimeout(id)
  },[now])
  return now>=start&&now<end
}

export function Garland(){
  return <div className="winter-wire" aria-hidden="true">
    {Array.from({length:18},(_,i)=><svg key={i} viewBox="0 0 128 40">
      <path d="M-1 1Q64 29 129 1" stroke="#958677" strokeWidth="1.5" fill="none"/>
      {[28,64,100].map((x,j)=><g key={x} transform={'translate('+x+' '+(j===1?15:10)+') rotate('+[15,0,-15][j]+')'}>
        <rect x="-4" y="0" width="8" height="7" rx="2" fill="#b5a789"/>
        <ellipse cy="12" rx="4.6" ry="7" fill="#ffe2a0"/>
        <ellipse cy="12" rx="2" ry="5" fill="#fffbed"/>
      </g>)}
    </svg>)}
  </div>
}
