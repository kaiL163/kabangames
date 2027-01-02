import {useTheme} from './Theme.jsx'
import React,{useEffect,useMemo,useState} from 'react'

const defaults={buzz:'Space',pass:'KeyP'}
const keyStore='kaban-sigame-keys'
const names={Space:'Пробел',Enter:'Enter',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'}
const allowed=/^(Space|Enter|Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Up|Down|Left|Right))$/
export const keyName=code=>names[code]||code.replace(/^(Key|Digit)/,'')

function readKeys(){
  try{
    const keys=JSON.parse(localStorage.getItem(keyStore))
    if(keys&&allowed.test(keys.buzz)&&allowed.test(keys.pass)&&keys.buzz!==keys.pass)return keys
  }catch{}
  return defaults
}

// Interpolate between server snapshots. Never use the device wall clock.
export function useGameClock(g,me){
  const received=useMemo(()=>performance.now(),[g])
  const [tick,setTick]=useState(0)
  const running=!g.paused&&(g.remainingMs>0||g.scores.some(p=>p.stunMs>0))
  useEffect(()=>{
    if(!running)return
    const id=setInterval(()=>setTick(performance.now()),60)
    return ()=>clearInterval(id)
  },[running])
  const elapsed=g.paused?0:Math.max(0,tick-received)
  const remaining=Math.max(0,g.remainingMs-(g.drawing?0:elapsed))
  const reading=g.reading
  const stun=p=>Math.max(0,(p?.stunMs||0)-elapsed)
  return {remaining,reading,stun,mine:stun(me)}
}

export function TimeBar({g,clock}){
  if(g.reading||!g.durationMs)return null
  const label=({auction:'Ставка',bet:'Ставка',remove:'Удаление темы',cost:'Стоимость',give:'Передача',result:'Правильный ответ'})[g.phase]??(g.phase==='board'?'Выбор вопроса':g.phase==='write'?(g.options||g.mode==='point'?'Выбор ответа':'Запись ответа'):g.phase==='judge'?(g.options||g.mode==='point'?'Выбор ответа':g.deciding?'Решение ведущего':g.written?'Письменный ответ':'Устный ответ'):'Можно отвечать')
  const duration=g.durationMs
  const ms=clock.remaining
  const percent=Math.max(0,Math.min(100,100*ms/duration))
  return <div className={'si-timer '+g.phase} role="progressbar"
    aria-label={label} aria-valuenow={Math.ceil(percent)} aria-valuemin={0} aria-valuemax={100}>
    <strong>{g.paused?'Пауза':label}</strong>
    <div><i key={label} style={{transform:'scaleX('+(percent/100)+')'}}/></div>
    <b>{Math.ceil(ms/1000)} с</b>
  </div>
}

export function useBindings(g,clock,send,busy,tab){
  const [keys,setKeys]=useState(readKeys)
  const [capture,record]=useState(null)
  const [warning,warn]=useState('')
  const ready=g.eligibleBuzz&&!g.paused&&!busy&&!clock.mine&&(clock.remaining>0)
  function press(action){
    if(!ready||action==='pass'&&clock.reading)return
    send(action,clock.reading?'early':'')
  }
  useEffect(()=>{
    if(tab!=='settings'){record(null);warn('')}
  },[tab])
  useEffect(()=>{
    function onKey(e){
      if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
      if(e.target.closest?.('input,textarea,select,[contenteditable=true],[role=dialog],audio,video')||document.querySelector('[role=dialog],dialog[open]'))return
      if(capture){
        if(e.code==='Escape'||e.code==='Tab'){record(null);warn('');return}
        e.preventDefault()
        if(e.repeat)return
        if(!allowed.test(e.code)){warn('Выбери букву, цифру, стрелку, Enter или пробел');return}
        if(keys[capture==='buzz'?'pass':'buzz']===e.code){warn('Эта клавиша уже занята');return}
        const next={...keys,[capture]:e.code}
        setKeys(next)
        try{localStorage.setItem(keyStore,JSON.stringify(next))}catch{}
        warn('')
        record(null)
        return
      }
      if(g.phase!=='buzz'||!g.eligibleBuzz||g.paused||tab==='settings'||document.querySelector('.si-expanded .si-hide')?.offsetWidth)return
      const action=e.code===keys.buzz?'buzz':e.code===keys.pass?'pass':null
      if(!action){
        if(e.target.closest?.('.si-bar button')&&['Space','Enter'].includes(e.code))e.preventDefault()
        return
      }
      if(e.target.closest?.('button:focus-visible')&&e.code==='Enter'&&!e.target.closest('.si-bar'))return
      e.preventDefault()
      if(!e.repeat)press(action)
    }
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  })
  return {keys,capture,record,warning,press,ready}
}

