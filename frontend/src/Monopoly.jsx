import React, {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {Link, useSearchParams} from 'react-router-dom'
import {AccountLink, Avatar, useAccount} from './Account.jsx'
import {CaseDialog} from './DetectiveUI.jsx'
import {Dice} from './ColonistArt.jsx'
import './monopoly.css'
import './colonist.css'

const RULES = {classic: 'Классика', fast: 'Быстрая партия'}
const COLORS = ['#bd5539', '#317d67', '#5268b4', '#a17216']
const OUTCOMES = {win: 'Победа', loss: 'Поражение', draw: 'Ничья'}
const PROPERTY_MARKS = {
  1: 'M5 10h14M7 10c0 7 2 10 5 10s5-3 5-10M6 10a6 5 0 0 1 12 0M12 5l2-2',
  2: 'M4 9h16l-2 10H6L4 9Zm2 0 3-5m9 5-3-5M9 13v3m6-3v3',
  4: 'M9 17c0-3-3-4-3-8a6 6 0 0 1 12 0c0 4-3 5-3 8H9Zm1 3h4m-2-12-2 4h4l-2 4',
  5: 'M4 5h6v6H4zm10 0h6v6h-6zM4 15h6v5H4zm10 0h6v5h-6z',
  7: 'M5 18V7q7-5 14 0v11H5Zm0-6h14M8 21l2-3m6 3-2-3M9 15h.1m6 0h.1',
  8: 'M4 9h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Zm12 1h2a2 2 0 1 1 0 4h-2M3 21h16M9 6V3m4 3V3',
  9: 'M9 19c-4 0-6-2-6-5s3-5 5-3l7 7c2 2 6 0 6-4s-3-5-5-3l-7 7Zm0-7c0-5 1-8 3-8s3 3 3 8',
  11: 'M5 15h14a7 7 0 0 0-14 0Zm-2 4h18M12 8V5m-2 0h4',
  12: 'M12 7C9 4 6 4 3 5v12c3-1 6-1 9 2 3-3 6-3 9-2V5c-3-1-6-1-9 2Zm0 0v12',
  13: 'M4 6h16v13H4ZM4 6c5 0 7 3 7 6-3 0-5 2-7 7m16-13c-5 0-7 3-7 6 3 0 5 2 7 7',
  14: 'M6 4h12v6H6zm2 6-2 10m10-10 2 10m-11-4h10M8 7h8',
  15: 'M5 20V7l7-4 7 4v13M9 20v-5a3 3 0 0 1 6 0v5M3 20h18',
  17: 'M3 15h18l-4 5H7Zm8-2V4l7 9H7l4-5',
  18: 'M12 4v15M8 8h8M4 12c0 5 3 8 8 8s8-3 8-8m-16 0 3 2m13-2-3 2',
  19: 'M7 19v-4H4l5-6H6l4-6 4 6h-3l5 6h-4v4m3 0 4-6 3 6',
  21: 'M6 19h12M8 19l1-12h6l1 12M8 7l4-4 4 4M5 5 2 4m17 1 3-1m-10 6v2',
  22: 'M3 8h18l-9-5Zm2 3v6m5-6v6m4-6v6m5-6v6M3 20h18',
  24: 'M5 20V8h6V4h8v16M3 20h18M8 11h1m-1 4h1m5-7h2m-2 4h2m-2 4h2',
  26: 'M8 20V9l4-6 4 6v11M5 20h14M8 9h8m-8 4h8m-8 4h8',
  28: 'M13 3 6 13h6l-1 8 7-10h-6z',
  29: 'M4 16V8h15l2 5v3H4Zm3 0v3m11-3v3M7 11h3m3 0h4',
  31: 'm3 12 5-5 5 5m-9-1v8h8v-8m1-2 4-4 4 4m-1-1v11h-6',
  33: 'M6 20V9l6-5 6 5v11zm4 0v-5h4v5m-2-8v-1',
  34: 'M4 18h16M6 18V5h12v13M8 9h8m-6 5h.1m4 0h.1m-6 7 2-3m4 0 2 3',
  35: 'M4 20v-7l8-8 8 8v7Zm8-15v15m-8-7h16',
  37: 'M12 21v-8m0 4c-6 0-8-4-8-8 5 0 8 2 8 6m0-1c0-6 4-9 8-9 0 6-3 9-8 9',
  38: 'M3 18h18M5 18v-5h5V9h5V5h4v13m-9-2h3m2-4h2',
  39: 'M4 18h16m-14-4h12m-9-2a3 3 0 0 1 6 0m-3-8v3m-6 0 2 2m10-2-2 2',
}
const money = value => `${Number(value).toLocaleString('ru-RU')} ₭`
const roomPath = code => `/lobby/${code}/game/monopoly`

function Nav({room, city}) {
  return <nav className="mp-nav" aria-label="Раздел игры">
    <Link className="mp-brand" to="/">✳ KABAN GAMES</Link>
    <div>
      <Link to="/monopoly">Партии</Link>
      <Link to="/monopoly/profile">Профиль</Link>
      {room && city && <Link to={roomPath(room.code)}>К партии</Link>}
      <AccountLink game/>
    </div>
  </nav>
}

function useMonopolyData(path, poll = false) {
  const [result, setResult] = useState({value: null, error: '', loading: true})
  useEffect(() => {
    const controller = new AbortController()
    let timer
    async function load() {
      try {
        const response = await fetch(`/api/monopoly/${path}`, {signal: controller.signal})
        const value = await response.json()
        if (!response.ok) throw new Error(value.detail || 'Не удалось загрузить данные.')
        if (!controller.signal.aborted) setResult({value, error: '', loading: false})
      } catch (error) {
        if (!controller.signal.aborted) setResult(previous => ({...previous, error: error.message, loading: false}))
      } finally {
        if (!controller.signal.aborted && poll) timer = setTimeout(load, 4500)
      }
    }
    load()
    return () => {controller.abort(); clearTimeout(timer)}
  }, [path, poll])
  return result
}

function CreateParty({close, create, busy, error}) {
  const {profile} = useAccount()
  return <CaseDialog title="Новая партия" onClose={close}>
    <form className="mp-form" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      create(fields.get('name'), 'monopoly', {
        title: fields.get('title'), seats: Number(fields.get('seats')), rules: fields.get('rules'),
        seconds: Number(fields.get('seconds')), public: fields.get('visibility') === 'public',
      })
    }}>
      <label>Название<input name="title" maxLength={42} required defaultValue="Городская партия"/></label>
      <label>Твоё имя<input name="name" maxLength={20} required defaultValue={profile?.nickname || ''}/></label>
      <div className="mp-form-pair">
        <label>Игроки<select name="seats" defaultValue="4"><option>2</option><option>3</option><option>4</option></select></label>
        <label>Доступ<select name="visibility"><option value="private">По коду</option><option value="public">Открытая</option></select></label>
        <label>Правила<select name="rules">{Object.entries(RULES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Время на действие<select name="seconds" defaultValue="60"><option>30</option><option>60</option><option>90</option></select></label>
      </div>
      <p>В быстрой партии меньше стартовый капитал и лимит ходов.</p>
      {error && <p className="mp-error" role="alert">{error}</p>}
      <button className="mp-primary" disabled={busy}>Создать комнату</button>
    </form>
  </CaseDialog>
}

export function MonopolyHub({room, city, create, join, busy, error}) {
  const {profile} = useAccount()
  const [search] = useSearchParams()
  const [code, setCode] = useState(search.get('code')?.toUpperCase().slice(0, 4) || '')
  const [creating, setCreating] = useState(false)
  const {value: waiting, loading, error: listError} = useMonopolyData('rooms', true)
  const resume = city ? roomPath(room.code) : room ? `/lobby/${room.code}` : null
  return <main className="mp-app">
    <Nav room={room} city={city}/>
    <section className="mp-hero">
      <div>
        <h1>Монополия</h1>
        <p className="mp-hero-copy">Покупай кварталы, торгуй с друзьями и развивай свой город.</p>
        {resume ? <Link className="mp-primary" to={resume}>{city ? 'Вернуться в партию' : 'Вернуться в свою комнату'}</Link>
          : <button className="mp-primary" onClick={() => setCreating(true)}>Создать партию</button>}
      </div>
      <img src="/images/monopoly-boar.webp" alt=""/>
    </section>
    <div className="mp-hub-grid">
      <section className="mp-panel">
        <h2>Открытые партии</h2>
        {loading && <p role="status">Загружаем партии…</p>}
        {listError && <p role="alert" className="mp-error">{listError}</p>}
        {waiting?.length === 0 && <p>Сейчас открытых комнат нет. Создай свою и пригласи друзей.</p>}
        {waiting?.length > 0 && <ul className="mp-room-list">
          {waiting.map(item => <li key={item.code}>
            <div><strong>{item.title}</strong><small>{RULES[item.rules]} · {item.seconds} с · мест {item.free} из {item.seats}</small></div>
            <button disabled={Boolean(room) || !item.free} onClick={() => setCode(item.code)}>
              {item.free ? 'Выбрать' : 'Заполнена'}
            </button>
          </li>)}
        </ul>}
      </section>
      <section className="mp-panel">
        <h2>Присоединиться</h2>
        {resume ? <p>Место в текущей комнате сохранено.</p> : <form className="mp-form" onSubmit={event => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          join(code, fields.get('name'), 'monopoly')
        }}>
          <label>Код партии<input value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            minLength={4} maxLength={4} required autoComplete="off" placeholder="ABCD"/></label>
          <label>Твоё имя<input name="name" required maxLength={20} defaultValue={profile?.nickname || ''}/></label>
          <button className="mp-primary" disabled={busy}>Войти в партию</button>
        </form>}
        {error && !creating && <p role="alert" className="mp-error">{error}</p>}
      </section>
    </div>
    {creating && <CreateParty close={() => setCreating(false)} create={create} busy={busy} error={error}/>}
  </main>
}

