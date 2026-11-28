import React,{useEffect,useState} from 'react'

const KEY='kaban-theme'
const META={light:'#151522',dark:'#111218'}

function current(){return document.documentElement.dataset.theme==='dark'?'dark':'light'}

export function applyTheme(theme){
 const root=document.documentElement
 // Without this, buttons with colour transitions fade from the old theme and flash light borders.
 root.classList.add('theme-switching')
 requestAnimationFrame(()=>requestAnimationFrame(()=>root.classList.remove('theme-switching')))
 if(theme==='dark')root.dataset.theme='dark'
 else delete root.dataset.theme
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',META[theme])
 try{localStorage.setItem(KEY,theme)}catch{}
 window.dispatchEvent(new CustomEvent('kaban-theme',{detail:theme}))
}

export function useTheme(){
 const [theme,setTheme]=useState(current)
 useEffect(()=>{
  const sync=()=>setTheme(current())
  const storage=event=>{if(event.key===KEY){if(event.newValue==='dark')document.documentElement.dataset.theme='dark';else delete document.documentElement.dataset.theme;sync()}}
  window.addEventListener('kaban-theme',sync);window.addEventListener('storage',storage)
  return()=>{window.removeEventListener('kaban-theme',sync);window.removeEventListener('storage',storage)}
 },[])
 return [theme,()=>applyTheme(theme==='dark'?'light':'dark')]
}

export function ThemeToggle({className=''}){
 const [theme,toggle]=useTheme()
 const dark=theme==='dark'
 return <button type="button" className={`theme-toggle ${className}`} onClick={toggle} aria-pressed={dark} aria-label={dark?'Включить светлую тему':'Включить тёмную тему'} title={dark?'Светлая тема':'Тёмная тема'}>
  <span aria-hidden="true">{dark?'☀':'☾'}</span>
 </button>
}
