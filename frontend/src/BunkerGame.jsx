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

function Banner({game, left, busy, act, onNext}) {
  const [title, text] = PHASES[game.phase] ?? ['', '']
  const timed = game.remaining != null
  return <section className={`bk-banner is-${game.phase}`}>
    <div className="bk-banner-round"><small>Раунд</small><b>{Math.min(game.round, game.total)}/{game.total}</b></div>
    <div className="bk-banner-text">
      <h1>{game.phase === 'exile' ? `${game.exiled} остаётся снаружи` : title}</h1>
      <p>{game.phase === 'defense' ? `Слово получают: ${game.players.filter(p => game.candidates.includes(p.id)).map(p => p.name).join(', ')}. Говорите голосом или в чате.`
        : game.phase === 'vote' || game.phase === 'revote' ? `${text} Проголосовали ${game.votes_count} из ${game.inside}.`
        : game.phase === 'discuss' && game.kicks_round === 0 ? 'В этом раунде голосования нет — знакомьтесь и спорьте.'
        : game.phase === 'reveal' && game.alive ? `${text} Тебе осталось открыть: ${Math.max(0, game.required - game.done)}.`
        : text}</p>
      {!game.alive && game.phase !== 'finished' && <p className="bk-note">Ты за дверью бункера: смотри и пиши в чат.</p>}
      <div className="bk-banner-actions">
        {game.phase === 'discuss' && game.alive && game.kicks_round > 0 && <button type="button" className={game.my_early ? 'is-on' : undefined} disabled={busy} onClick={() => act('early')}>
          {game.my_early ? 'Я готов ✓' : 'К голосованию'} · {game.early}/{game.early_needed}</button>}
        {game.host && game.phase !== 'finished' && <button type="button" className="bk-ghost" disabled={busy} onClick={onNext}>Дальше ⏭</button>}
      </div>
    </div>
    <div className={`bk-timer${timed && left <= 10 ? ' is-hot' : ''}`} aria-label="Таймер">{timed ? clock(left) : '—'}</div>
  </section>
}

function Catastrophe({game}) {
  const c = game.catastrophe
  return <section className="bk-hero" aria-label="Катастрофа">
    <span className="bk-kicker">Катастрофа</span>
    <h2>{c.title}</h2>
    <p>{c.text}</p>
    <p className="bk-outside">{c.outside}</p>
    {c.population && <p className="bk-population">Остаток населения — <b>{c.population.toLocaleString('ru-RU')}</b> человек</p>}
  </section>
}

function Bunker({game}) {
  const b = game.bunker
  return <section className="bk-block bk-bunker" aria-label="Бункер">
    <h2>Бункер</h2>
    <div className="bk-bunker-grid">
      <div>
        {b.about && <p className="bk-about">{b.about}</p>}
        <p className="bk-sub">В бункере есть:</p>
        <ul>{b.features.map(item => <li key={item}>{item}</li>)}
          {Array.from({length: b.hidden}, (_, i) => <li key={i} className="is-hidden">откроется в следующих раундах</li>)}</ul>
        <p className="bk-places">Мест в бункере: <b>{game.places}</b> <small>из {game.total_players} желающих · внутри {game.inside}</small></p>
      </div>
      <div className="bk-tiles">
        <div><i aria-hidden="true">⤢</i><span>Размер бункера<b>{b.size} м²</b></span></div>
        <div><i aria-hidden="true">⏳</i><span>Время нахождения<b>{b.time}</b></span></div>
        <div><i aria-hidden="true">🥫</i><span>Еда и вода<b>{b.food}</b></span></div>
      </div>
    </div>
  </section>
}

