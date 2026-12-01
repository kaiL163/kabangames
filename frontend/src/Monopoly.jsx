import React, {useContext, useEffect, useLayoutEffect, useRef, useState} from 'react'
import {Link, useNavigate, useSearchParams} from 'react-router-dom'
import {AccountLink, Avatar, useAccount} from './Account.jsx'
import {CaseDialog} from './DetectiveUI.jsx'
import CameraStrip, {CameraContext, CameraTile} from './CameraStrip.jsx'
import {DiceThrow, Die, MotionToggle, SoundToggle, THROW_MS} from './MonopolyDice.jsx'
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
// The same money format everywhere, as on the board tags and in the server log: 15,000k.
const money = value => `${Number(value).toLocaleString('en-US')}k`
const short = money
const roomPath = code => `/lobby/${code}/game/monopoly`
const KIND_LABELS = {start: 'Старт', event: 'Шанс', tax: 'Городской сбор', bonus: 'Премия', detention: 'Тюрьма',
  inspection: 'Арест', rest: 'Парк'}
const KIND_TEXT = {tax: 'Заплати в казну 1,000k.', bonus: 'Получи из казны 650k.'}
const groupTiles = (game, group) => game.board.flatMap((tile, index) => tile.group === group ? [String(index)] : [])
const ownsGroup = (game, owner, group) => groupTiles(game, group).every(id => game.assets[id]?.owner === owner)
// Mirrors backend rent_for(): stations by how many the owner holds, utilities by the dice, streets by group and upgrades.
const STATION_RENT = [250, 500, 1000, 2000]
const UTILITY_FACTOR = [40, 100]
const ownedIn = (game, owner, group) => groupTiles(game, group).filter(id => game.assets[id]?.owner === owner).length
function rentFor(game, index) {
  const tile = game.board[index]
  const asset = game.assets[index]
  if (!asset || !tile.rent) return null
  const owned = ownedIn(game, asset.owner, tile.group)
  if (tile.special === 'station') return STATION_RENT[Math.min(owned, 4) - 1]
  if (tile.special === 'utility') return `🎲×${UTILITY_FACTOR[Math.min(owned, 2) - 1]}`
  if (asset.level) return tile.rents[Math.min(asset.level, 5)]
  return tile.rent * (ownsGroup(game, asset.owner, tile.group) ? 2 : 1)
}
const rentText = value => typeof value === 'number' ? money(value) : `сумма кубиков ${value.slice(2)}`
// Picture for every board cell: its number in the 8×5 sheet /images/monopoly-tiles.webp (the prison keeps its bars).
const TILE_PICTURES = {0: 39, 1: 0, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 11: 10, 12: 11, 13: 12, 14: 13, 15: 14,
  16: 15, 17: 16, 18: 17, 19: 18, 20: 29, 21: 28, 22: 27, 23: 26, 24: 25, 25: 24, 26: 23, 27: 20, 28: 21, 29: 22, 30: 19,
  31: 36, 32: 35, 33: 32, 34: 34, 35: 33, 36: 2, 37: 31, 38: 30, 39: 37}
const MODES = {
  classic: {label: 'Классика', note: '15,000k на старте. Играем, пока не останется один игрок.',
    icon: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm1.5 4.5h.01m7 0h.01M12 12h.01m-3.5 3.5h.01m7 0h.01'},
  fast: {label: 'Быстрая партия', note: '10,000k на старте и 7 ходов на выкуп залога. Меньше денег — быстрее банкротства.',
    icon: 'M13 3 5 13h6l-1 8 8-10h-6l1-8Z'},
}
const BOT_ICON = 'M9 4h6m-3 0v3M6 7h12a2 2 0 0 1 2 2v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a2 2 0 0 1 2-2Zm3 5h.01M15 12h.01M9.5 16h5'

function ModeIcon({rules}) {
  return <span className={`mp-mode-icon mp-mode-${rules}`} aria-hidden="true">
    <svg viewBox="0 0 24 24"><path d={MODES[rules]?.icon ?? MODES.classic.icon}/></svg>
  </span>
}

function ModeBadge({rules}) {
  return <span className={`mp-mode mp-mode-${rules}`}><ModeIcon rules={rules}/>{MODES[rules]?.label ?? RULES[rules]}</span>
}

function Face({avatar, name, bot = false, online, color}) {
  return <span className={`mp-face${bot ? ' is-bot' : ''}`} style={color ? {'--ring': color} : undefined}>
    {bot ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={BOT_ICON}/></svg>
      : <Avatar id={avatar} fallback={name.slice(0, 1).toUpperCase()}/>}
    {online !== undefined && <i className={`mp-online${online ? '' : ' is-away'}`} title={online ? 'В сети' : 'Отошёл'}/>}
  </span>
}

function Segmented({label, name, options, value, onChange, format = String}) {
  return <fieldset className="mp-segmented"><legend>{label}</legend><div>
    {options.map(option => <label key={option}>
      <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)}/>
      <span>{format(option)}</span>
    </label>)}
  </div></fieldset>
}

function RoomHead({rules, title, seconds, children}) {
  return <div className="mp-room-head">
    <ModeBadge rules={rules}/>
    <strong className="mp-room-title">{title}</strong>
    <span className="mp-chip">{seconds} с на ход</span>
    {children}
  </div>
}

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
  const [rules, setRules] = useState('classic')
  const [seats, setSeats] = useState(4)
  const [seconds, setSeconds] = useState(60)
  const [secret, setSecret] = useState(false)
  return <CaseDialog title="Новая партия" onClose={close} className="mp-create-dialog">
    <form className="mp-create" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      create(fields.get('name'), 'monopoly', {title: fields.get('title'), seats, rules, seconds, public: !secret})
    }}>
      <fieldset className="mp-create-modes"><legend>Правила</legend>
        {Object.entries(MODES).map(([id, mode]) => <label key={id} className="mp-mode-option">
          <input type="radio" name="rules" value={id} checked={rules === id} onChange={() => setRules(id)}/>
          <ModeIcon rules={id}/><strong>{mode.label}</strong><small>{mode.note}</small>
        </label>)}
      </fieldset>
      <div className="mp-create-settings">
        <h3>{MODES[rules].label}</h3>
        <Segmented label="Игроки" name="seats" options={[2, 3, 4]} value={seats} onChange={setSeats}/>
        <Segmented label="Время на ход" name="seconds" options={[30, 60, 90]} value={seconds} onChange={setSeconds}
          format={value => `${value} с`}/>
        <h4>Настройки комнаты</h4>
        <label className="mp-field">Название<input name="title" maxLength={42} required defaultValue="Городская партия"/></label>
        <label className="mp-field">Твоё имя<input name="name" maxLength={20} required defaultValue={profile?.nickname || ''}/></label>
        <label className="mp-switch">
          <span>Приватная комната<small>Не видна в списке, вход только по коду</small></span>
          <input type="checkbox" role="switch" checked={secret} onChange={event => setSecret(event.target.checked)}/>
        </label>
        {error && <p className="mp-error" role="alert">{error}</p>}
        <button className="mp-primary" disabled={busy}>Создать комнату</button>
      </div>
    </form>
  </CaseDialog>
}

function ProgressCard({profile}) {
  const {value, error} = useMonopolyData('profile')
  const xp = value?.progress.xp ?? 0
  return <section className="mp-card mp-progress">
    <div className="mp-card-head"><h2>Твой прогресс</h2><Link to="/monopoly/profile">подробнее</Link></div>
    <div className="mp-progress-who">
      <Face avatar={profile.avatar} name={profile.nickname}/>
      <div><strong>{profile.nickname}</strong>
        <small>{value ? `Уровень ${value.progress.level}` : error ? 'Статистика недоступна' : 'Загружаем…'}</small></div>
    </div>
    {value && <>
      <div className="mp-xp" role="progressbar" aria-label="Опыт до следующего уровня" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={xp % 100}><span style={{width: `${xp % 100}%`}}/></div>
      <small className="mp-xp-note">ещё {100 - xp % 100} XP до уровня {value.progress.level + 1}</small>
      <dl className="mp-mini-stats">
        <div><dt>партий</dt><dd>{value.stats.matches}</dd></div>
        <div><dt>побед</dt><dd>{value.stats.wins}</dd></div>
      </dl>
    </>}
  </section>
}

function WaitingRoom({item, disabled, onJoin}) {
  return <li className="mp-wait-row">
    <RoomHead rules={item.rules} title={item.title} seconds={item.seconds}>
      <span className="mp-chip">{item.occupied} / {item.seats}</span>
    </RoomHead>
    <div className="mp-seats">
      {(item.participants || []).map((player, index) => <div className="mp-seat" key={index}>
        <Face avatar={player.avatar} name={player.name} bot={player.bot}/>
        <span className="mp-seat-name">{player.name}</span>
      </div>)}
      {Array.from({length: item.free}, (_, index) => <button type="button" className="mp-seat mp-seat-free" key={index}
        disabled={disabled} onClick={onJoin} aria-label={`Присоединиться к партии «${item.title}»`}>
        <span className="mp-plus" aria-hidden="true"/><span>присоединиться</span>
      </button>)}
    </div>
  </li>
}