export function MonopolyProfile({room, city}) {
  const {profile, loading: accountLoading} = useAccount()
  const {value, loading, error} = useMonopolyData('profile')
  const stats = value?.stats
  const percent = stats?.matches ? Math.round(stats.wins / stats.matches * 100) : 0
  return <main className="mp-app">
    <Nav room={room} city={city}/>
    <section className="mp-panel mp-profile">
      <h1>Профиль в «Монополии»</h1>
      {accountLoading || loading ? <p role="status">Загружаем профиль…</p>
        : !profile ? <Link className="mp-primary" to="/account/login">Войти в KABAN GAMES</Link>
        : error ? <p className="mp-error" role="alert">{error}</p> : <>
          <div className="mp-profile-name"><Avatar id={profile.avatar}/><h2>{profile.nickname}</h2></div>
          <dl className="mp-stats">{Object.entries({
            'Партий': stats.matches, 'Побед': stats.wins, 'Поражений': stats.losses, 'Ничьих': stats.draws, 'Доля побед': `${percent}%`,
          }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <div className="mp-level">
            <strong>Уровень {value.progress.level}</strong>
            <progress aria-label="Опыт до следующего уровня" value={value.progress.xp % 100} max={100}/>
            <small>{value.progress.xp % 100} / 100 XP до следующего уровня</small>
          </div>
          <h2>История партий</h2>
          {value.history.length ? <ul className="mp-room-list">{value.history.map(match => <li key={match.match_id}>
            <div><strong>{match.room_title}</strong><small>{new Date(match.finished_at).toLocaleDateString('ru-RU')} · {RULES[match.rules]}</small></div>
            <div><strong>{OUTCOMES[match.outcome]}</strong><small>{money(match.capital)}</small></div>
          </li>)}</ul> : <p>Тут появятся результаты завершённых партий.</p>}
        </>}
    </section>
  </main>
}

function RoomLobby({game, data, room, action, busy, toggleReady, managePlayer, leave}) {
  const [copied, setCopied] = useState(false)
  const occupied = 1 + data.players.length + game.bots
  const capacity = game.settings.seats
  const invite = `${location.origin}/monopoly?code=${room.code}`
  return <section className="mp-panel mp-lobby">
    <h1>{game.settings.title}</h1>
    <p>{RULES[game.settings.rules]} · {game.settings.seconds} с · {game.settings.public ? 'Открытая комната' : 'По коду'}</p>
    <div className="mp-invite"><strong>{room.code}</strong>
      {!room.seat && <button onClick={async () => {
        try {await navigator.clipboard.writeText(invite); setCopied(true)} catch {setCopied(false)}
      }}>{copied ? 'Ссылка скопирована' : 'Скопировать приглашение'}</button>}
    </div>
    <h2>Места {occupied} / {capacity}</h2>
    <ul className="mp-room-list">
      <li><strong>{data.host_name}</strong><small>Ведущий · готов</small></li>
      {data.players.map(player => <li key={player.id}>
        <div><strong>{player.name}</strong><small>{player.ready ? 'Готов' : 'Ждём готовности'}{!player.connected && ' · отошёл'}</small></div>
        {room.host && <div className="mp-inline">
          <button disabled={busy} onClick={() => managePlayer(player, 'transfer')}>Передать ведение</button>
          <button disabled={busy} onClick={() => managePlayer(player, 'kick')}>Исключить</button>
        </div>}
      </li>)}
      {Array.from({length:game.bots}, (_, i) => <li key={i}><strong>Бот {i + 1}</strong><small>Готов</small></li>)}
      {Array.from({length:capacity - occupied}, (_, i) => <li key={`free-${i}`}><small>Свободное место</small></li>)}
    </ul>
    <div className="mp-inline">
      {room.host ? <>
        <button disabled={busy || occupied >= capacity} onClick={() => action('add_bot')}>Добавить бота</button>
        <button disabled={busy || game.bots === 0} onClick={() => action('remove_bot')}>Убрать бота</button>
        <button className="mp-primary" disabled={busy || occupied !== capacity || data.players.some(p => !p.ready)}
          onClick={() => action('start')}>Начать партию</button>
      </> : <button className="mp-primary" disabled={busy} onClick={toggleReady}>{data.me_ready ? 'Готов ✓' : 'Я готов'}</button>}
      <button onClick={leave}>Выйти</button>
    </div>
  </section>
}

function tilePosition(index) {
  if (index <= 10) return [11, 11 - index]
  if (index <= 20) return [21 - index, 1]
  if (index <= 30) return [1, index - 19]
  return [index - 29, 11]
}

function Board({game, selected, onSelect}) {
  const active = game.players[game.active]
  const [joinedTurn] = useState(game.dice ? game.turn : null)
  const activeTile = game.board[active.position]
  const board = useRef(null)
  const previousPositions = useRef(game.players.map(player => player.position))
  useLayoutEffect(() => {
    const cells = board.current.querySelectorAll('.mp-tile')
    const positions = game.players.map(player => player.position)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const [seat, end] of positions.entries()) {
        const start = previousPositions.current[seat]
        if (start === end || game.players[seat].eliminated) continue
        const token = cells[end].querySelector(`[data-seat="${seat}"]`)
        if (!token) continue
        const target = cells[end].getBoundingClientRect()
        const steps = (end - start + cells.length) % cells.length
        const through = steps <= 12 ? Array.from({length:steps}, (_, i) => (start + i) % cells.length) : [start]
        const frames = through.map(index => {
          const source = cells[index].getBoundingClientRect()
          return {transform:`translate(${source.x - target.x}px,${source.y - target.y}px)`}
        })
        token.animate([...frames, {transform:'none'}], {duration:Math.min(650, 180 + steps * 40), easing:'ease-out'})
      }
    }
    previousPositions.current = positions
  }, [game.players])
  return <section ref={board} className="mp-board" aria-label="Карта города">
    {game.board.map((tile, index) => {
      const [row, column] = tilePosition(index)
      const asset = game.assets[index]
      return <button key={index} className={`mp-tile mp-${tile.kind}${index % 10 === 0 ? ' mp-corner' : ''}`} onClick={() => onSelect(index)}
        aria-label={`${tile.name}${tile.price ? `, ${money(tile.price)}` : ''}`}
        aria-pressed={selected === index}
        style={{gridRow:row, gridColumn:column, '--group':game.groups[tile.group]?.[1], '--owner':COLORS[asset?.owner]}}>
        {PROPERTY_MARKS[index]
          ? <svg className="mp-tile-mark" viewBox="0 0 24 24" aria-hidden="true">
            <path d={PROPERTY_MARKS[index]}/>
          </svg>
          : <span className="mp-tile-icon" aria-hidden="true">{tile.icon}</span>}
        <span className="mp-tile-name">{tile.name}</span>
        {tile.price && <small className="mp-price">{tile.price}<span> ₭</span></small>}
        {asset?.level > 0 && <span className="mp-upgrades" aria-label={`Улучшений: ${asset.level}`}>◆ {asset.level}</span>}
        <span className="mp-tokens">{game.players.map((player, seat) =>
          player.position === index && !player.eliminated
            ? <i key={seat} data-seat={seat} className={`mp-token${seat === game.active ? ' is-active' : ''}`} style={{background:COLORS[seat]}} title={player.name}/>
            : null)}</span>
      </button>
    })}
    <div className="mp-board-center">
      <div className="mp-center-skyline" aria-hidden="true">▂ ▃ ▆ ▅ ▇ ▃ ▂</div>
      <p>Ход {game.turn} из {game.max_turns}</p>
      <h2>{game.phase === 'finished' ? 'Партия завершена' : active.name}</h2>
      <span>{activeTile.name}</span>
      {game.dice && <Dice key={game.turn} values={game.dice} animate={game.turn !== joinedTurn}/>}
      {game.chance_notice && <div className="mp-chance-notice" role="status">
        <strong>Шанс · {game.chance_notice.player}</strong>
        <span>{game.chance_notice.text}</span>
      </div>}
    </div>
  </section>
}