function MyCard({game, busy, act}) {
  const me = game.me
  if (!me) return null
  const canReveal = game.phase === 'reveal' && game.alive && game.done < game.required
  const professionHidden = me.card.some(item => item.key === 'profession' && !item.open)
  const name = game.players.find(player => player.me)?.name
  return <section className="bk-block bk-mine" aria-label="Моя карта">
    <h2>Информация о <em>{name}</em></h2>
    {canReveal && <p className="bk-hint">Нажми на 🔒, чтобы открыть характеристику всем: осталось {game.required - game.done}{professionHidden ? ' — начни с профессии' : ''}.</p>}
    <ul className="bk-traits">{me.card.map(item => {
      const allowed = canReveal && !item.open && !(professionHidden && item.key !== 'profession')
      return <li key={item.key} className={item.open ? 'is-open' : undefined}>
        <span className="bk-trait-label">{item.label}</span>
        <b>{item.text}</b>
        {item.open ? <span className="bk-lock is-open" title="Открыто всем" aria-label="Открыто всем">🔓</span>
          : <button type="button" className={`bk-lock${allowed ? ' is-ready' : ''}`} disabled={busy || !allowed} title={allowed ? 'Открыть всем' : 'Скрыто'}
            aria-label={allowed ? `Открыть «${item.label}»` : `«${item.label}» скрыто`} onClick={() => act('reveal', item.key)}>🔒</button>}
      </li>
    })}</ul>
    <div className="bk-specials">{me.specials.map(special => <Special key={special.index} game={game} special={special} busy={busy} act={act}/>)}</div>
  </section>
}

function Special({game, special, busy, act}) {
  const [target, setTarget] = useState('')
  const voting = ['vote', 'revote'].includes(game.phase)
  const phaseOk = ['reveal', 'discuss', 'vote', 'defense', 'revote'].includes(game.phase) && (special.timing !== 'vote' || voting)
  const choices = game.players.filter(player => player.alive && (!player.me || special.heal))
  return <div className={`bk-special${special.used ? ' is-used' : ''}`}>
    <span className="bk-trait-label">Особая карта {special.index + 1}</span>
    <div><b>{special.name}</b><p>{special.text}</p></div>
    {special.used ? <small>Сыграна</small> : game.alive && <form onSubmit={event => {
      event.preventDefault()
      if (window.confirm(`Сыграть «${special.name}»? Это увидят все.`)) act('special', special.target ? `${special.index}:${target}` : String(special.index))
    }}>
      {special.target && <select aria-label="На кого" value={target} onChange={event => setTarget(event.target.value)} required>
        <option value="">На кого…</option>
        {choices.map(player => <option key={player.id} value={player.id}>{player.me ? 'Себя' : player.name}</option>)}
      </select>}
      <button disabled={busy || !phaseOk || (special.target && !target)}>{phaseOk ? 'Сыграть' : special.timing === 'vote' ? 'В голосовании' : 'Позже'}</button>
    </form>}
  </div>
}

function PlayersTable({game, busy, act}) {
  const voting = ['vote', 'revote'].includes(game.phase) && game.alive
  return <section className="bk-block" aria-label="Желающие попасть в бункер">
    <h2>Желающие попасть в бункер: <em>{game.inside}/{game.total_players}</em></h2>
    <div className="bk-table-wrap"><table className="bk-table">
      <thead><tr><th scope="col">№ Имя</th>{voting && <th scope="col">Голос</th>}{game.traits.map(trait => <th key={trait.key} scope="col">{trait.label}</th>)}</tr></thead>
      <tbody>{game.players.map(player => {
        const candidate = !game.candidates.length || game.candidates.includes(player.id)
        const canVote = voting && player.alive && !player.me && !player.immune && candidate
        const chosen = game.my_vote === player.id
        return <tr key={player.id} className={[!player.alive && 'is-out', player.me && 'is-me', chosen && 'is-chosen', game.candidates.includes(player.id) && 'is-candidate'].filter(Boolean).join(' ') || undefined}>
          <th scope="row"><div className="bk-row-head"><span className="bk-num">{player.number}</span><span className="bk-avatar" aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>
            <span className="bk-name">{player.name}{player.me ? ' · ты' : ''}
              <small>{!player.alive ? `за дверью · раунд ${player.kicked_round}` : [player.done && '✓ открыл', player.voted && '🗳 голосовал', player.immune && '🛡 иммунитет', player.double && '×2 голос'].filter(Boolean).join(' · ')}</small></span></div></th>
          {voting && <td className="bk-vote-cell">{player.votes > 0 && <span className="bk-votes">{player.votes}</span>}
            {canVote && <button type="button" className={chosen ? 'is-chosen' : undefined} disabled={busy} onClick={() => act('vote', player.id)}>{chosen ? '✓' : 'Против'}</button>}</td>}
          {game.traits.map(trait => <td key={trait.key} className={player.card[trait.key] ? undefined : 'is-empty'}>{player.card[trait.key] ?? ''}</td>)}
        </tr>
      })}</tbody>
    </table></div>
  </section>
}

