import React,{useState} from 'react'
import {useChatScroll} from './chatScroll.js'

const PHASE={dev:'ЭТАП 1 · РАЗВИТИЕ',talk:'ЭТАП 2 · ПЕРЕГОВОРЫ',review:'ЭТАП 3 · СТАТИСТИКА',finished:'ПАРТИЯ ЗАВЕРШЕНА'}
const RESULT={destroyed:'город уничтожен',shield:'щит сбит, город цел',miss:'город уже был разрушен'}
const CITY_NAMES=['Столица','Промышленный город','Курорт']
const signed=n=>n>0?`+${n}`:String(n)

function WorldVoice({channels,name}){
 const [active,setActive]=useState(null)
 const channel=channels.find(c=>c.id===active)
 const params=channel?new URLSearchParams({room:channel.room,password:channel.password,label:name||'Участник переговоров',videodevice:'0',audiodevice:channel.listen_only?'0':'1',webcam:'',autostart:''}):null
 return <section className="tt-panel"><h2>Голосовая связь</h2><p className="tt-muted">Подключение через VDO.Ninja. Камера отключена. Для микрофона нужны HTTPS и разрешение браузера. Используй наушники.</p><div className="tt-actions">{channels.map(c=><button key={c.id} className={active===c.id?'accent':'secondary'} onClick={()=>setActive(c.id)}>{c.listen_only?'Слушать: ':''}{c.label}</button>)}{active&&<button className="secondary" onClick={()=>setActive(null)}>Отключиться</button>}</div>{channel&&<iframe className="tt-voice-frame" key={channel.id} title={`Голос: ${channel.label}`} src={`https://vdo.ninja/#${params}`} allow={channel.listen_only?'autoplay':'microphone; autoplay'} referrerPolicy="no-referrer"/>}</section>
}