function Clock({deadline}) {
  const [now, setNow] = useState(Date.now() / 1000)
  useEffect(() => {
    if (!deadline) return
    const timer = setInterval(() => setNow(Date.now() / 1000), 250)
    return () => clearInterval(timer)
  }, [deadline])
  return deadline ? <span className="mp-clock">{Math.max(0, Math.ceil(deadline - now))} с</span> : null
}

function Auction({game, action, busy}) {
  const {auction, legal} = game
  const player = game.players[auction.leader]
  return <section className="mp-panel mp-action" aria-label="Аукцион">
    <h2>Аукцион <Clock deadline={game.deadline}/></h2>
    <strong>{game.board[auction.tile].name}</strong>
    <p>{player ? `${player.name} · ${money(auction.price)}` : `Начальная цена ${money(auction.price)}`}</p>
    {legal.bid ? <form className="mp-form" onSubmit={event => {
      event.preventDefault()
      action('bid', {price:Number(new FormData(event.currentTarget).get('price'))})
    }}>
      <label>Ставка<input key={legal.bid} name="price" type="number" min={legal.bid} max={game.players[game.me].cash}
        step="1" required defaultValue={legal.bid}/></label>
      <div className="mp-inline"><button className="mp-primary" disabled={busy}>Поставить</button>
        <button type="button" disabled={busy} onClick={() => action('pass')}>Пас</button></div>
    </form> : <p>Ждём ставки участников.</p>}
  </section>
}