export function MonopolyHub({room, data, city, create, join, onAction, toggleReady, managePlayer, leave, busy, error}) {
  const navigate = useNavigate()
  useEffect(() => {
    if (room && city && city.phase !== 'lobby') navigate(roomPath(room.code), {replace:true})
  }, [room, city?.phase, navigate])
  const {profile, loading: accountLoading} = useAccount()
  const [search] = useSearchParams()
  const [code, setCode] = useState(search.get('code')?.toUpperCase().slice(0, 4) || '')
  const [creating, setCreating] = useState(false)
  // Close the create dialog once the new room exists; it used to stay open over the lobby.
  useEffect(() => {
    if (room) setCreating(false)
  }, [room])
  const {value: waiting, loading, error: listError} = useMonopolyData('rooms', true)
  const resume = room && !city ? `/lobby/${room.code}` : null
  const ownLobby = room && city?.phase === 'lobby' && data
  const lobbyAction = (name, fields) => onAction({action:name, match_id:city.id, rev:city.rev, ...fields})
  const others = (waiting || []).filter(item => !(ownLobby && item.code === room.code))
  const guestName = () => profile?.nickname || `Гость ${Math.floor(1000 + Math.random() * 9000)}`
  return <main className="mp-app mp-hub">
    <Nav room={room} city={city}/>
    <div className="mp-hub-layout">
      <aside className="mp-side">
        {profile ? <ProgressCard profile={profile}/> : <section className="mp-card mp-progress">
          <div className="mp-card-head"><h2>Твой прогресс</h2></div>
          <p>Войди в аккаунт KABAN GAMES, чтобы копить опыт и видеть историю партий.</p>
          {!accountLoading && <Link className="mp-primary" to="/account/login">Войти</Link>}
        </section>}
        <section className="mp-card">
          <div className="mp-card-head"><h2>Вход по коду</h2></div>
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
        <section className="mp-card mp-tips">
          <div className="mp-card-head"><h2>Как играть</h2></div>
          <ol>
            <li>Бросай кубики и покупай свободные объекты или отправляй их на аукцион.</li>
            <li>Собери всю группу — аренда удвоится и откроются улучшения.</li>
            <li>Нажми на карточку соперника, чтобы предложить обмен.</li>
          </ol>
        </section>
      </aside>
      <div className="mp-main">
        <section className="mp-hero theme-keep">
          <div>
            <h1>Монополия</h1>
            <p className="mp-hero-copy">Покупай кварталы, торгуй с друзьями и развивай свой город.</p>
            {resume ? <Link className="mp-primary" to={resume}>Вернуться в свою комнату</Link>
              : !room && <button className="mp-primary" onClick={() => setCreating(true)}>Создать партию</button>}
          </div>
          <img src="/images/monopoly-boar.webp" alt=""/>
        </section>
        <section className="mp-card mp-waiting">
          <div className="mp-card-head mp-waiting-head">
            <h2>Ожидают игры</h2>
            {!room && <button className="mp-accent" onClick={() => setCreating(true)}>Создать игру</button>}
          </div>
          {loading && <p className="mp-waiting-note" role="status">Загружаем партии…</p>}
          {listError && <p role="alert" className="mp-error">{listError}</p>}
          <ul className="mp-wait-list">
            {ownLobby && <li className="mp-wait-row is-own"><RoomLobby game={city} data={data} room={room} action={lobbyAction}
              busy={busy} toggleReady={toggleReady} managePlayer={managePlayer} leave={leave}/></li>}
            {others.map(item => <WaitingRoom key={item.code} item={item} disabled={Boolean(room) || busy || accountLoading}
              onJoin={() => join(item.code, guestName(), 'monopoly')}/>)}
          </ul>
          {waiting && !others.length && !ownLobby && <p className="mp-waiting-note">Сейчас открытых комнат нет. Создай свою и пригласи друзей.</p>}
        </section>
      </div>
    </div>

    {creating && <CreateParty close={() => setCreating(false)} create={create} busy={busy} error={error}/>}
  </main>
}

export function MonopolyProfile({room, city}) {
  const {profile, loading: accountLoading} = useAccount()
  const {value, loading, error} = useMonopolyData('profile')
  const stats = value?.stats
  const percent = stats?.matches ? Math.round(stats.wins / stats.matches * 100) : 0
  const xp = value?.progress.xp ?? 0
  return <main className="mp-app mp-profile-page">
    <Nav room={room} city={city}/>
    {accountLoading || loading ? <p className="mp-card" role="status">Загружаем профиль…</p>
      : !profile ? <section className="mp-card mp-profile-guest"><h1>Профиль в «Монополии»</h1>
        <p>Войди в аккаунт, чтобы видеть статистику и историю партий.</p>
        <Link className="mp-primary" to="/account/login">Войти в KABAN GAMES</Link></section>
      : error ? <p className="mp-error" role="alert">{error}</p> : <>
        <section className="mp-profile-hero">
          <Face avatar={profile.avatar} name={profile.nickname}/>
          <div className="mp-profile-info">
            <h1>{profile.nickname}</h1>
            <p className="mp-rank"><span className="mp-level-badge" aria-hidden="true">{value.progress.level}</span>Уровень {value.progress.level} в «Монополии»</p>
            <dl className="mp-big-stats">{[
              ['партий', stats.matches], ['побед', stats.wins], ['ничьих', stats.draws], ['доля побед', `${percent}%`],
            ].map(([label, number]) => <div key={label}><dd>{number}</dd><dt>{label}</dt></div>)}</dl>
          </div>
        </section>
        <div className="mp-profile-grid">
          <section className="mp-card mp-history">
            <div className="mp-card-head"><h2>История партий <span className="mp-count">{value.history.length}</span></h2></div>
            {value.history.length ? <ul>{value.history.map(match => <li key={match.match_id}>
              <ModeIcon rules={match.rules}/>
              <div><strong>{match.room_title}</strong>
                <small>{new Date(match.finished_at).toLocaleDateString('ru-RU')} · {RULES[match.rules]}</small></div>
              <div className="mp-history-result"><span className={`mp-outcome mp-outcome-${match.outcome}`}>{OUTCOMES[match.outcome]}</span>
                <small>{money(match.capital)}</small></div>
            </li>)}</ul> : <p className="mp-waiting-note">Тут появятся результаты завершённых партий.</p>}
          </section>
          <aside className="mp-card mp-level-card">
            <span className="mp-level-badge is-large" aria-hidden="true">{value.progress.level}</span>
            <div>
              <strong>Уровень {value.progress.level}</strong>
              <div className="mp-xp" role="progressbar" aria-label="Опыт до следующего уровня" aria-valuemin={0}
                aria-valuemax={100} aria-valuenow={xp % 100}><span style={{width: `${xp % 100}%`}}/></div>
              <small>{100 - xp % 100} XP до уровня {value.progress.level + 1}</small>
              <p>Опыт: 10 за партию, ещё 10 за победу и 5 за ничью.</p>
            </div>
          </aside>
        </div>
      </>}
  </main>
}

function RoomLobby({game, data, room, action, busy, toggleReady, managePlayer, leave}) {
  const [copied, setCopied] = useState(false)
  const occupied = 1 + data.players.length + game.bots
  const capacity = game.settings.seats
  const invite = `${location.origin}/monopoly?code=${room.code}`
  const free = capacity - occupied
  const waitingFor = data.players.filter(player => !player.ready).length
  return <div className="mp-own-room">
    <RoomHead rules={game.settings.rules} title={game.settings.title} seconds={game.settings.seconds}>
      <span className="mp-chip">{occupied} / {capacity}</span>
      <span className="mp-chip">{game.settings.public ? 'Открытая' : 'По коду'}</span>
      <span className="mp-chip is-own">Твоя комната</span>
    </RoomHead>
    <ul className="mp-seats" aria-label={`Места: занято ${occupied} из ${capacity}`}>
      <li className="mp-seat"><Face avatar={data.host_avatar} name={data.host_name} online/>
        <span className="mp-seat-name">{data.host_name}</span><small className="is-ready">ведущий</small></li>
      {data.players.map(player => <li className="mp-seat" key={player.id}>
        <Face avatar={player.avatar} name={player.name} online={player.connected}/>
        <span className="mp-seat-name">{player.name}</span>
        <small className={player.ready ? 'is-ready' : undefined}>{player.ready ? 'готов' : 'не готов'}</small>
        {room.host && <details className="mp-lobby-player-menu"><summary aria-label={`Действия для ${player.name}`}>⋯</summary><div>
          <button disabled={busy} onClick={() => managePlayer(player, 'transfer')}>Передать ведение</button>
          <button disabled={busy} onClick={() => managePlayer(player, 'kick')}>Исключить</button>
        </div></details>}
      </li>)}
      {Array.from({length: game.bots}, (_, i) => <li className="mp-seat" key={`bot-${i}`}>
        <Face bot name={`Бот ${i + 1}`}/><span className="mp-seat-name">Бот {i + 1}</span><small className="is-ready">готов</small>
      </li>)}
      {Array.from({length: free}, (_, i) => <li key={`free-${i}`}>{room.host
        ? <button type="button" className="mp-seat mp-seat-free" disabled={busy} onClick={() => action('add_bot')}>
          <span className="mp-plus" aria-hidden="true"/><span>добавить бота</span></button>
        : <span className="mp-seat mp-seat-free"><span className="mp-plus" aria-hidden="true"/><span>свободно</span></span>}
      </li>)}
    </ul>
    {!game.settings.public && <div className="mp-invite"><span>Код комнаты</span><strong>{room.code}</strong>
      {!room.seat && <button onClick={async () => {
        try {await navigator.clipboard.writeText(invite); setCopied(true)} catch {setCopied(false)}
      }}>{copied ? 'Ссылка скопирована' : 'Скопировать приглашение'}</button>}
    </div>}
    <div className="mp-room-actions">
      <p className="mp-room-status" role="status">{free ? `Свободных мест: ${free}. Позови друзей или добавь ботов.`
        : waitingFor ? `Ждём готовности: ${waitingFor}.` : 'Все на месте — можно начинать.'}</p>
      {room.host ? <>
        {game.bots > 0 && <button disabled={busy} onClick={() => action('remove_bot')}>Убрать бота</button>}
        <button className="mp-primary" disabled={busy || occupied !== capacity || data.players.some(p => !p.ready)}
          onClick={() => action('start')}>Начать партию</button>
      </> : <button className="mp-primary" disabled={busy} onClick={toggleReady}>{data.me_ready ? 'Готов ✓' : 'Я готов'}</button>}
      <button onClick={leave}>Выйти</button>
    </div>
  </div>
}