const times=[5,6,7,8,9,10,15,20,25,30,45,60,90,120]
const fields=[
  ['choice','Выбор вопроса',times],
  ['think','Раздумье',[0,1,2,3,4,...times]],
  ['answer','Нажатие кнопки',[3,4,...times]],
  ['oral','Ответ после кнопки',times],
  ['verdict','Решение',[...times,180,240,300]],
  ['special','Спецвопрос',times],
  ['write','Для всех',times],
  ['interval','Интервал',[0,100,200,300,400,500,750,1000]],
  ['give','Передача',times],
  ['remove','Удаление темы',times],
  ['bet','Ставка',times],
  ['reveal','Показ ответа',[1,2,3,4,5,10,15,20]],
  ['penalty','Фальстарт',[1,2,3,4,5,6,7,8,9,10]]
]

export function useSiTheme(){
  const [site]=useTheme()
  const [choices,setChoices]=useState(()=>{
    try{
      return {light:localStorage.getItem('si-theme-light')||'site',dark:localStorage.getItem('si-theme-dark')||'site'}
    }catch{return {}}
  })
  const theme=choices[site]||'site'
  const palette=theme==='site'?(site==='dark'?'night':'classic'):theme
  function setTheme(value){
    setChoices(prev=>({...prev,[site]:value}))
    try{localStorage.setItem('si-theme-'+site,value)}catch{}
  }
  return {theme,palette,setTheme}
}

export function TimingSettings({g,bindings,send,busy,theme,setTheme}){
  const {keys,capture,record,warning}=bindings
  return <section className="si-timing-settings">
    <label>Тема<select value={theme} onChange={e=>setTheme(e.target.value)}>
      <option value="site">Как на сайте</option><option value="classic">Классика</option><option value="blue">Индиго</option><option value="night">Ночь</option>
    </select></label>
    <label>Режим<select value={g.timers.written} disabled={busy||!(g.isOwner||g.isPresenter)} onChange={e=>send('timer','written:'+e.target.value)}>
      <option value="0">Устный</option><option value="1">Письменный</option>
    </select></label>
    <h3>Клавиши</h3>
    {['buzz','pass'].map(action=><div key={action}>
      {action==='buzz'?'Ответить':'Пас'}
      <button aria-pressed={capture===action} onBlur={()=>record(null)} onClick={()=>record(capture===action?null:action)}>
        {capture===action?'Нажми клавишу':keyName(keys[action])}
      </button>
    </div>)}
    {capture&&<small>{warning||'Esc — отмена'}</small>}
    <h3>Таймеры</h3>
    {fields.filter(([name])=>name in g.timers).map(([name,label,values])=><label key={name}>{label}
      <select aria-label={label} value={g.timers[name]} disabled={busy||!(g.isOwner||g.isPresenter)}
        onChange={e=>send('timer',name+':'+e.target.value)}>
        {[...new Set([...values,g.timers[name]])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} {name==='interval'?'мс':'с'}</option>)}
      </select>
    </label>)}
    <label>Время из пака<input type="checkbox" checked={!!g.timers.respect_pack} disabled={busy||!(g.isOwner||g.isPresenter)}
      onChange={e=>send('timer','respect_pack:'+Number(e.target.checked))}/></label>
    <small>Время из пака заменяет «Раздумье» и время на ответ. Длительность чтения и приёма ответов меняется со следующего вопроса. Если время выбора истекло, вопрос выбирается случайно.</small>
  </section>
}