function Trade({game, action, busy}) {
  const {deal, legal} = game
  const [buyer, setBuyer] = useState(null)
  const buyers = game.players.map((player, seat) => ({...player, seat}))
    .filter(player => player.seat !== game.me && !player.eliminated)
  const activeBuyer = buyers.find(player => player.seat === buyer) ?? buyers[0]
  if (deal) return <div className="mp-offer">
    <strong>{game.board[deal.tile].name}</strong>
    <small>Взамен {[
      deal.take_tile ? game.board[deal.take_tile].name : null,
      deal.price ? money(deal.price) : null,
    ].filter(Boolean).join(' + ')}</small>
    <small>{game.players[deal.seller].name} → {game.players[deal.buyer].name}</small>
    <div className="mp-inline">
      {legal.decline && <><button disabled={busy || !legal.accept} onClick={() => action('accept')}>Принять</button>
        <button disabled={busy} onClick={() => action('decline')}>Отклонить</button></>}
      {legal.cancel && <button disabled={busy} onClick={() => action('cancel')}>Отозвать</button>}
    </div>
  </div>
  if (!legal.offer?.length || !activeBuyer) return null
  return <details className="mp-offer">
    <summary>Предложить сделку</summary>
    <form className="mp-form" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      action('offer', {tile:fields.get('tile'), target:Number(fields.get('target')),
        price:Number(fields.get('price')), take_tile:fields.get('take_tile') || null})
    }}>
      <label>Объект<select name="tile">{legal.offer.map(tile => <option key={tile} value={tile}>{game.board[tile].name}</option>)}</select></label>
      <label>Игрок<select name="target" value={activeBuyer.seat} onChange={event => setBuyer(Number(event.target.value))}>
        {buyers.map(player => <option key={player.seat} value={player.seat}>{player.name}</option>)}
      </select></label>
      <label>Объект взамен<select key={activeBuyer.seat} name="take_tile">
        <option value="">Только деньги</option>
        {Object.entries(game.assets).filter(([, asset]) => asset.owner === activeBuyer.seat)
          .map(([id]) => <option key={id} value={id}>{game.board[id].name}</option>)}
      </select></label>
      <label>Деньги<input name="price" type="number" min="0" max="100000" defaultValue="0" required/></label>
      <button disabled={busy}>Предложить</button>
    </form>
  </details>
}