// Timings match DICE_SECONDS and STEP_SECONDS in backend/monopoly.py, so bots wait for the walk to finish.
const DICE_MS = THROW_MS
const STEP_MS = 240
// JUMP_SECONDS: the token rests on Chance or Arrest, then flies to jail or Start.
const HOLD_MS = 600
const FLY_MS = 700
const JUMP_MS = HOLD_MS + FLY_MS
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
// last_roll defaults to the turn number before anyone rolls, so a roll is identified by turn and dice together.
const rollKey = game => game?.dice ? `${game.last_roll}:${game.dice.join('-')}` : null

export function BoarToken({color, title}) {
  return <svg className="mp-boar" viewBox="0 0 32 32" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
    <path d="M8.5 11 5 3.5l8 3.8M23.5 11 27 3.5l-8 3.8" fill={color} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="M16 5.5C9.6 5.5 5.5 10.4 5.5 16.4 5.5 22.6 10.2 27 16 27s10.5-4.4 10.5-10.6C26.5 10.4 22.4 5.5 16 5.5Z"
      fill={color} stroke="#fff" strokeWidth="1.6"/>
    <ellipse cx="16" cy="20.2" rx="6.2" ry="4.4" fill="#f7d9cf" stroke="#fff" strokeWidth=".8"/>
    <circle cx="13.7" cy="20.2" r="1.15" fill="#4a2e27"/><circle cx="18.3" cy="20.2" r="1.15" fill="#4a2e27"/>
    <path d="M9.2 20.8c-1.3 1.2-1.5 2.8-.8 4M22.8 20.8c1.3 1.2 1.5 2.8.8 4" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round"/>
    <circle cx="11.6" cy="13.6" r="1.5" fill="#1b1b1b"/><circle cx="20.4" cy="13.6" r="1.5" fill="#1b1b1b"/>
    <circle cx="12.1" cy="13.1" r=".45" fill="#fff"/><circle cx="20.9" cy="13.1" r=".45" fill="#fff"/>
  </svg>
}

function tilePosition(index) {
  if (index <= 10) return [1, index + 1]
  if (index <= 20) return [index - 9, 11]
  if (index <= 30) return [11, 31 - index]
  return [41 - index, 1]
}

function Board({game, selected, onSelect, trade, controls, children, notice = null, moving = false, serverNow = Infinity}) {
  const active = game.players[game.active]
  const [joinedRoll] = useState(rollKey(game))
  const activeTile = game.board[active.position]
  const board = useRef(null)
  const previousPositions = useRef(game.players.map(player => player.position))
  const previousRoll = useRef(rollKey(game))
  const tokenSpots = useRef({})
  useLayoutEffect(() => {
    const cells = board.current.querySelectorAll('.mp-tile')
    const positions = game.players.map(player => player.position)
    // Where every token is drawn now, relative to the board: a walk starts from the old spot, not from a tile centre.
    const origin = board.current.getBoundingClientRect()
    const spots = {}
    for (const token of board.current.querySelectorAll('.mp-token[data-seat]')) {
      const box = token.getBoundingClientRect()
      spots[token.dataset.seat] = [box.x - origin.x, box.y - origin.y]
    }
    const rolled = rollKey(game) !== previousRoll.current
    previousRoll.current = rollKey(game)
    // The walk shows where a token came from, so it always plays; with reduced motion it just skips the hops.
    if (!trade) {
      const calm = reducedMotion()
      for (const [seat, end] of positions.entries()) {
        const start = previousPositions.current[seat]
        if (start === end || game.players[seat].eliminated) continue
        const token = cells[end].querySelector(`[data-seat="${seat}"]`)
        if (!token) continue
        const target = cells[end].getBoundingClientRect()
        // Tile centres, not corners: corner tiles are larger than the others.
        const offset = index => {
          const source = cells[index].getBoundingClientRect()
          return [source.x + source.width / 2 - target.x - target.width / 2, source.y + source.height / 2 - target.y - target.height / 2]
        }
        // Chance or Arrest sends the token on: it walks to that tile first, rests, then flies to jail or Start.
        const landing = game.landing
        const via = rolled && landing && landing.seat === seat && landing.roll === game.last_roll && landing.tile !== end ? landing.tile : null
        const walkEnd = via ?? end
        const steps = (walkEnd - start + cells.length) % cells.length
        // Normal moves hop tile by tile; long jumps (arrest, Chance cards) fly in one arc.
        const path = steps <= 12 ? Array.from({length: steps + 1}, (_, i) => (start + i) % cells.length) : [start, walkEnd]
        const hop = calm ? 0 : Math.max(10, target.height * .45)
        const walkMs = steps <= 12 ? steps * STEP_MS : FLY_MS
        const total = walkMs + (via == null ? 0 : JUMP_MS)
        const frames = []
        const was = tokenSpots.current[seat], now = spots[seat]
        path.forEach((index, i) => {
          const [x, y] = i === 0 && was && now ? [was[0] - now[0], was[1] - now[1]] : offset(index)
          frames.push({transform: `translate(${x}px,${y}px)`, offset: i / (path.length - 1) * walkMs / total})
          if (i < path.length - 1) {
            const [nx, ny] = offset(path[i + 1])
            frames.push({transform: `translate(${(x + nx) / 2}px,${(y + ny) / 2 - hop * (path.length === 2 && steps > 12 ? 3 : 1)}px)`,
              offset: (i + .5) / (path.length - 1) * walkMs / total})
          }
        })
        if (via != null) {
          const [x, y] = offset(via)
          frames.push({transform: `translate(${x}px,${y}px)`, offset: (walkMs + HOLD_MS) / total})
          frames.push({transform: `translate(${x / 2}px,${y / 2 - (calm ? 0 : target.height * 1.4)}px)`, offset: (walkMs + HOLD_MS + FLY_MS / 2) / total})
          frames.push({transform: 'translate(0px,0px)', offset: 1})
        }
        token.animate(frames, {duration: total, delay: rolled ? DICE_MS : 0, easing: 'linear', fill: 'backwards'})
      }
    }
    previousPositions.current = positions
    tokenSpots.current = spots
  }, [game.players, trade])
  return <section ref={board} className="mp-board" aria-label="Карта города">
    {game.board.map((tile, index) => {
      const [row, column] = tilePosition(index)
      const asset = game.assets[index]
      const side = row === 1 ? 'top' : row === 11 ? 'bottom' : column === 1 ? 'left' : 'right'
      const picked = trade ? trade.tiles.includes(String(index)) : selected === index
      const canTrade = asset && [game.me, trade?.partner].includes(asset.owner)
      const rent = rentFor(game, index)
      return <button key={index} type="button" className={`mp-tile mp-${tile.kind} mp-edge-${side}${index % 10 === 0 ? ' mp-corner' : ''}${asset ? ' is-owned' : ''}${asset?.mortgage ? ' is-mortgaged' : ''}`}
        onClick={event => onSelect(index, event.currentTarget)}
        aria-label={`${tile.name}${asset ? `, владелец ${game.players[asset.owner].name}, аренда ${rentText(rent)}` : tile.price ? `, ${money(tile.price)}` : ''}`}
        aria-pressed={picked} disabled={Boolean(trade && !canTrade)}
        style={{gridRow:row, gridColumn:column, '--group':game.groups[tile.group]?.[1], '--owner':COLORS[asset?.owner]}}>
        <span className="mp-tile-face">
        {TILE_PICTURES[index] != null
          ? <span className="mp-tile-pic" aria-hidden="true" style={{'--x': TILE_PICTURES[index] % 8, '--y': Math.floor(TILE_PICTURES[index] / 8)}}/>
          : PROPERTY_MARKS[tile.art ?? index]
          ? <svg className="mp-tile-mark" viewBox="0 0 24 24" aria-hidden="true">
            <path d={PROPERTY_MARKS[tile.art ?? index]}/>
          </svg>
          : <span className="mp-tile-icon" aria-hidden="true">{tile.icon}</span>}
        <span className="mp-tile-name">{tile.name}</span>
        </span>
        {tile.price && (asset
          ? <small className="mp-price is-owned" title={`Аренда · ${game.players[asset.owner].name}`}>{typeof rent === 'number' ? short(rent) : rent}</small>
          : <small className="mp-price">{short(tile.price)}</small>)}
        {asset?.mortgage > 0 && <span className="mp-pledge" title={`В залоге: выкупить за ${asset.mortgage} ходов`}>🔒{asset.mortgage}</span>}
        {asset?.level > 0 && <span className={`mp-upgrades${asset.level >= 5 ? ' is-top' : ''}`} aria-label={`Филиалов: ${asset.level}`}>{asset.level >= 5 ? '★' : '★'.repeat(asset.level)}</span>}
        <span className="mp-tokens">{game.players.map((player, seat) =>
          player.position === index && !player.eliminated
            ? <span key={seat} data-seat={seat} className={`mp-token${seat === game.active ? ' is-active' : ''}`} title={player.name}>
              <BoarToken color={COLORS[seat]}/></span>
            : null)}</span>
      </button>
    })}
    <div className="mp-board-center">
      {trade ? <p>Нажми на свою улицу или улицу соперника, чтобы добавить её в обмен.</p> : <>
        <div className="mp-center-actions">{controls}</div>
        <div className="mp-board-status">
          {game.phase !== 'finished' && <p className="mp-move-line">
            {!moving && <span className="mp-move-token"><BoarToken color={COLORS[game.active]}/></span>}
            {/* During the walk the destination would spoil the roll, so only the mover is named. */}
            <span><b>{moving ? 'Фишка в пути' : active.name}</b>{moving ? '' : ` · ${activeTile.name}`}</span>
          </p>}
          {game.dice && <DiceThrow key={rollKey(game)} values={game.dice} animate={rollKey(game) !== joinedRoll} color={COLORS[game.last_roller ?? game.active]}/>}
          {notice}
          {game.chance_notice && (game.chance_notice.at ? serverNow >= game.chance_notice.at : !moving) && <div className="mp-chance-notice" role="status">
            <strong><span aria-hidden="true">?</span> Шанс · {game.chance_notice.player}</strong>
            <span>{game.chance_notice.text}</span>
          </div>}
        </div>
        {children}
      </>}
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
  const leader = game.players[auction.leader]
  const cash = game.me === null ? 0 : game.players[game.me].cash
  const quick = legal.bid ? [...new Set([legal.bid, legal.bid + 500, legal.bid + 1000])].filter(price => price <= cash) : []
  const tile = game.board[auction.tile]
  return <section className="mp-panel mp-action" aria-label="Аукцион">
    <h2>Аукцион: {tile.name} <Clock deadline={game.deadline}/></h2>
    <p className="mp-action-hint">{leader
      ? `Лидирует ${auction.leader === game.me ? 'твоя ставка' : leader.name} — ${money(auction.price)}`
      : `Стартовая цена ${money(auction.price)}. Первая ставка забирает лидерство.`}</p>
    {legal.bid ? <>
      <div className="mp-choice">{quick.map(price => <button key={price} className={price === legal.bid ? 'mp-primary' : undefined}
        disabled={busy} onClick={() => action('bid', {price})}>Ставлю {money(price)}</button>)}
        <button disabled={busy} onClick={() => action('pass')}>Пас</button></div>
      <form className="mp-bid-form" onSubmit={event => {
        event.preventDefault()
        action('bid', {price: Number(new FormData(event.currentTarget).get('price'))})
      }}>
        <label>Своя ставка<input key={legal.bid} name="price" type="number" min={legal.bid} max={cash}
          step="1" required defaultValue={legal.bid} inputMode="numeric"/></label>
        <button disabled={busy}>Поставить</button>
      </form>
    </> : <p className="mp-action-hint">{auction.leader === game.me ? 'Твоя ставка лидирует — ждём соперников.'
      : game.me === game.active ? 'Ты отказался от покупки, поэтому торгуются остальные игроки.'
      : 'Ты не участвуешь в торгах: спасовал или не хватает денег.'}</p>}
  </section>
}

