import React, {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {RoundHeader} from './RoomPeople.jsx'
import {CameraPlayers} from './CameraStrip.jsx'
import './bunker.css'

const PHASES = {
  reveal: ['Раскрытие', 'Все одновременно открывают свои характеристики.'],
  discuss: ['Обсуждение', 'Убедите остальных, что вы нужны бункеру.'],
  vote: ['Голосование', 'Кого не берём в бункер? Голос можно менять, пока не проголосуют все.'],
  defense: ['Оправдание', 'Ничья. Каждый из лидеров по очереди говорит в свою защиту.'],
  revote: ['Переголосование', 'Голосуем только между лидерами. При новой ничьей решит жребий.'],
  exile: ['Изгнание', 'Дверь закрывается.'],
  finished: ['Финал', 'Дверь бункера закрыта.'],
}
const ICONS = {profession: '🛠', biology: '🧬', health: '❤️', hobby: '🎯', phobia: '😱', character: '🎭', fact: '📌', baggage: '🎒'}

function useCountdown(remaining, key) {
  const [left, setLeft] = useState(remaining ?? 0)
  useEffect(() => {
    setLeft(remaining ?? 0)
    if (remaining == null) return
    const timer = setInterval(() => setLeft(value => Math.max(0, value - 1)), 1000)
    return () => clearInterval(timer)
  }, [remaining, key])
  return left
}
const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many

function Hud({game, left}) {
  const [title] = PHASES[game.phase] ?? ['', '']
  return <section className="bk-hud" aria-label="Состояние игры">
    <div><small>Раунд</small><b>{Math.min(game.round, game.total)} / {game.total}</b></div>
    <div><small>Фаза</small><b>{title}</b></div>
    <div className={left <= 10 && game.remaining != null ? 'is-hot' : undefined}><small>Таймер</small><b>{game.remaining == null ? '—' : clock(left)}</b></div>
    <div><small>Мест в бункере</small><b>{game.places}</b></div>
    <div><small>Внутри</small><b>{game.inside}</b></div>
    {game.phase !== 'finished' && <div><small>Уйдут в этом раунде</small><b>{game.kicks_round}</b></div>}
  </section>
}

function Catastrophe({game}) {
  const {catastrophe: c, bunker: b} = game
  return <>
    <section className="bk-panel bk-catastrophe">
      <span className="bk-tag">Катастрофа</span>
      <h2>{c.title}</h2>
      <p>{c.text}</p>
      <p className="bk-outside">{c.outside}</p>
    </section>
    <section className="bk-panel bk-bunker">
      <span className="bk-tag is-steel">Бункер</span>
      <dl>
        <div><dt>Площадь</dt><dd>{b.size} м²</dd></div>
        <div><dt>Пробыть внутри</dt><dd>{b.time}</dd></div>
        <div><dt>Запасы</dt><dd>{b.food}</dd></div>
      </dl>
      <ul>{b.features.map(item => <li key={item}>{item}</li>)}
        {Array.from({length: b.hidden}, (_, i) => <li key={i} className="is-hidden">Откроется в следующих раундах</li>)}</ul>
    </section>
  </>
}

function MyCard({game, busy, act}) {
  const me = game.me
  if (!me) return null
  const canReveal = game.phase === 'reveal' && game.alive && game.done < game.required
  const professionHidden = me.card.some(item => item.key === 'profession' && !item.open)
  return <section className="bk-panel bk-mine" aria-label="Моя карта">
    <span className="bk-tag is-amber">Твоя карта</span>
    {canReveal && <p className="bk-hint">Открой {game.required - game.done} {plural(game.required - game.done, 'характеристику', 'характеристики', 'характеристик')}{professionHidden ? ' — начни с профессии' : ''}.</p>}
    <ul className="bk-traits">{me.card.map(item => <li key={item.key} className={item.open ? 'is-open' : undefined}>
      <span className="bk-trait-label"><i aria-hidden="true">{ICONS[item.key]}</i>{item.label}</span>
      <b>{item.text}</b>
      {item.open ? <small>открыто</small>
        : canReveal ? <button type="button" disabled={busy || (professionHidden && item.key !== 'profession')} onClick={() => act('reveal', item.key)}>Открыть</button>
        : <small>скрыто</small>}
    </li>)}</ul>
    <Special game={game} busy={busy} act={act}/>
  </section>
}

function Special({game, busy, act}) {
  const special = game.me.special
  const [target, setTarget] = useState('')
  const voting = ['vote', 'revote'].includes(game.phase)
  const phaseOk = ['reveal', 'discuss', 'vote', 'defense', 'revote'].includes(game.phase) && (special.timing !== 'vote' || voting)
  const others = game.players.filter(player => player.alive && (!player.me || special.target && special.name === 'Лекарство'))
  return <div className={`bk-special${special.used ? ' is-used' : ''}`}>
    <div><span className="bk-tag is-violet">Особая карта</span><b>{special.name}</b><p>{special.text}</p></div>
    {special.used ? <small>Карта сыграна</small> : game.alive && <form onSubmit={event => {event.preventDefault(); if (window.confirm(`Сыграть «${special.name}»? Это видят все.`)) act('special', target)}}>
      {special.target && <select aria-label="На кого" value={target} onChange={event => setTarget(event.target.value)} required>
        <option value="">Выбери игрока…</option>
        {others.map(player => <option key={player.id} value={player.id}>{player.me ? 'Себя' : player.name}</option>)}
      </select>}
      <button disabled={busy || !phaseOk || (special.target && !target)}>{phaseOk ? 'Сыграть' : special.timing === 'vote' ? 'Только в голосовании' : 'Сейчас нельзя'}</button>
    </form>}
  </div>
}

function PlayerCard({game, player, busy, act}) {
  const voting = ['vote', 'revote'].includes(game.phase) && game.alive
  const candidate = !game.candidates.length || game.candidates.includes(player.id)
  const chosen = game.my_vote === player.id
  const canVote = voting && player.alive && !player.me && !player.immune && candidate
  const classes = ['bk-player', !player.alive && 'is-out', player.me && 'is-me', chosen && 'is-chosen',
    game.candidates.includes(player.id) && 'is-candidate', game.exiled === player.name && 'is-exiled'].filter(Boolean).join(' ')
  return <article className={classes} aria-label={player.name}>
    <div className="bk-player-head">
      <span className="bk-avatar" aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>
      <div><b>{player.name}{player.me ? ' · ты' : ''}</b>
        <small>{!player.alive ? `За дверью · раунд ${player.kicked_round}` : `Открыто ${player.revealed} из 8`}</small></div>
      <span className="bk-chips">
        {player.done && <i title="Открыл характеристики">✓</i>}
        {player.voted && <i title="Проголосовал">🗳</i>}
        {player.immune && <i title="Иммунитет">🛡</i>}
        {player.double && <i title="Двойной голос">×2</i>}
      </span>
    </div>
    <ul>{game.traits.map(trait => player.card[trait.key]
      ? <li key={trait.key}><span>{ICONS[trait.key]} {trait.label}</span><b>{player.card[trait.key]}</b></li>
      : <li key={trait.key} className="is-hidden"><span>{ICONS[trait.key]} {trait.label}</span><b>скрыто</b></li>)}</ul>
    {player.special && <p className="bk-played">Особая карта: {player.special}</p>}
    {voting && player.alive && <div className="bk-player-foot">
      <span className="bk-votes" aria-label={`Голосов: ${player.votes}`}>{player.votes > 0 ? `${player.votes} ${plural(player.votes, 'голос', 'голоса', 'голосов')}` : ''}</span>
      {canVote && <button type="button" className={chosen ? 'is-chosen' : undefined} disabled={busy} onClick={() => act('vote', player.id)}>{chosen ? 'Твой голос ✓' : 'Против'}</button>}
    </div>}
  </article>
}

function Banner({game, busy, act, onNext}) {
  const [title, text] = PHASES[game.phase] ?? ['', '']
  return <section className={`bk-banner is-${game.phase}`}>
    <div>
      <h1>{game.phase === 'exile' ? `${game.exiled} остаётся снаружи` : title}</h1>
      <p>{game.phase === 'defense' ? `Слово получают: ${game.players.filter(p => game.candidates.includes(p.id)).map(p => p.name).join(', ')}. Говорите голосом или в чате.`
        : game.phase === 'vote' || game.phase === 'revote' ? `${text} Проголосовали ${game.votes_count} из ${game.inside}.`
        : game.phase === 'discuss' && game.kicks_round === 0 ? 'В этом раунде голосования нет — знакомьтесь и спорьте.'
        : text}</p>
      {!game.alive && game.phase !== 'finished' && <p className="bk-note">Ты за дверью бункера: смотри и пиши в чат.</p>}
    </div>
    <div className="bk-banner-actions">
      {game.phase === 'discuss' && game.alive && game.kicks_round > 0 && <button type="button" className={game.my_early ? 'is-on' : undefined} disabled={busy} onClick={() => act('early')}>
        {game.my_early ? 'Я готов ✓' : 'К голосованию'} · {game.early}/{game.early_needed}</button>}
      {game.host && game.phase !== 'finished' && <button type="button" className="bk-ghost" disabled={busy} onClick={onNext}>Дальше ⏭</button>}
    </div>
  </section>
}

function Result({game}) {
  const {result} = game
  return <section className="bk-panel bk-result">
    <span className="bk-tag is-amber">Итог</span>
    <h2>{result.summary}</h2>
    <p>В бункере: <b>{game.survivors.join(', ')}</b></p>
    <ul>{result.checks.map(check => <li key={check.title} className={check.ok ? 'is-ok' : 'is-bad'}>
      <i aria-hidden="true">{check.ok ? '✓' : '✗'}</i><div><b>{check.title}</b><small>{check.text}</small></div></li>)}</ul>
  </section>
}

function Feed({game, busy, act}) {
  const [text, setText] = useState('')
  const list = useRef(null)
  const [tab, setTab] = useState('log')
  const shown = tab === 'log' ? game.log : game.chat
  useLayoutEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [shown.length, tab])
  return <section className="bk-panel bk-feed" aria-label="События и чат">
    <div className="bk-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>События</button>
      <button type="button" role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>Чат · {game.chat.length}</button>
    </div>
    <ul ref={list} aria-live="polite">{shown.map(item => tab === 'log'
      ? <li key={item.id} className={item.tone ? `is-${item.tone}` : undefined}>{item.text}</li>
      : <li key={item.id}><b>{item.name}:</b> {item.text}</li>)}
      {!shown.length && <li className="bk-empty">{tab === 'log' ? 'Пока тихо.' : 'Напиши первым.'}</li>}</ul>
    {<form onSubmit={async event => {event.preventDefault(); if (text.trim() && await act('chat', text.trim())) { setText(''); setTab('chat') }}}>
      <input aria-label="Сообщение" maxLength={400} value={text} onChange={event => setText(event.target.value)} placeholder="Сообщение всем"/>
      <button disabled={busy || !text.trim()}>➤</button>
    </form>}
  </section>
}