function Actions({game, busy, action, onSelect}) {
  const {legal, phase} = game
  const myTurn = game.me === game.active
  if (phase === 'auction') return <Auction game={game} busy={busy} action={action}/>
  const active = game.players[game.active]
  const tile = game.board[active.position]
  return <section className="mp-panel mp-action">
    <h2>{phase === 'finished' ? 'Итоги' : myTurn ? 'Твой ход' : `Ходит ${active.name}`} <Clock deadline={game.deadline}/></h2>
    {phase === 'finished' && <p>{game.winners.length > 1 ? 'Ничья. ' : 'Победа. '}{game.winners.map(seat => game.players[seat].name).join(', ')}</p>}
    {legal.roll && <button className="mp-primary" disabled={busy} onClick={() => action('roll')}>Бросить кубики</button>}
    {legal.release && <button disabled={busy} onClick={() => action('release')}>Использовать карту освобождения</button>}
    {legal.bail && <button disabled={busy} onClick={() => action('bail')}>Выйти из тюрьмы за {money(game.bail)}</button>}
    {myTurn && phase === 'buy' && <>
      <p><strong>{tile.name}</strong> · аренда {money(tile.rent)}</p>
      <div className="mp-inline">
        <button className="mp-primary" disabled={busy || !legal.buy} onClick={() => action('buy')}>Купить за {money(tile.price)}</button>
        <button disabled={busy} onClick={() => action('auction')}>На аукцион</button>
      </div>
    </>}
    {myTurn && phase === 'debt' && <div className="mp-offer">
      <strong>К оплате {money(game.debt.amount)}</strong>
      <p>Продай объекты банку, чтобы собрать нужную сумму.</p>
      <div className="mp-inline">
        <button disabled={busy || !legal.pay} onClick={() => action('pay')}>Оплатить долг</button>
        <button disabled={busy || !legal.bankrupt} onClick={() => {
          if (window.confirm('Объявить банкротство и завершить участие?')) action('bankrupt')
        }}>Банкротство</button>
      </div>
    </div>}
    {legal.sell?.length > 0 && <details className="mp-offer" open={phase === 'debt' ? true : undefined}>
      <summary>Мои объекты</summary>
      <ul className="mp-room-list">{legal.sell.map(id => <li key={id}><strong>{game.board[id].name}</strong>
        <button onClick={() => onSelect(Number(id))}>Открыть</button></li>)}</ul>
    </details>}
    {phase !== 'finished' && <Trade game={game} action={action} busy={busy}/>}
    {legal.end && <button className="mp-primary" disabled={busy} onClick={() => action('end')}>Завершить ход</button>}
  </section>
}