function TradeItems({game, cash, tiles}) {
  if (!cash && !tiles.length) return <span className="mp-trade-empty">ничего</span>
  return <span className="mp-trade-items">
    {cash > 0 && <span className="mp-trade-chip">{money(cash)}</span>}
    {tiles.map(tile => <span key={tile} className="mp-trade-chip" style={{'--group': game.groups[game.board[tile].group]?.[1]}}>
      {game.board[tile].name}</span>)}
  </span>
}

function TradeOffer({game, deal, action, busy, counter}) {
  const {legal} = game
  const seller = game.me === deal.seller
  const canAccept = legal.accept?.includes(deal.id)
  const incomingDeal = legal.decline?.includes(deal.id)
  const other = game.players[seller ? deal.buyer : deal.seller].name
  const incoming = seller ? [deal.take_cash, deal.take_tiles] : [deal.give_cash, deal.give_tiles]
  const outgoing = seller ? [deal.give_cash, deal.give_tiles] : [deal.take_cash, deal.take_tiles]
  return <section className="mp-panel mp-action mp-trade-offer">
    <h2>{seller ? `Обмен с ${other}` : `${other} предлагает обмен`}</h2>
    <dl>
      <div><dt>Ты получаешь</dt><dd><TradeItems game={game} cash={incoming[0]} tiles={incoming[1]}/></dd></div>
      <div><dt>Ты отдаёшь</dt><dd><TradeItems game={game} cash={outgoing[0]} tiles={outgoing[1]}/></dd></div>
    </dl>
    {seller && <p className="mp-action-hint">Ждём ответа. Предложение можно отозвать.</p>}
    {incomingDeal && !canAccept && <p className="mp-action-hint">Принять получится после покупки, аукциона или оплаты долга — и если у обоих хватает денег.</p>}
    <div className="mp-choice">
      {incomingDeal && <><button className="mp-primary" disabled={busy || !canAccept} onClick={() => action('accept', {deal_id:deal.id})}>Принять</button>
        <button disabled={busy || !game.legal?.offer} title={game.legal?.offer ? undefined : 'Встречное предложение — в свой ход'} onClick={() => counter(deal)}>Встречное</button>
        <button disabled={busy} onClick={() => action('decline', {deal_id:deal.id})}>Отклонить</button></>}
      {legal.cancel?.includes(deal.id) && <button disabled={busy} onClick={() => action('cancel', {deal_id:deal.id})}>Отозвать</button>}
    </div>
  </section>
}

function TradeComposer({game, partner, busy, action, close, error, initial}) {
  const [tiles, setTiles] = useState(() => initial ? [...initial.give_tiles, ...initial.take_tiles] : [])
  const [give, setGive] = useState(initial?.give_cash ? String(initial.give_cash) : '')
  const [take, setTake] = useState(initial?.take_cash ? String(initial.take_cash) : '')
  const mine = tiles.filter(id => game.assets[id]?.owner === game.me)
  const theirs = tiles.filter(id => game.assets[id]?.owner === partner)
  const toggle = index => setTiles(current => {
    const id = String(index)
    return current.includes(id) ? current.filter(tile => tile !== id) : [...current, id]
  })
  const canSend = game.legal.offer && !game.players[partner].eliminated
  // Nobody gives more than twice what they get: a street costs at most double its price.
  const worth = (list, cash) => list.reduce((sum, id) => sum + (game.board[id].price || 0), Number(cash) || 0)
  const outgoing = worth(mine, give), incoming = worth(theirs, take)
  const unfair = (outgoing || incoming) && (outgoing > 2 * incoming || incoming > 2 * outgoing)
  return <CaseDialog title={`${initial ? 'Встречное предложение' : 'Обмен'} · ${game.players[partner].name}`} onClose={close} className="mp-trade-dialog">
    <form className="mp-form mp-trade-form" onSubmit={async event => {
      event.preventDefault()
      const accepted = await action('offer', {target:partner, give_tiles:mine, take_tiles:theirs,
        give_cash:Number(give), take_cash:Number(take)})
      if (accepted) {
        if (initial?.replaces) await action('decline', {deal_id:initial.replaces})
        close()
      }
    }}>
      {initial && <p className="mp-action-hint">Условия перевёрнуты из предложения соперника — поправь их и отправь. Исходное предложение будет отклонено.</p>}
      <div className="mp-form-pair">
        <label>Ты доплачиваешь · у тебя {money(game.players[game.me].cash)}<input type="number" min="0" max={game.players[game.me].cash} step="1"
          inputMode="numeric" placeholder="0" value={give} onChange={event => setGive(event.target.value)}/></label>
        <label>Просишь доплату · у соперника {money(game.players[partner].cash)}<input type="number" min="0" max={game.players[partner].cash} step="1"
          inputMode="numeric" placeholder="0" value={take} onChange={event => setTake(event.target.value)}/></label>
      </div>
      <div className="mp-trade-columns">
        <Board game={game} trade={{partner, tiles:[...mine, ...theirs]}} onSelect={toggle}/>
        <div className="mp-trade-lists">
          {[[mine, 'Твои улицы'], [theirs, 'Улицы соперника']].map(([list, label]) => <section key={label}>
            <h3>{label}</h3>
            {list.length ? <ul>{list.map(id => <li key={id}>
              <button type="button" onClick={() => toggle(id)} aria-label={`Убрать ${game.board[id].name} из обмена`}>{game.board[id].name} ×</button>
            </li>)}</ul> : <p>Выбери на поле.</p>}
          </section>)}
        </div>
      </div>
      <p className={`mp-trade-balance${unfair ? ' is-bad' : ''}`} role="status">
        Ты отдаёшь <b>{money(outgoing)}</b> · получаешь <b>{money(incoming)}</b>
        {unfair ? <span>Так нельзя: одна сторона отдаёт больше, чем вдвое. Максимум — {money(2 * Math.min(outgoing, incoming))}.</span>
          : <small>Поле можно отдать или купить максимум за двойную цену.</small>}
      </p>
      {error && <p className="mp-error" role="alert">{error}</p>}
      {!canSend && <p role="status">Обмен сейчас недоступен. Выбор можно сохранить в открытом окне.</p>}
      <button className="mp-primary" disabled={busy || !canSend || unfair || !(mine.length || theirs.length || Number(give) || Number(take))}>Предложить обмен</button>
    </form>
  </CaseDialog>
}