function SpecialsTable({game}) {
  return <section className="bk-block" aria-label="Особые карты игроков">
    <h2>Особые карты</h2>
    <div className="bk-table-wrap"><table className="bk-table is-compact">
      <thead><tr><th scope="col">№ Имя</th><th scope="col">Особая карта 1</th><th scope="col">Особая карта 2</th></tr></thead>
      <tbody>{game.players.map(player => <tr key={player.id} className={player.alive ? undefined : 'is-out'}>
        <th scope="row"><div className="bk-row-head"><span className="bk-num">{player.number}</span><span className="bk-name">{player.name}</span></div></th>
        {player.specials.map((special, index) => <td key={index} className={special ? undefined : 'is-empty'}>{special ? <><b>{special.name}</b> — {special.text}</> : ''}</td>)}
      </tr>)}</tbody>
    </table></div>
  </section>
}

function HostPanel({game, busy, act}) {
  const [who, setWho] = useState('')
  const [trait, setTrait] = useState('')
  const over = game.phase === 'finished'
  return <aside className="bk-host" aria-label="Панель ведущего">
    <h2>Панель ведущего</h2>
    {!over && <>
      <p className="bk-sub">Таймер текущей фазы</p>
      <div className="bk-host-row">{game.host_timers.map(seconds => <button key={seconds} type="button" disabled={busy || game.remaining == null} onClick={() => act('host_timer', String(seconds))}>{seconds} c</button>)}</div>
      <button type="button" disabled={busy || !['reveal', 'discuss'].includes(game.phase)} onClick={() => act('host_vote')}>Начать голосование</button>
      <button type="button" disabled={busy} onClick={() => { if (window.confirm('Завершить круг без изгнания?')) act('host_no_exile') }}>Завершить круг без изгнания</button>
      <button type="button" disabled={busy} onClick={() => { if (window.confirm('Сменить катастрофу?')) act('host_catastrophe') }}>Сменить катастрофу</button>
      <div className="bk-host-places"><span>Мест в бункере: <b>{game.places}</b></span>
        <button type="button" className="is-minus" disabled={busy || game.places <= 1} onClick={() => act('host_places', '-')} aria-label="Убрать место">−</button>
        <button type="button" className="is-plus" disabled={busy || game.places >= game.total_players - 1} onClick={() => act('host_places', '+')} aria-label="Добавить место">+</button></div>
      <form className="bk-host-reroll" onSubmit={event => { event.preventDefault(); act('host_reroll', `${who}:${trait}`) }}>
        <p className="bk-sub">Заменить характеристику</p>
        <select aria-label="Игрок" value={who} onChange={event => setWho(event.target.value)} required>
          <option value="">Игрок…</option>{game.players.map(player => <option key={player.id} value={player.id}>{player.number}. {player.name}</option>)}</select>
        <select aria-label="Характеристика" value={trait} onChange={event => setTrait(event.target.value)} required>
          <option value="">Характеристика…</option>{game.traits.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select>
        <button disabled={busy || !who || !trait}>Заменить случайной</button>
      </form>
    </>}
    <button type="button" className="is-restart" disabled={busy} onClick={() => { if (window.confirm('Начать игру заново? Все карты раздадутся снова.')) act('host_restart') }}>Начать игру заново</button>
  </aside>
}

function Notes({game}) {
  const key = `kaban-bunker-notes-${game.instance}`
  const [text, setText] = useState(() => { try { return localStorage.getItem(key) ?? '' } catch { return '' } })
  return <section className="bk-block bk-notes" aria-label="Заметки">
    <h2>Заметки</h2>
    <textarea aria-label="Твои заметки" placeholder="Кто врёт, кого оставить, о чём спросить…" value={text}
      onChange={event => { setText(event.target.value); try { localStorage.setItem(key, event.target.value) } catch { /* private mode */ } }}/>
    <small>Видишь только ты. Заметки сохраняются в этом браузере.</small>
  </section>
}

function Result({game}) {
  const {result} = game
  return <section className="bk-block bk-result" aria-label="Итог">
    <h2>{result.summary}</h2>
    <p>В бункере: <b>{game.survivors.join(', ')}</b></p>
    <ul>{result.checks.map(check => <li key={check.title} className={check.ok ? 'is-ok' : 'is-bad'}>
      <i aria-hidden="true">{check.ok ? '✓' : '✗'}</i><div><b>{check.title}</b><small>{check.text}</small></div></li>)}</ul>
  </section>
}

function Feed({game, busy, act}) {
  const [text, setText] = useState('')
  const [tab, setTab] = useState('log')
  const list = useRef(null)
  const shown = tab === 'log' ? game.log : game.chat
  useLayoutEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [shown.length, tab])
  return <section className="bk-block bk-feed" aria-label="События и чат">
    <div className="bk-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>События ({game.log.length})</button>
      <button type="button" role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>Чат ({game.chat.length})</button>
    </div>
    <ul ref={list} aria-live="polite">{shown.map(item => tab === 'log'
      ? <li key={item.id} className={item.tone ? `is-${item.tone}` : undefined}>{item.text}</li>
      : <li key={item.id}><b>{item.name}:</b> {item.text}</li>)}
      {!shown.length && <li className="bk-empty">{tab === 'log' ? 'Пока тихо.' : 'Напиши первым.'}</li>}</ul>
    <form onSubmit={async event => { event.preventDefault(); if (text.trim() && await act('chat', text.trim())) { setText(''); setTab('chat') } }}>
      <input aria-label="Сообщение" maxLength={400} value={text} onChange={event => setText(event.target.value)} placeholder="Сообщение всем"/>
      <button disabled={busy || !text.trim()} aria-label="Отправить">➤</button>
    </form>
  </section>
}

export default function BunkerGame({game, room, onAction, onNext, onBack, onRules, busy, error}) {
  const left = useCountdown(game?.remaining, `${game?.phase}:${game?.round}`)
  if (!game) return <div className="game-wait">Загружаем игру…</div>
  const act = (action, value = '') => onAction({action, value, instance: game.instance, round: game.round})
  return <main className="game-page bk-page theme-keep">
    <RoundHeader room={room} onBack={onBack} onRules={onRules}/>
    <CameraPlayers/>
    <div className={`bk-wrap${game.host ? ' has-host' : ''}`}>
      <div className="bk-column">
        <Banner game={game} left={left} busy={busy} act={act} onNext={onNext}/>
        {error && <p className="bk-error" role="alert">{error}</p>}
        {game.phase === 'finished' && <Result game={game}/>}
        <Catastrophe game={game}/>
        <Bunker game={game}/>
        <MyCard game={game} busy={busy} act={act}/>
        <PlayersTable game={game} busy={busy} act={act}/>
        <SpecialsTable game={game}/>
        <Notes game={game}/>
        <Feed game={game} busy={busy} act={act}/>
      </div>
      {game.host && <HostPanel game={game} busy={busy} act={act}/>}
    </div>
  </main>
}