function Asset({game, selected, close, action, busy}) {
  const tile = game.board[selected]
  const asset = game.assets[selected]
  const id = String(selected)
  const {legal} = game
  return <CaseDialog title={tile.name} onClose={close}>
    <div className="mp-form">
      {tile.price ? <>
        <p>{game.groups[tile.group][0]} · цена {money(tile.price)} · базовая аренда {money(tile.rent)}</p>
        <p>{asset ? `Владелец: ${game.players[asset.owner].name}. Улучшений: ${asset.level} из 3.` : 'Свободный объект.'}</p>
        <div className="mp-inline">
          {legal.upgrade?.includes(id) && <button disabled={busy} onClick={() => action('upgrade',{tile:id})}>Улучшить за {money(tile.upgrade)}</button>}
          {legal.sell?.includes(id) && <button disabled={busy} onClick={() => action('sell',{tile:id})}>
            Продать за {money(Math.floor((tile.price + asset.level * tile.upgrade) / 2))}
          </button>}
        </div>
      </> : <p>{tile.description ?? {tax:'Городской сбор — 80 ₭.', bonus:'Премия — 65 ₭.'}[tile.kind]}</p>}
    </div>
  </CaseDialog>
}

function Feed({game, busy, action}) {
  const [tab, setTab] = useState('journal')
  const [message, setMessage] = useState('')
  return <section className="mp-panel mp-feed">
    <div className="mp-inline">
      <button aria-pressed={tab === 'journal'} onClick={() => setTab('journal')}>Журнал</button>
      <button aria-pressed={tab === 'chat'} onClick={() => setTab('chat')}>Чат ({game.chat.length})</button>
    </div>
    {tab === 'journal' ? <ul aria-label="События партии">{game.log.slice().reverse().map((item, i) => <li key={i}>{item}</li>)}</ul>
      : <><ul aria-label="Сообщения">{game.chat.slice().reverse().map(item => <li key={item.id}><strong>{item.name}</strong> {item.text}</li>)}</ul>
        <form className="mp-inline" onSubmit={async event => {
          event.preventDefault()
          if (message.trim() && await action('chat', {text:message})) setMessage('')
        }}><input aria-label="Сообщение" placeholder="Сообщение" maxLength={300} value={message} onChange={event => setMessage(event.target.value)}/>
          <button disabled={busy || !message.trim()}>Отправить</button></form></>}
  </section>
}