function Results({game, leave, busy}) {
  const ranking = game.players.map((player, seat) => ({...player, seat})).sort((a, b) => b.worth - a.worth)
  return <section className="mp-panel mp-action mp-results">
    <h2>{game.winners.length > 1 ? 'Ничья!' : `Победа: ${game.players[game.winners[0]]?.name ?? '—'}`}</h2>
    <p className="mp-action-hint">Итог по капиталу: деньги плюс стоимость объектов и улучшений.</p>
    <ol>{ranking.map(player => <li key={player.seat} className={game.winners.includes(player.seat) ? 'is-winner' : undefined}>
      <i style={{background: COLORS[player.seat]}}/><span>{player.name}{player.seat === game.me ? ' · ты' : ''}</span>
      <b>{player.eliminated ? (player.resigned ? 'сдался' : 'банкрот') : money(player.worth)}</b>
    </li>)}</ol>
    <div className="mp-choice"><button className="mp-primary" disabled={busy} onClick={leave}>В меню партий</button></div>
  </section>
}

function Actions({game, busy, action, leave}) {
  const {legal, phase} = game
  const [confirmBankrupt, setConfirmBankrupt] = useState(false)
  const myTurn = game.me === game.active
  if (phase === 'finished') return <Results game={game} leave={leave} busy={busy}/>
  if (phase === 'auction') return <Auction game={game} busy={busy} action={action}/>
  const active = game.players[game.active]
  const me = game.me === null ? null : game.players[game.me]
  const tile = game.board[active.position]
  const clock = <Clock deadline={game.deadline}/>
  if (!myTurn) return <section className="mp-panel mp-action">
    <h2>Ходит {active.name} {clock}</h2>
    <p className="mp-action-hint">{me?.eliminated ? 'Ты выбыл из партии. Можно досмотреть игру или выйти в меню.'
      : me ? 'Пока можно изучить поле и ответить на обмены. Предложить свой — в твой ход.' : 'Ты наблюдаешь за партией.'}</p>
  </section>
  if (phase === 'buy') return <section className="mp-panel mp-action mp-decision">
    <h2>Покупаем {tile.name}? {clock}</h2>
    <p className="mp-action-hint">Если откажешься, объект уйдёт на общий аукцион. {tile.special === 'station'
      ? `Аренда вокзала: ${STATION_RENT.map(money).join(' → ')} — по числу вокзалов у владельца.`
      : tile.special === 'utility' ? 'Аренда службы: сумма кубиков ×4, а если обе службы твои — ×10.'
      : `Базовая аренда ${money(tile.rent)}, с полной группой — ${money(tile.rent * 2)}.`}</p>
    <div className="mp-choice">
      <button className="mp-primary" disabled={busy || !legal.buy} onClick={() => action('buy')}>Купить за {money(tile.price)}</button>
      <button disabled={busy} onClick={() => action('auction')}>На аукцион</button>
    </div>
    {!legal.buy && <p className="mp-action-hint">Не хватает {money(tile.price - me.cash)} — выставь объект на аукцион.</p>}
  </section>
  if (phase === 'debt') return <section className="mp-panel mp-action">
    <h2>Оплата {money(game.debt.amount)} {clock}</h2>
    <p className="mp-action-hint">{`Нужно заплатить ${money(game.debt.amount)}${game.debt_reason ? ` ${game.debt_reason}` : ''}.`}
      {!legal.pay && ` Не хватает ${money(game.debt.amount - me.cash)} — нажми на свою улицу: продай филиалы или заложи поле.`}</p>
    {confirmBankrupt ? <>
      <p className="mp-action-hint"><strong>Точно сдаёшься?</strong> Деньги и объекты перейдут {game.debt.creditor == null ? 'банку' : 'кредитору'}, ты выбудешь из партии.</p>
      <div className="mp-choice">
        <button className="mp-danger" disabled={busy} onClick={() => action('surrender')}>Да, сдаюсь</button>
        <button disabled={busy} onClick={() => setConfirmBankrupt(false)}>Отмена</button>
      </div>
    </> : <div className="mp-choice">
      <button className="mp-primary" disabled={busy || !legal.pay} onClick={() => action('pay')}>Оплатить {money(game.debt.amount)}</button>
      <button disabled={busy || !legal.surrender} onClick={() => setConfirmBankrupt(true)}>Сдаться</button>
    </div>}
  </section>
  return <section className="mp-panel mp-action">
    <h2>Твой ход! {clock}</h2>
    <p className="mp-action-hint">{me.detained
      ? `Ты в тюрьме. Выбрось дубль, заплати ${money(game.bail)}${legal.release ? ' или используй карту освобождения' : ''}.`
      : legal.roll ? 'Кабаны болеют за тебя!' : 'Можно улучшить объекты или завершить ход.'}</p>
    <div className="mp-choice">
      {legal.roll && <button className="mp-primary" disabled={busy} onClick={() => action('roll')}>Бросить кубики</button>}
      {legal.release && <button disabled={busy} onClick={() => action('release')}>Карта освобождения</button>}
      {legal.bail && <button disabled={busy} onClick={() => action('bail')}>Выйти за {money(game.bail)}</button>}
      {legal.end && <button className={legal.roll ? undefined : 'mp-primary'} disabled={busy} onClick={() => action('end')}>Завершить ход</button>}
    </div>
  </section>
}

const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high))