/** World ecology by round: one line, 0–100 %, the current point labelled. */
export function EcoChart({series,start}){
 const W=640,H=240,L=44,R=20,T=20,B=34,rounds=Math.max(5,...series.map(p=>p.round))
 const x=r=>L+(W-L-R)*r/rounds,y=v=>T+(H-T-B)*(1-v/100)
 const [hover,setHover]=useState(null)
 const last=series.at(-1),path=series.map((p,i)=>`${i?'L':'M'}${x(p.round)},${y(p.eco)}`).join(' ')
 const shown=hover??last
 return <figure className="wd-chart">
  <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Экология мира по раундам, сейчас ${last.eco}%`} onMouseLeave={()=>setHover(null)}>
   {[0,25,50,75,100].map(v=><g key={v}><line className="wd-grid" x1={L} x2={W-R} y1={y(v)} y2={y(v)}/><text className="wd-axis" x={L-8} y={y(v)+4} textAnchor="end">{v}%</text></g>)}
   {Array.from({length:rounds+1},(_,r)=><text key={r} className="wd-axis" x={x(r)} y={H-10} textAnchor="middle">{r?`Р${r}`:'Старт'}</text>)}
   <line className="wd-start" x1={L} x2={W-R} y1={y(start)} y2={y(start)}/>
   <path className="wd-area" d={`${path} L${x(last.round)},${y(0)} L${x(series[0].round)},${y(0)} Z`}/>
   <path className="wd-line" d={path}/>
   {series.map(p=><g key={p.round} onMouseEnter={()=>setHover(p)} onFocus={()=>setHover(p)} tabIndex={0}>
    <circle className="wd-hit" cx={x(p.round)} cy={y(p.eco)} r="18"/>
    <circle className={`wd-dot ${p===shown?'on':''}`} cx={x(p.round)} cy={y(p.eco)} r={p===shown?7:5}/>
   </g>)}
   <text className="wd-value" x={Math.min(x(shown.round),W-R-40)} y={Math.max(y(shown.eco)-14,14)} textAnchor="middle">{shown.eco}%</text>
  </svg>
  <figcaption>{shown.round?`Раунд ${shown.round}`:'Начало партии'}{shown.live?' · идёт сейчас':''}: <b>{shown.eco}%</b> · пунктир — стартовые {start}%</figcaption>
 </figure>
}

/** Each country's share in the world ecology change: right — improved, left — harmed. */
function EcoShares({shares}){
 const max=Math.max(1,...shares.map(s=>Math.abs(s.eco)))
 return <div className="wd-shares">{shares.map((s,i)=><div key={s.id} style={{'--i':i}}>
  <span className="wd-share-name">{s.name}</span>
  <span className="wd-share-track"><i className={s.eco<0?'bad':'good'} style={{'--w':Math.abs(s.eco)/max}}/></span>
  <b>{signed(s.eco)}%</b>
  <small>{s.harm_pct?`${s.harm_pct}% всего вреда`:''}{s.harm_pct&&s.care_pct?' · ':''}{s.care_pct?`${s.care_pct}% всей заботы`:''}{!s.harm_pct&&!s.care_pct?'не влияла':''}</small>
 </div>)}</div>
}

function EcoScreen({data}){
 const change=data.eco-data.eco_start
 return <div className="wd-screen">
  <div className="wd-hero theme-keep"><span>ЭКОЛОГИЯ МИРА</span><strong className={data.eco<50?'bad':''}>{data.eco}%</strong><small>{change===0?'Без изменений с начала партии':`${signed(change)}% с начала партии`}</small></div>
  <EcoChart series={data.series} start={data.eco_start}/>
  <h3>Кто как повлиял на планету</h3><EcoShares shares={data.shares}/>
 </div>
}

function CitiesScreen({countries}){
 return <div className="wd-cities-screen">{countries.map((t,i)=><article key={t.id} style={{'--i':i}}><h3>{t.name}</h3><p>{t.alive} из {t.cities.length} городов</p>
  <div>{t.cities.map(c=><span key={c.id} className={c.destroyed?'destroyed':''}><b>{c.name}</b><small>{c.destroyed?'Разрушен':`Уровень ${c.level}`}</small><i style={{'--lvl':Math.min(c.level,6)/6}}/></span>)}</div></article>)}</div>
}

function GmReport({g,busy,act}){
 const s=g.stats,on=g.presented
 return <section className="tt-panel wd-report">
  <div className="wd-report-head"><div><span className="tt-eyebrow">ТОЛЬКО ДЛЯ ВЕДУЩЕГО · РАУНД {s.round}</span><h2>Полная статистика мира</h2></div>
   {g.can_report&&<div className="tt-actions">
    <button className={on==='eco'?'accent':''} disabled={busy} onClick={()=>act({action:'present',screen:on==='eco'?null:'eco'})}>{on==='eco'?'Экология на экранах ✓':'Показать статистику экологии'}</button>
    <button className={on==='cities'?'accent':''} disabled={busy} onClick={()=>act({action:'present',screen:on==='cities'?null:'cities'})}>{on==='cities'?'Города на экранах ✓':'Показать города'}</button>
    {on&&<button className="secondary" disabled={busy} onClick={()=>act({action:'present',screen:null})}>Скрыть у игроков</button>}
   </div>}</div>
  {g.can_report&&<p className="tt-muted">{on?'Игроки сейчас видят то, что отмечено зелёным.':'Игроки ждут: нажми кнопку, чтобы вывести статистику им на экран. Деньги, щиты и ракеты им не показываются.'}</p>}
  <EcoScreen data={s}/>
  <h3>Что стало со странами</h3>
  <div className="wd-table-wrap"><table className="wd-table"><thead><tr><th>Страна</th><th>Города</th><th>Уровни</th><th>Монеты</th><th>Доход</th><th>Экология</th><th>Ракеты</th><th>Ударов по ней</th></tr></thead>
   <tbody>{s.countries.map(t=><tr key={t.id} className={t.alive?'':'dead'}><td>{t.name}{t.sanction?' · санкции':''}</td><td>{t.alive} / {t.cities.length}</td><td>{t.levels}</td><td>{t.money}</td><td>+{t.income}</td><td>+{t.eco*10}%</td><td>{t.research?t.nukes:'нет технологии'}</td><td>{t.hits}</td></tr>)}</tbody></table></div>
  <div className="wd-events">
   <article><h3>💥 Удары этого раунда</h3>{s.attacks.length?s.attacks.map((a,i)=><p key={i}><b>{a.country_name}</b> → {a.target_name}, {a.city}: {RESULT[a.result]}</p>):<p className="tt-muted">Ударов не было.</p>}</article>
   <article><h3>🏗 Кто развил города</h3>{s.built.length?s.built.map((b,i)=><p key={i}><b>{b.country_name}</b>: {b.city} +{b.levels} ур.</p>):<p className="tt-muted">Никто не вкладывался в города.</p>}</article>
   <article><h3>📋 Другие решения</h3>{s.other.length?s.other.map((e,i)=><p key={i}><b>{e.country_name}</b>: {e.label}{e.target_name?` → ${e.target_name}`:''}{e.city?` · ${e.city}`:''}</p>):<p className="tt-muted">Ничего больше.</p>}</article>
  </div>
 </section>
}

function GmLive({g,busy,act}){
 const directory=g.directory||[],[country,setCountry]=useState(directory[0]?.id||''),[text,setText]=useState(''),[sent,setSent]=useState(0)
 const thread=g.messages.filter(m=>m.scope===country)
 const scroll=useChatScroll(`${country}:${thread.at(-1)?.id}`,sent)
 const label=id=>directory.find(t=>t.id===id)?.name||'Страна'
 return <>
  <div className="tt-country-grid">{g.countries.map(t=>{const d=directory.find(x=>x.id===t.id)
   return <article className={`tt-panel wd-live ${t.cities.every(c=>c.destroyed)?'is-dead':''}`} key={t.id}>
    <div className="wd-live-head"><h3>{t.name}</h3>{g.phase==='dev'&&<span className={t.done?'done':''}>{t.done?'готово ✓':'ходит…'}</span>}</div>
    <p className="tt-muted">{d?.players?.join(', ')||'Без игроков'}</p>
    <div className="tt-stats"><span><b>{t.money}</b> монет</span><span><b>+{t.eco*10}%</b> экология</span><span><b>{t.nukes}</b> ракет</span></div>
    <div className="wd-mini-cities">{t.cities.map(c=><span key={c.id} className={c.destroyed?'destroyed':''} title={c.destroyed?'Разрушен':`Уровень ${c.level}${c.shield?', под щитом':''}`}>{c.shield?'🛡':'▤'} {c.name.split(' ')[0]} · {c.destroyed?'✕':c.level}</span>)}</div>
    <p className="tt-muted">{t.research?`Ракетная технология с раунда ${t.research_round}.`:'Без ракетной технологии.'}{t.sanction?' Под санкциями.':''}</p>
    <button className={country===t.id?'accent':'secondary'} onClick={()=>setCountry(t.id)}>{country===t.id?'Ты в чате этой страны':'Подключиться к стране'}</button>
   </article>})}</div>
  {g.phase==='talk'&&<section className="tt-panel"><h2>Кто с кем ведёт переговоры</h2>{g.negotiations.length?g.negotiations.map(n=><p key={n.id} className="wd-talk"><b>{label(n.a)}</b> ⇄ <b>{label(n.b)}</b> <span>{n.accepted?'идут лично':'ждут согласия'}</span></p>):<p className="tt-muted">Пока никто не пригласил другую страну.</p>}</section>}
  {country&&g.phase!=='finished'&&<section className="tt-panel"><h2>Чат страны: {label(country)}</h2><p className="tt-muted">Ты видишь командный чат этой страны и можешь написать в него — например, для интерактива. Личные переговоры между странами остаются закрытыми.</p>
   <div className="tt-chat" aria-live="polite" ref={scroll.ref} onScroll={scroll.onScroll}>{thread.map(m=><p key={m.id} className={m.gm?'wd-gm-msg':''}><b>{m.name}</b>{m.text}</p>)}{!thread.length&&<p className="tt-muted">В этой стране пока не писали.</p>}</div>
   <form className="tt-chat-form" onSubmit={async e=>{e.preventDefault();if(await act({action:'chat',target:country,text})){setText('');setSent(x=>x+1)}}}><input maxLength={500} aria-label="Сообщение стране" placeholder="Сообщение увидит только эта страна" value={text} onChange={e=>setText(e.target.value)} required/><button disabled={busy||!text.trim()}>Отправить</button></form></section>}
 </>
}

function PlayerScreen({g}){
 const screen=g.screen
 return <section className="tt-panel wd-report">
  <span className="tt-eyebrow">ЭКРАН ВЕДУЩЕГО · РАУНД {g.round}</span>
  {!screen?<div className="wd-wait"><h2>Ведущий готовит статистику</h2><p>Скоро здесь появятся экология мира или карта городов.</p></div>
   :screen.kind==='eco'?<><h2>Статистика экологии</h2><EcoScreen data={screen}/></>
   :<><h2>Города мира</h2><CitiesScreen countries={screen.countries}/></>}
 </section>
}

export default function WorldGame({game:g,busy,act}){
 const me=g.me,gm=g.is_gm,own=!gm&&g.countries.find(t=>t.id===me?.team),directory=g.directory||[]
 const [target,setTarget]=useState(''),[chatTarget,setChatTarget]=useState(''),[text,setText]=useState(''),[announcement,setAnnouncement]=useState(''),[amount,setAmount]=useState(100)
 const label=id=>directory.find(t=>t.id===id)?.name||'Страна'
 const [sent,setSent]=useState(0)
 const scroll=useChatScroll(`${chatTarget}:${g.messages.at(-1)?.id}`,sent)
 const develop=g.phase==='dev'&&own&&!own.done&&own.cities.some(c=>!c.destroyed)
 const talks=g.negotiations||[],accepted=talks.filter(n=>n.accepted)
 const chatDest=g.phase==='talk'&&accepted.some(n=>[n.a,n.b].includes(chatTarget))?chatTarget:''
 const confirm=(message,body)=>{if(window.confirm(message))act(body)}
 const headline=gm?(g.phase==='review'?'Статистика мира и показ игрокам':'Все страны в реальном времени'):g.phase==='talk'?'Все страны и их игроки':g.phase==='review'?'Смотри на экран ведущего':own?'Видна только твоя страна':'Ты наблюдатель'
 const hint=gm?'Игроки не видят этой панели. Подключайся к любой стране, чтобы провести интерактив.':g.phase==='dev'?'Казна, города, щиты и ракеты других стран скрыты.':g.phase==='talk'?'Видно, кто за какую страну играет, но не их развитие: города, щиты и ракеты скрыты. Пригласи страну на личные переговоры.':g.phase==='review'?'Статистику выводит ведущий. Своя страна — ниже.':''
 return <>
 <section className="tt-panel tt-information"><span className="tt-eyebrow">{PHASE[g.phase]}{gm?' · ВЕДУЩИЙ':''}</span><h2>{headline}</h2><p>{hint}</p></section>
 {gm&&g.stats&&(g.phase==='review'||g.phase==='finished')&&<GmReport g={g} busy={busy} act={act}/>}
 {gm&&<GmLive g={g} busy={busy} act={act}/>}
 {!gm&&g.phase==='review'&&<PlayerScreen g={g}/>}
 {!gm&&g.phase==='talk'&&<section className="tt-panel"><h2>Страны мира</h2><div className="wd-directory">{directory.map(t=><article key={t.id} className={t.id===own?.id?'is-own':''}><b>{t.name}</b><span>{t.players?.join(', ')||'—'}</span></article>)}</div></section>}
 {own&&<div className="tt-country-grid tt-private-country">{[own].map(t=><article className="tt-panel tt-own" key={t.id}><h2>{t.name} · твоя страна</h2><div className="tt-stats"><span><b>{t.money}</b> монет</span><span><b>+{t.eco*10}%</b> экология</span><span><b>{t.nukes}</b> ракет</span></div><p className="tt-muted">{t.research?`Технология разработана в раунде ${t.research_round}.`:'Ядерная технология не разработана.'}{t.sanction?' Доход под санкциями: −20%.':''}</p><div className="tt-cities">{t.cities.map(c=><div key={c.id} className={c.destroyed?'destroyed':''}><strong>{c.shield?'🛡':'▤'} {c.name}</strong><small>{c.destroyed?'Уничтожен':`Доход ${50+c.level*30} · уровень ${c.level}`}</small>{develop&&!c.destroyed&&<div className="tt-seat-actions"><button disabled={busy||t.money<100||t.used.invest>=3} onClick={()=>act({action:'invest',city:c.id})}>Улучшить · 100</button><button disabled={busy||t.money<150||t.used.shield||c.shield} onClick={()=>act({action:'shield',city:c.id})}>Щит · 150</button></div>}</div>)}</div>{(g.phase==='review'||g.phase==='finished')&&<p>Доход раунда: +{t.income}</p>}{t.done&&<p className="tt-muted">Развитие завершено.</p>}{develop&&<div className="tt-actions"><button disabled={busy||t.money<150||t.used.eco} onClick={()=>act({action:'eco'})}>Экология · 150</button>{!t.research?<button disabled={busy||t.money<200} onClick={()=>act({action:'research'})}>Разработать ядерную технологию · 200</button>:g.round>t.research_round?<button disabled={busy||t.money<300||t.nukes>=2||t.used.build} onClick={()=>act({action:'build'})}>Построить ракету · 300</button>:<p className="tt-muted">Производство ракет откроется со следующего раунда.</p>}<button className="accent" disabled={busy} onClick={()=>confirm('Закончить развитие своей страны до следующего раунда?',{action:'done'})}>Развитие готово ✓</button></div>}</article>)}</div>}
 {develop&&<section className="tt-panel"><h2>Внешняя политика</h2><p className="tt-muted">Известно только название цели. Состояние чужих городов и щитов не раскрывается; удар по уже уничтоженному городу тоже расходует ракету.</p><label>Страна<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Выбери страну</option>{directory.filter(t=>t.id!==own.id).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>{target&&<><div className="tt-actions"><button disabled={busy||own.money<100} onClick={()=>confirm(`Перевести 100 монет: ${label(target)}?`,{action:'transfer',target})}>Перевод · 100</button><button disabled={busy||own.used.sanction} onClick={()=>act({action:'sanction',target})}>Санкции</button></div>{own.nukes>0&&<div className="tt-targets"><h3>Ракетный удар без разведданных</h3>{CITY_NAMES.map((name,i)=><button className="danger" key={i} disabled={busy} onClick={()=>confirm(`Израсходовать ракету: ${label(target)}, ${name}? Результат попадания скрыт.`,{action:'attack',target,city:String(i)})}>{name}</button>)}</div>}</>}</section>}
 {g.phase==='talk'&&own&&<section className="tt-panel"><h2>Личные переговоры</h2><div className="tt-actions"><label>Пригласить страну<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Выбери страну</option>{directory.filter(t=>t.id!==own.id).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><button disabled={busy||!target||talks.some(n=>[n.a,n.b].includes(target))} onClick={()=>act({action:'negotiate',target})}>Пригласить</button></div>{talks.map(n=>{const other=n.a===own.id?n.b:n.a;return <article className="tt-negotiation" key={n.id}><div><strong>{label(other)}</strong><p>{n.accepted?'Переговоры открыты только двум странам':n.b===own.id?'Приглашает вас на личные переговоры':'Ждём согласия другой страны'}</p></div><div className="tt-actions">{!n.accepted&&n.b===own.id&&<button disabled={busy} onClick={()=>act({action:'accept',negotiation:n.id})}>Принять</button>}{n.accepted&&<button className="secondary" onClick={()=>setChatTarget(other)}>Открыть переписку</button>}<button className="secondary" disabled={busy} onClick={()=>act({action:'close',negotiation:n.id})}>{n.accepted?'Закончить':'Отменить'}</button></div></article>})}</section>}
 {own&&g.phase!=='finished'&&<section className="tt-panel"><h2>{chatDest?`Переписка: ${label(chatDest)}`:'Чат своей команды'}</h2><label>Собеседник<select value={chatDest} onChange={e=>setChatTarget(e.target.value)}><option value="">Только своя страна</option>{accepted.map(n=>{const id=n.a===own.id?n.b:n.a;return <option key={n.id} value={id}>{label(id)} · лично</option>})}</select></label><div className="tt-chat" aria-live="polite" ref={scroll.ref} onScroll={scroll.onScroll}>{g.messages.filter(m=>chatDest?m.scope!==m.to&&[m.scope,m.to].includes(chatDest):m.scope===m.to).map(m=><p key={m.id} className={m.gm?'wd-gm-msg':''}><b>{m.name}</b>{m.text}</p>)}</div><form className="tt-chat-form" onSubmit={async e=>{e.preventDefault();if(await act({action:'chat',text,target:chatDest})){setText('');setSent(x=>x+1)}}}><input maxLength={500} aria-label="Личное сообщение" placeholder="Сообщение увидят только участники этого разговора" value={text} onChange={e=>setText(e.target.value)} required/><button disabled={busy||!text.trim()}>Отправить</button></form></section>}
 {g.comm_mode==='voice'&&g.voice_channels?.length>0&&<WorldVoice channels={g.voice_channels} name={me?.name}/>}
 {g.phase==='review'&&<section className="tt-panel"><h2>Сводка ведущего</h2>{g.can_report&&<form className="tt-chat-form" onSubmit={async e=>{e.preventDefault();if(await act({action:'announce',text:announcement}))setAnnouncement('')}}><textarea maxLength={500} aria-label="Сводка ведущего" value={announcement} onChange={e=>setAnnouncement(e.target.value)} placeholder="Коротко прокомментируй итоги раунда — текст увидят все" required/><button disabled={busy||!announcement.trim()}>Опубликовать сводку</button></form>}{g.announcements?.filter(a=>a.round===g.round).map(a=><p className="tt-announcement" key={a.id}>{a.text}</p>)}{!g.announcements?.some(a=>a.round===g.round)&&<p>{g.can_report?'Сводки пока нет.':'Ждём сводку от ведущего.'}</p>}</section>}
 {g.can_report&&<section className="tt-panel"><h2>Награда / штраф</h2><div className="tt-actions"><label>Страна<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Выбери страну</option>{directory.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Сумма<input type="number" min={-1000} max={1000} value={amount} onChange={e=>setAmount(Number(e.target.value))}/></label><button disabled={busy||!target} onClick={()=>act({action:'reward',target,amount})}>Применить</button></div></section>}
 </>
}