export function MonopolyGame({room, data, onAction, toggleReady, managePlayer, busy, leave, error}) {
  const [selected, setSelected] = useState(null)
  const [rules, setRules] = useState(false)
  const game = data?.monopoly
  if (!game) return <main className="mp-app"><p role="status">Подключаемся к партии…</p></main>
  const action = (name, fields) => onAction({action:name, match_id:game.id, rev:game.rev, ...fields})
  return <main className="mp-app">
    <Nav room={room} city={game}/>
    {error && <p className="mp-error" role="alert">{error}</p>}
    {game.phase === 'lobby' ? <RoomLobby {...{game, data, room, action, busy, toggleReady, managePlayer, leave}}/>
      : <>
        <div className="mp-match-title"><h1>{game.settings.title}</h1><div className="mp-inline">
          <button onClick={() => setRules(true)}>Правила</button><button onClick={leave}>Выйти</button>
        </div></div>
        <div className="mp-match">
          <section className="mp-player-panel"><h2>Игроки</h2><ul className="mp-players">
              {game.players.map((player, seat) => <li key={seat} style={{'--player':COLORS[seat]}} className={game.active === seat ? 'is-active' : undefined}>
                <div className="mp-player-avatar"><Avatar id={player.avatar} fallback={player.name.slice(0, 1).toUpperCase()}/></div>
                <strong>{player.name}{game.me === seat ? ' · ты' : ''}</strong>
                <small>{player.eliminated ? 'Банкрот' : player.detained ? 'В тюрьме' : player.resigned ? 'Заменён ботом' : player.bot ? 'Бот' : ''}</small>
                <span>{money(game.phase === 'finished' ? player.worth : player.cash)}</span>
              </li>)}
          </ul></section>
          <Board key={game.id} game={game} selected={selected} onSelect={setSelected}/>
          <Actions {...{game, busy, action}} onSelect={setSelected}/>
          <Feed {...{game, busy, action}}/>
        </div>
        {selected !== null && <Asset {...{game, selected, busy}} action={async (...args) => {
          if (await action(...args)) setSelected(null)
        }} close={() => setSelected(null)}/>}
        {rules && <CaseDialog title="Правила города" onClose={() => setRules(false)}>
          <p>Бросай два кубика. Дубль даёт следующий ход подряд, а третий дубль отправляет в тюрьму. Свободный объект можно купить или отправить на общий аукцион. Чужой объект требует аренду.</p>
          <p>Собери группу, чтобы удвоить базовую аренду и открыть до трёх улучшений на каждом объекте. В свой ход можно продать объект банку или предложить сделку игроку.</p>
          <p>Если не хватает на платёж, продай имущество. При банкротстве кредитор получает оставшиеся активы. Побеждает последний действующий игрок или самый богатый к лимиту ходов. Равный капитал означает ничью.</p>
        </CaseDialog>}
      </>}
  </main>
}