// Card next to the clicked tile (a bottom sheet on phones). Closes on Escape, the × button or a click outside.
function TileCard({game, selected, anchor, close, action, busy}) {
  const card = useRef(null)
  const closeRef = useRef(close)
  closeRef.current = close
  const [place, setPlace] = useState(null)
  const tile = game.board[selected]
  const asset = game.assets[selected]
  const id = String(selected)
  const {legal} = game
  const group = game.groups[tile.group]
  useLayoutEffect(() => {
    function position() {
      if (!anchor?.isConnected || !card.current || matchMedia('(max-width: 600px)').matches) return setPlace(null)
      const a = anchor.getBoundingClientRect()
      const c = card.current.getBoundingClientRect()
      const gap = 8
      let left = a.right + gap
      let top = a.top
      if (innerWidth - a.right < c.width + gap) {
        if (a.left >= c.width + gap) left = a.left - c.width - gap
        else {
          left = a.left
          top = innerHeight - a.bottom >= c.height + gap ? a.bottom + gap : a.top - c.height - gap
        }
      }
      setPlace({left: clamp(left, 8, innerWidth - c.width - 8), top: clamp(top, 8, innerHeight - c.height - 8)})
    }
    position()
    addEventListener('resize', position)
    return () => removeEventListener('resize', position)
  }, [anchor, selected, game.rev])
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') closeRef.current() }
    // A click on another tile is handled by that tile, which switches the card instead of closing it.
    const onDown = event => {
      if (!card.current?.contains(event.target) && !event.target.closest?.('.mp-tile')) closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [])
  const owner = asset ? game.players[asset.owner] : null
  const inGroup = tile.group ? groupTiles(game, tile.group) : []
  const ownedInGroup = asset ? inGroup.filter(tileId => game.assets[tileId]?.owner === asset.owner).length : 0
  // Classic rules build evenly across a colour group.
  const ahead = game.settings?.rules !== 'fast' && asset && asset.level > Math.min(...inGroup.map(tileId => game.assets[tileId]?.level ?? 0))
  const special = tile.special
  const current = !asset ? -1 : special ? ownedInGroup - 1 : asset.level ? asset.level + 1 : ownedInGroup === inGroup.length ? 1 : 0
  const rows = !tile.rent ? []
    : special === 'station' ? STATION_RENT.map((value, i) => [`${i + 1} ${i ? 'вокзала' : 'вокзал'}`, money(value)])
    : special === 'utility' ? UTILITY_FACTOR.map((value, i) => [`${i + 1} ${i ? 'службы' : 'служба'}`, `кубики ×${value}`])
    : [['Базовая рента', tile.rents[0]], ['Вся группа', tile.rents[0] * 2], ['★', tile.rents[1]], ['★★', tile.rents[2]],
      ['★★★', tile.rents[3]], ['★★★★', tile.rents[4]], [<span className="mp-top-star">★</span>, tile.rents[5]]].map(([label, value]) => [label, money(value)])
  const pledge = tile.price ? Math.floor(tile.price / 2) : 0
  const buyback = tile.price ? Math.floor(tile.price * 6 / 10) : 0
  const branchSale = Math.floor((tile.upgrade ?? 0) / 2)
  const canAct = ['upgrade', 'sell', 'mortgage', 'redeem'].some(kind => legal[kind]?.includes(id))
  const mine = asset && asset.owner === game.me
  return <aside ref={card} className={`mp-tile-card${place ? ' is-floating' : ''}`} role="dialog" aria-label={tile.name}
    style={{'--group': group?.[1] ?? '#58685d', ...(place ?? {})}}>
    <header>
      <div><strong>{tile.name}</strong><small>{group?.[0]
        ?? (KIND_LABELS[tile.kind] && KIND_LABELS[tile.kind] !== tile.name ? KIND_LABELS[tile.kind] : 'Особая клетка')}</small></div>
      <button type="button" onClick={close} aria-label="Закрыть">×</button>
    </header>
    {tile.price ? <div className="mp-tile-card-body">
      <p>{special === 'station' ? 'Чем больше вокзалов у владельца, тем дороже стоянка на каждом. Улучшать нельзя.'
        : special === 'utility' ? 'Платишь сумму, выпавшую на кубиках, умноженную на 4 или на 10. Улучшать нельзя.'
        : `Собери всю группу (${inGroup.length} ${inGroup.length === 2 ? 'объекта' : 'объектов'}) и строй филиалы, чтобы увеличить ренту.`}</p>
      <dl className="mp-rent-table">{rows.map(([label, value], index) => <div key={index} className={index === current ? 'is-current' : undefined}>
        <dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <dl className="mp-rent-table">
        <div><dt>Стоимость</dt><dd>{money(tile.price)}</dd></div>
        {!special && <div><dt>Покупка филиала</dt><dd>{money(tile.upgrade)}</dd></div>}
        <div><dt>Залог поля</dt><dd>{money(pledge)}</dd></div>
        <div><dt>Выкуп поля</dt><dd>{money(buyback)}</dd></div>
      </dl>
      <p className="mp-tile-owner">{owner
        ? <><i style={{background: COLORS[asset.owner]}}/>{mine ? 'Твой объект' : `Владелец: ${owner.name}`}{!special && ` · филиалов ${asset.level} из 5`} · группа {ownedInGroup}/{inGroup.length}</>
        : 'Свободный объект'}</p>
      {asset?.mortgage > 0 && <p className="mp-pledge-note">🔒 В залоге: аренда не платится. Выкупить за {money(buyback)} — осталось {asset.mortgage} {asset.mortgage === 1 ? 'ход' : asset.mortgage < 5 ? 'хода' : 'ходов'}, иначе поле уйдёт банку.</p>}
      {canAct ? <div className="mp-choice">
        {legal.upgrade?.includes(id) && <button className="mp-primary" disabled={busy} onClick={() => action('upgrade', {tile: id})}>Филиал за {money(tile.upgrade)}</button>}
        {legal.redeem?.includes(id) && <button className="mp-primary" disabled={busy} onClick={() => action('redeem', {tile: id})}>Выкупить за {money(buyback)}</button>}
        {legal.sell?.includes(id) && <button disabled={busy} onClick={() => action('sell', {tile: id})}>Продать филиал · {money(branchSale)}</button>}
        {legal.mortgage?.includes(id) && <button disabled={busy} onClick={() => action('mortgage', {tile: id})}>Заложить за {money(pledge)}</button>}
      </div> : mine && <p className="mp-action-hint">{asset.mortgage ? 'Выкупить можно в свой ход, если хватает денег.'
        : special ? 'Этот объект не улучшается.' : asset.level >= 5 ? 'Построено по максимуму.'
        : ownedInGroup < inGroup.length ? 'Собери всю группу, чтобы строить филиалы.'
        : ahead ? 'Строим равномерно: сначала поставь филиал на другие улицы этой группы.'
        : game.active === game.me ? 'В этой группе уже строили на этом ходу — один филиал за ход.'
        : 'Строить, закладывать и выкупать можно в свой ход.'}</p>}
    </div> : <div className="mp-tile-card-body"><p>{tile.description ?? KIND_TEXT[tile.kind]}</p></div>}
  </aside>
}

// Player names inside event lines get their colours, so the feed reads at a glance.
function Painted({game, text}) {
  const names = game.players.map((player, seat) => [player.name, COLORS[seat]]).filter(([name]) => name).sort((a, b) => b[0].length - a[0].length)
  if (!names.length) return text
  const pattern = new RegExp(`(${names.map(([name]) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g')
  return text.split(pattern).map((part, index) => {
    const found = names.find(([name]) => name === part)
    return found ? <b key={index} className="mp-feed-name" style={{'--player': found[1]}}>{part}</b> : part
  })
}

function Feed({game, busy, action}) {
  const [message, setMessage] = useState('')
  const [showReactions, setShowReactions] = useState(false)
  const [onlyChat, setOnlyChat] = useState(false)
  const list = useRef(null)
  const input = useRef(null)
  const pinned = useRef(true)
  const items = onlyChat ? game.feed.filter(item => item.name) : game.feed
  const lastMessage = items.at(-1)?.id
  // Follow new messages only while the reader is already at the bottom of the list.
  useLayoutEffect(() => {
    if (list.current && pinned.current) list.current.scrollTop = list.current.scrollHeight
  }, [lastMessage, onlyChat])
  const seatOf = name => game.players.findIndex(player => player.name === name)
  return <section className="mp-panel mp-feed" aria-label="Чат и события">
    <div className="mp-feed-tabs" role="tablist" aria-label="Что показывать">
      <button type="button" role="tab" aria-selected={!onlyChat} onClick={() => setOnlyChat(false)}>Всё</button>
      <button type="button" role="tab" aria-selected={onlyChat} onClick={() => setOnlyChat(true)}>Чат</button>
    </div>
    <ul ref={list} aria-label="Сообщения" aria-live="polite" onScroll={event => {
      const element = event.currentTarget
      pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24
    }}>
      {items.map(item => item.name
        ? <li key={item.id} className="mp-feed-message" style={{'--player': COLORS[seatOf(item.name)] ?? '#8aa3a0'}}>
          <strong>{item.name}</strong><span>{item.text}</span></li>
        : <li key={item.id} className={`mp-feed-event${item.tone ? ` is-${item.tone}` : ''}`}><Painted game={game} text={item.text}/></li>)}
      {!items.length && <li className="mp-feed-event">{onlyChat ? 'Пока никто не писал. Начни первым!' : 'Здесь появятся ходы и сообщения.'}</li>}
    </ul>
        <form className="mp-inline" onSubmit={async event => {
          event.preventDefault()
          if (message.trim() && await action('chat', {text:message})) {
            setMessage('')
            pinned.current = true
            if (list.current) list.current.scrollTop = list.current.scrollHeight
            setShowReactions(false)
          }
        }}>
          <button type="button" className="mp-emoji-trigger" aria-label="Реакции" aria-expanded={showReactions} onClick={() => setShowReactions(value => !value)}>☺</button>
          {showReactions && <div className="mp-emojis" role="group" aria-label="Реакции чата">
            {['😂','🔥','👀','👏','❤️','😮'].map(emoji => <button key={emoji} type="button" disabled={busy}
              aria-label={`Добавить ${emoji}`} onClick={() => {
                setMessage(current => current.length + emoji.length <= 300 ? current + emoji : current)
                input.current?.focus()
              }}>{emoji}</button>)}
          </div>}
          <input ref={input} aria-label="Сообщение" placeholder="Напиши всем и нажми Enter" maxLength={300} value={message} onChange={event => setMessage(event.target.value)}/>
          <button disabled={busy || !message.trim()} aria-label="Отправить сообщение">➤</button>
        </form>
  </section>
}

// Rent of a 1 800k street, from base to the top branch level.
const RENT_STEPS = [['База', 140], ['Группа', 280], ['★', 700], ['★★', 2000], ['★★★', 5500], ['★★★★', 7500], ['★', 9500]]
const CELLS = [
  ['➜', 'Старт', '+2,000k', 'good'], ['?', 'Шанс', 'карта', ''], ['₽', 'Сбор', '−1,000k', 'bad'],
  ['★', 'Премия', '+650k', 'good'], ['♧', 'Парк', 'отдых', ''], ['↪', 'Арест', 'в тюрьму', 'bad'],
]

function RuleCard({icon, title, children, wide = false}) {
  return <section className={`mp-rule${wide ? ' is-wide' : ''}`}>
    <h3><span aria-hidden="true">{icon}</span>{title}</h3>
    {children}
  </section>
}

function RulesSheet({game}) {
  const fast = game.settings?.rules === 'fast'
  const cash = fast ? 10000 : 15000
  return <div className="mp-rules">
    <RuleCard icon="🏆" title="Цель" wide>
      <div className="mp-rule-goal">
        <div><b>{money(cash)}</b><small>на старте</small></div>
        <i aria-hidden="true">→</i>
        <div><b>Последний</b><small>в игре</small></div>
      </div>
      <p>Ограничения по ходам нет: разоряй соперников, пока не останешься один.</p>
    </RuleCard>

    <RuleCard icon="🎲" title="Ход">
      <div className="mp-rule-flow">
        <span className="mp-rule-dice"><Die value={3}/><Die value={4}/></span><i aria-hidden="true">→</i>
        <span className="mp-rule-token"><BoarToken color={COLORS[0]}/></span><i aria-hidden="true">→</i>
        <span className="mp-rule-chip">клетка</span>
      </div>
      <ul className="mp-rule-list">
        <li><span className="mp-rule-dice is-small"><Die value={5}/><Die value={5}/></span> Дубль — ходишь ещё раз</li>
        <li><b className="is-bad">3 дубля</b> подряд — в тюрьму</li>
      </ul>
    </RuleCard>

    <RuleCard icon="🏠" title="Улицы">
      <div className="mp-rule-split">
        <div><b>Свободная</b><span>Купи</span><small>или отдай на аукцион</small></div>
        <div className="is-bad"><b>Чужая</b><span>Плати аренду</span><small>владельцу</small></div>
      </div>
    </RuleCard>

    <RuleCard icon="📈" title="Аренда растёт" wide>
      <div className="mp-rule-rent" role="img" aria-label="Аренда улицы за 1,800k: от 140k до 9,500k">
        {RENT_STEPS.map(([label, value], index) => <div key={index} style={{'--h': Math.max(value / 9500, .04)}}>
          <b>{money(value)}</b><i/><small className={index === RENT_STEPS.length - 1 ? 'mp-top-star' : undefined}>{label}</small>
        </div>)}
      </div>
      <p>Пример — улица за 1,800k. Собери <b>всю группу одного цвета</b>: аренда ×2 и можно строить до 5 филиалов ★ — <b>по одному за ход</b> в каждой группе.
        {game.settings?.rules !== 'fast' && <> Строй <b>равномерно</b>: второй филиал — только когда на каждой улице группы стоит по одному.</>}</p>
    </RuleCard>

    <RuleCard icon="🚉" title="Вокзалы">
      <div className="mp-rule-stations">{STATION_RENT.map((value, i) => <div key={value}>
        <span aria-hidden="true">{'🚉'.repeat(i + 1)}</span><b>{money(value)}</b></div>)}</div>
      <p>Чем больше вокзалов у владельца — тем дороже. Без улучшений.</p>
    </RuleCard>

    <RuleCard icon="⚡" title="Службы">
      <div className="mp-rule-split">
        <div><b>1 служба</b><span>🎲 × 40</span><small>сумма кубиков</small></div>
        <div><b>Обе службы</b><span>🎲 × 100</span><small>сумма кубиков</small></div>
      </div>
      <p>Выпало 7 — платишь 280k или 700k. Без улучшений.</p>
    </RuleCard>

    <RuleCard icon="🗺" title="Особые клетки" wide>
      <div className="mp-rule-cells">{CELLS.map(([icon, name, effect, tone]) => <div key={name} className={tone ? `is-${tone}` : undefined}>
        <span aria-hidden="true">{icon}</span><b>{name}</b><small>{effect}</small>
      </div>)}</div>
    </RuleCard>

    <RuleCard icon="▥" title="Тюрьма">
      <p className="mp-rule-lead">Выйти можно:</p>
      <div className="mp-rule-ways">
        <span><span className="mp-rule-dice is-small"><Die value={2}/><Die value={2}/></span>дубль</span>
        <span><b>{money(game.bail ?? 500)}</b>залог</span>
        <span><b>🎫</b>карта</span>
      </div>
      <p>Три попытки — потом платишь и идёшь.</p>
    </RuleCard>

    <RuleCard icon="💸" title="Нет денег">
      <div className="mp-rule-flow is-column">
        <span className="mp-rule-chip">Продай филиалы или заложи поле за ½</span>
        <i aria-hidden="true">↓</i>
        <span className="mp-rule-chip is-bad">Не хватило — банкротство</span>
      </div>
    </RuleCard>

    <RuleCard icon="🔒" title="Залог">
      <div className="mp-rule-split">
        <div><b>Заложить</b><span>+50%</span><small>цены поля</small></div>
        <div className="is-bad"><b>Выкупить</b><span>60%</span><small>за {game.mortgage_turns ?? 14} своих ходов</small></div>
      </div>
      <p>Заложенное поле не приносит аренду. Не выкупил вовремя — поле уходит банку.</p>
    </RuleCard>

    <RuleCard icon="🤝" title="Обмен">
      <div className="mp-rule-flow is-column">
        <span className="mp-rule-chip">Нажми на карточку игрока</span>
        <i aria-hidden="true">↓</i>
        <span className="mp-rule-chip">Улицы + доплата</span>
        <i aria-hidden="true">↓</i>
        <span className="mp-rule-answers"><em className="is-good">Принять</em><em>Встречное</em><em className="is-bad">Нет</em></span>
      </div>
      <p>Сделку видят только двое.</p>
    </RuleCard>

    <RuleCard icon="⏱" title="Таймер">
      <p className="mp-rule-lead"><b>{game.settings?.seconds ?? 60} сек</b> на решение.</p>
      <p>Пропустил 2 хода — за тебя играет бот, пока не вернёшься.</p>
    </RuleCard>
  </div>
}

function useAttention(text) {
  useEffect(() => {
    if (!text) return
    const base = document.title
    document.title = `● ${text} · Монополия`
    try {navigator.vibrate?.(120)} catch {}
    return () => {document.title = base}
  }, [text])
}

export function MonopolyGame({room, data, onAction, toggleReady, managePlayer, busy, leave, error}) {
  const cameraState = useContext(CameraContext)
  const [selected, setSelected] = useState(null)
  const [counterDeal, setCounterDeal] = useState(null)
  const [anchor, setAnchor] = useState(null)
  const [rules, setRules] = useState(false)
  const [playerMenu, setPlayerMenu] = useState(null)
  const [partner, setPartner] = useState(null)
  const [confirmSurrender, setConfirmSurrender] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const playersPanel = useRef(null)
  const selectTile = (index, element) => {
    setSelected(current => current === index ? null : index)
    setAnchor(element ?? null)
  }
  useEffect(() => {
    if (playerMenu === null) return
    function closeOutside(event) {
      if (!playersPanel.current?.contains(event.target)) setPlayerMenu(null)
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setPlayerMenu(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [playerMenu])
  // While the dice tumble and the token walks, the centre shows the move instead of the next decision.
  const [moving, setMoving] = useState(false)
  const lastRoll = rollKey(data?.monopoly)
  const seenRoll = useRef(lastRoll)
  const watchedRoll = useRef(null)  // the last roll this screen saw happen live
  useEffect(() => {
    const dice = data?.monopoly?.dice
    if (lastRoll === seenRoll.current || !dice) {
      seenRoll.current = lastRoll
      setMoving(false)
      return
    }
    seenRoll.current = lastRoll
    watchedRoll.current = lastRoll
    setMoving(true)
    const fresh = data.monopoly
    const landing = fresh.landing
    const jumped = landing && landing.roll === fresh.last_roll && fresh.players[landing.seat]?.position !== landing.tile
    const timer = setTimeout(() => setMoving(false), DICE_MS + (dice[0] + dice[1]) * STEP_MS + (jumped ? JUMP_MS : 0))
    return () => clearTimeout(timer)
  }, [lastRoll])
  // Server clock: events of a roll carry the moment the token gets there, and the screen waits for it.
  const raw = data?.monopoly
  const serverClock = useRef({stamp: null, offset: 0})
  if (raw?.server_now && raw.server_now !== serverClock.current.stamp)
    serverClock.current = {stamp: raw.server_now, offset: raw.server_now * 1000 - Date.now()}
  const serverNow = (Date.now() + serverClock.current.offset) / 1000
  const [, setClockTick] = useState(0)
  const upcoming = raw ? [...(raw.feed || []).map(item => item.at), ...(raw.cash_events || []).map(item => item.at), raw.bonus_notice?.at, raw.chance_notice?.at]
    .filter(at => at && at > serverNow) : []
  const nextEvent = upcoming.length ? Math.min(...upcoming) : null
  useEffect(() => {
    if (!nextEvent) return
    const timer = setTimeout(() => setClockTick(tick => tick + 1), Math.max(0, nextEvent - serverNow) * 1000 + 30)
    return () => clearTimeout(timer)
  }, [nextEvent])
  const game = raw && raw.players ? {...raw,
    feed: (raw.feed || []).filter(item => !item.at || item.at <= serverNow),
    players: raw.players.map((player, seat) => {
      const pending = (raw.cash_events || []).filter(item => item.seat === seat && item.at > serverNow).reduce((sum, item) => sum + item.amount, 0)
      return pending ? {...player, cash: player.cash - pending, worth: player.worth - pending} : player
    })} : raw
  // While the token still walks, the one who rolled stays highlighted.
  const shownActive = game && moving && game.last_roller != null ? game.last_roller : game?.active
  const seenBonus = useRef(game?.bonus_notice?.id)
  const [bonus, setBonus] = useState(null)
  useEffect(() => {
    const notice = game?.bonus_notice
    if (!notice || notice.id === seenBonus.current) return
    seenBonus.current = notice.id
    // Only a bonus from the roll that just played out on this screen; an old notice after a reconnect stays quiet.
    if (notice.roll == null || notice.roll !== game.last_roll || rollKey(game) !== watchedRoll.current) return
    setBonus(notice)
  }, [game?.bonus_notice?.id])
  // The Start bonus pops up the moment the token crosses Start; older notices without a time wait for the walk.
  const showBonus = Boolean(bonus && (bonus.at ? serverNow >= bonus.at : !moving))
  useEffect(() => {
    if (!showBonus) return
    const timer = setTimeout(() => setBonus(null), 3800)
    return () => clearTimeout(timer)
  }, [showBonus, bonus])
  const live = game && !['lobby', 'finished'].includes(game.phase) && game.me !== null
  const incomingDeals = live ? (game.deals || []).filter(deal => deal.buyer === game.me).length : 0
  useAttention(!live ? null : game.legal?.bid ? 'Аукцион: твоя ставка' : game.active === game.me ? 'Твой ход'
    : incomingDeals ? 'Предложение обмена' : null)
  if (!game) return <main className="mp-app"><p role="status">Подключаемся к партии…</p></main>
  const online = Object.fromEntries([[data.host_name, true], ...(data.players || []).map(p => [p.name, p.connected !== false])])
  // Players who switched their camera on are shown live in their card on the left.
  const cameras = Object.fromEntries([[data.host_name, data.host_camera_on ? data.host_camera : null],
    ...(data.players || []).map(p => [p.name, p.camera_on && p.connected !== false ? p.camera_id : null])])
  const action = (name, fields) => onAction({action:name, match_id:game.id, rev:game.rev, ...fields})
  const myCameraOn = Boolean(cameraState?.enabled && cameraState?.video && cameraState?.myCamera)
  const playing = game.me !== null && !game.players?.[game.me]?.eliminated && game.phase !== 'finished'
  return <main className={`mp-app${game.phase !== 'lobby' ? ' mp-live theme-keep' : ''}`}>
    {game.phase === 'lobby' && <Nav room={room} city={game}/>}
    {error && <p className="mp-error" role="alert">{error}</p>}
    {game.phase === 'lobby' ? <section className="mp-card mp-wait-row is-own mp-lobby-page">
      <RoomLobby {...{game, data, room, action, busy, toggleReady, managePlayer, leave}}/></section>
      : <>
        <div className="mp-match-title"><div className="mp-match-brand">
          <img src="/images/monopoly-logo.webp" alt="" width="44" height="46"/><h1>Kaban Monopoly</h1></div><div className="mp-inline">
          <MotionToggle/>
          <SoundToggle/>
          <button onClick={() => setRules(true)}>Правила</button>
          <button onClick={() => playing ? setConfirmLeave(true) : leave()}>Выйти</button>
        </div></div>
        <div className="mp-match">
          <section ref={playersPanel} className="mp-player-panel" aria-label="Игроки">
            <h2>Игроки</h2><ul className="mp-players">
              {game.players.map((player, seat) => {
                // A live camera fills the whole card; the name and money sit on the picture.
                const cam = player.eliminated ? null : seat === game.me ? (myCameraOn ? <CameraTile self stream={cameraState.myCamera} name={`${player.name} · ты`}/> : null)
                  : !player.bot && cameras[player.name] ? <CameraTile stream={cameras[player.name]} name={player.name}/> : null
                return <li key={seat} style={{'--player':COLORS[seat]}} className={[shownActive === seat && 'is-active', showBonus && bonus.seat === seat && 'has-bonus', cam && 'has-cam'].filter(Boolean).join(' ') || undefined}>
                {showBonus && bonus.seat === seat && <span className="mp-bonus-float" aria-hidden="true">+{money(bonus.amount)}</span>}
                {cam && <div className="mp-player-cam">{cam}</div>}
                <button className="mp-player-card" type="button" aria-expanded={playerMenu === seat}
                  disabled={player.eliminated || game.phase === 'finished' || game.me === null || game.players[game.me].eliminated}
                  onClick={() => setPlayerMenu(current => current === seat ? null : seat)}>
                  {!cam && <Face avatar={player.avatar} name={player.name} bot={player.bot} color={COLORS[seat]}/>}
                  <strong>{player.name}{game.me === seat ? ' · ты' : ''}</strong>
                  {player.eliminated ? <span className="mp-player-out"><span aria-hidden="true">☠</span> {player.resigned ? 'Сдался' : 'Банкрот'}</span>
                    : <span className="mp-player-balance">{money(game.phase === 'finished' ? player.worth : player.cash)}</span>}
                  <small>{player.eliminated ? '' : [player.detained && 'В тюрьме', player.resigned ? 'Заменён ботом' : player.bot ? 'Бот'
                    : player.away ? 'Отошёл · играет бот' : online[player.name] === false ? 'Не в сети' : ''].filter(Boolean).join(' · ')}</small>
                </button>
                {playerMenu === seat && <div className="mp-player-menu" role="group" aria-label={`Действия · ${player.name}`}>
                  <div className="mp-player-menu-head"><i aria-hidden="true"/><strong>{player.name}</strong>
                    <button type="button" className="mp-player-menu-close" aria-label="Закрыть" onClick={() => setPlayerMenu(null)}>×</button></div>
                  {seat === game.me
                    ? <button type="button" className="mp-player-menu-action is-danger" autoFocus disabled={!game.legal.surrender || busy}
                      onClick={() => {setPlayerMenu(null); setConfirmSurrender(true)}}>Сдаться</button>
                    : <><button type="button" className="mp-player-menu-action" autoFocus disabled={busy || player.eliminated || !game.legal?.offer}
                      onClick={() => {setPlayerMenu(null); setPartner(seat)}}><span aria-hidden="true">🤝</span>Предложить обмен</button>
                      {!game.legal?.offer && <small className="mp-player-menu-note">Обмен можно предложить только в свой ход.</small>}</>}
                </div>}
              </li>})}
            </ul>
            <div className="mp-camera"><CameraStrip/></div>
          </section>
          <div className="mp-table">
            <Board notice={showBonus && <div className="mp-bonus-toast" role="status">
              <span aria-hidden="true">💰</span><b style={{color: COLORS[bonus.seat]}}>{game.players[bonus.seat]?.name}</b> +{money(bonus.amount)}<small>{bonus.text}</small></div>} serverNow={serverNow} key={game.id} game={moving ? {...game, active: shownActive} : game} selected={selected} onSelect={selectTile} moving={moving} controls={<>
            {moving && game.phase !== 'finished' ? <section className="mp-panel mp-action" role="status">
              <h2>Бросок кубиков…</h2>
              <p className="mp-action-hint">Фишка идёт по полю — решение появится, когда она встанет на клетку.</p>
            </section> : <Actions {...{game, busy, action, leave}}/>}
            {(game.deals || []).map(deal => <TradeOffer key={deal.id} {...{game, deal, busy, action}} counter={item => setCounterDeal(item)}/>)}
          </>}>
            <Feed {...{game, busy, action}}/>
          </Board></div>
        </div>
        {partner !== null && game.phase !== 'finished' && <TradeComposer key={partner} {...{game, partner, busy, action, error}}
          close={() => setPartner(null)}/>}
        {counterDeal && game.phase !== 'finished' && <TradeComposer key={counterDeal.id} {...{game, busy, action, error}} partner={counterDeal.seller}
          initial={{give_tiles:counterDeal.take_tiles, take_tiles:counterDeal.give_tiles, give_cash:counterDeal.take_cash,
            take_cash:counterDeal.give_cash, replaces:counterDeal.id}} close={() => setCounterDeal(null)}/>}
        {confirmSurrender && game.legal.surrender && <CaseDialog title="Сдаться?" onClose={() => setConfirmSurrender(false)} className="mp-dialog">
          <p>Ты выбываешь из партии. Деньги и объекты уйдут в банк, а если ты сейчас должен игроку — ему. Остальные продолжат игру.</p>
          <div className="mp-choice">
            <button className="mp-danger" disabled={busy} onClick={async () => {
              if (await action('surrender')) setConfirmSurrender(false)
            }}>Подтвердить сдачу</button>
            <button disabled={busy} onClick={() => setConfirmSurrender(false)}>Играть дальше</button>
          </div>
        </CaseDialog>}
        {confirmLeave && <CaseDialog title="Выйти из партии?" onClose={() => setConfirmLeave(false)} className="mp-dialog">
          <p>Твоё место займёт бот, и вернуться в эту партию не получится.</p>
          <div className="mp-choice">
            <button className="mp-danger" disabled={busy} onClick={() => {setConfirmLeave(false); leave()}}>Выйти</button>
            <button disabled={busy} onClick={() => setConfirmLeave(false)}>Остаться</button>
          </div>
        </CaseDialog>}
        {selected !== null && <TileCard key={selected} {...{game, selected, anchor, busy}} action={async (...args) => {
          if (await action(...args)) setSelected(null)
        }} close={() => setSelected(null)}/>}
        {rules && <CaseDialog title="Как играть" onClose={() => setRules(false)} className="mp-dialog mp-rules-dialog" wide>
          <RulesSheet game={game}/>
        </CaseDialog>}
      </>}
  </main>
}