export default function BunkerGame({game, room, onAction, onNext, onBack, onRules, busy, error}) {
  const left = useCountdown(game?.remaining, `${game?.phase}:${game?.round}`)
  if (!game) return <div className="game-wait">Загружаем игру…</div>
  const act = (action, value = '') => onAction({action, value, instance: game.instance, round: game.round})
  const players = [...game.players].sort((a, b) => (b.alive - a.alive) || (b.me - a.me))
  return <main className="game-page bk-page theme-keep">
    <RoundHeader room={room} onBack={onBack} onRules={onRules}/>
    <CameraPlayers/>
    <div className="bk-wrap">
      <div className="bk-stripes" aria-hidden="true"/>
      <Hud game={game} left={left}/>
      <Banner game={game} busy={busy} act={act} onNext={onNext}/>
      {error && <p className="bk-error" role="alert">{error}</p>}
      <div className="bk-layout">
        <aside className="bk-side">
          {game.phase === 'finished' && <Result game={game}/>}
          <MyCard game={game} busy={busy} act={act}/>
          <Catastrophe game={game}/>
        </aside>
        <div className="bk-main">
          <section className="bk-players" aria-label="Игроки">{players.map(player => <PlayerCard key={player.id} {...{game, player, busy, act}}/>)}</section>
          <Feed game={game} busy={busy} act={act}/>
        </div>
      </div>
    </div>
  </main>
}
