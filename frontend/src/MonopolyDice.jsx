import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'

// One throw lasts THROW_MS; Monopoly.jsx and backend DICE_SECONDS use the same length, so the token walks after it.
export const THROW_MS = 1400
const CALM_MS = 700
const PIPS = {1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9]}
// Each face sits on one side of the cube; the rotation brings that face up, towards the camera above the table.
const FACES = [[1, 'rotateY(0deg)'], [6, 'rotateY(180deg)'], [3, 'rotateY(90deg)'], [4, 'rotateY(-90deg)'], [2, 'rotateX(90deg)'], [5, 'rotateX(-90deg)']]
const UP = {1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0]}
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const rand = (min, max) => min + Math.random() * (max - min)

/* ---------- sound: synthesised clatter, no files ---------- */
const SOUND_KEY = 'kaban-mp-sound'
let audio = null
function context() {
  const Context = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)
  if (!Context) return null
  if (!audio) audio = new Context()
  return audio
}
if (typeof window !== 'undefined') {
  // Browsers only allow sound after a gesture: the first tap anywhere unlocks it for later throws of other players.
  const unlock = () => { const ctx = context(); if (ctx?.state === 'suspended') ctx.resume().catch(() => {}) }
  window.addEventListener('pointerdown', unlock, {passive: true})
  window.addEventListener('keydown', unlock)
}
// Full throw or a calm one in place. Without a choice the calm one follows the system "reduce motion" setting.
const MOTION_KEY = 'kaban-mp-dice-motion'
export function fullThrow() {
  try { const saved = localStorage.getItem(MOTION_KEY); if (saved) return saved === 'full' } catch { /* private mode */ }
  return !reduced()
}
export function MotionToggle() {
  const [full, setFull] = useState(fullThrow)
  return <button type="button" className="mp-sound-toggle" aria-pressed={full}
    title={full ? 'Спокойный бросок без полёта' : 'Полная анимация броска'}
    aria-label={full ? 'Полная анимация кубиков включена' : 'Полная анимация кубиков выключена'}
    onClick={() => { const next = !full; setFull(next); try { localStorage.setItem(MOTION_KEY, next ? 'full' : 'calm') } catch { /* private mode */ } }}>
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/>
      {full ? <circle cx="15" cy="9" r="1.2" fill="currentColor"/> : <path d="M3 21 21 3"/>}
    </svg>
  </button>
}

export function soundOn() {
  try { return localStorage.getItem(SOUND_KEY) !== '0' } catch { return true }
}
function noise(ctx, seconds) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  const source = ctx.createBufferSource()
  source.buffer = buffer
  return source
}
function knock(ctx, at, volume) {
  // A die on a wooden table: a short filtered click plus a dull body tone.
  const click = noise(ctx, .07), band = ctx.createBiquadFilter(), gain = ctx.createGain()
  band.type = 'bandpass'; band.frequency.value = rand(1800, 3200); band.Q.value = 1.4
  gain.gain.setValueAtTime(volume, at); gain.gain.exponentialRampToValueAtTime(.001, at + .07)
  click.connect(band).connect(gain).connect(ctx.destination); click.start(at); click.stop(at + .08)
  const body = ctx.createOscillator(), tone = ctx.createGain()
  body.type = 'triangle'; body.frequency.setValueAtTime(rand(520, 760), at); body.frequency.exponentialRampToValueAtTime(220, at + .06)
  tone.gain.setValueAtTime(volume * .55, at); tone.gain.exponentialRampToValueAtTime(.001, at + .08)
  body.connect(tone).connect(ctx.destination); body.start(at); body.stop(at + .09)
}
function whoosh(ctx, at) {
  const air = noise(ctx, .3), band = ctx.createBiquadFilter(), gain = ctx.createGain()
  band.type = 'bandpass'; band.Q.value = .8
  band.frequency.setValueAtTime(380, at); band.frequency.exponentialRampToValueAtTime(1600, at + .26)
  gain.gain.setValueAtTime(.001, at); gain.gain.exponentialRampToValueAtTime(.13, at + .1); gain.gain.exponentialRampToValueAtTime(.001, at + .28)
  air.connect(band).connect(gain).connect(ctx.destination); air.start(at); air.stop(at + .3)
}
function playThrow(full) {
  if (!soundOn()) return
  const ctx = context()
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime + .02, at = share => t + share * THROW_MS / 1000
  if (!full) { knock(ctx, t, .35); knock(ctx, t + .05, .25); return }
  ;[.03, .07, .11].forEach(share => knock(ctx, at(share), .08))  // rattle in the hoof
  whoosh(ctx, at(.15))
  ;[[.5, .45], [.54, .5], [.64, .6], [.66, .3], [.77, .28], [.8, .24], [.9, .1], [.93, .08]].forEach(([share, volume]) => knock(ctx, at(share), volume))
}

export function SoundToggle() {
  const [on, setOn] = useState(soundOn)
  return <button type="button" className="mp-sound-toggle" aria-pressed={on} title={on ? 'Выключить звук кубиков' : 'Включить звук кубиков'}
    aria-label={on ? 'Звук кубиков включён' : 'Звук кубиков выключен'}
    onClick={() => { const next = !on; setOn(next); try { localStorage.setItem(SOUND_KEY, next ? '1' : '0') } catch { /* private mode */ } }}>
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/>{on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/> : <path d="m16 9.5 5 5m0-5-5 5"/>}
    </svg>
  </button>
}

/* ---------- picture ---------- */
export function Die({value}) {
  return <span className="mp-die" data-value={value} aria-hidden="true">
    {PIPS[value].map(cell => <i key={cell} style={{gridArea: `${Math.ceil(cell / 3)} / ${(cell - 1) % 3 + 1}`}}/>)}
  </span>
}

function Cube({innerRef, rotation}) {
  return <div className="mp-cube" ref={innerRef} style={{transform: rotation}}>
    <i className="mp-cube-core"/><i className="mp-cube-core is-x"/><i className="mp-cube-core is-y"/>
    {FACES.map(([value, turn]) => <span key={value} className="mp-cube-face" data-value={value} style={{'--turn': turn}}>
      {PIPS[value].map(cell => <i key={cell} style={{gridArea: `${Math.ceil(cell / 3)} / ${(cell - 1) % 3 + 1}`}}/>)}
    </span>)}
  </div>
}

function Hoof({color, innerRef}) {
  return <svg className="mp-throw-hand" ref={innerRef} viewBox="0 0 120 90" aria-hidden="true">
    <path d="M-40 74 44 34l15 28-84 40Z" fill={color} stroke="#1e3a32" strokeWidth="3" strokeLinejoin="round"/>
    <path d="M-20 70 36 44" stroke="#0002" strokeWidth="5" strokeLinecap="round"/>
    <path d="m44 33 15 29" stroke="#fffdf6" strokeWidth="10" strokeLinecap="round"/>
    <path d="m44 33 15 29" stroke="#1e3a32" strokeWidth="2" strokeLinecap="round" opacity=".25"/>
    <path d="M55 30c8-16 34-21 48-8 12 11 11 33-3 42-12 8-32 7-42-4Z" fill="#6b4434" stroke="#1e3a32" strokeWidth="3" strokeLinejoin="round"/>
    <path d="M110 42c-9-1-18 1-25 6" fill="none" stroke="#2a1a14" strokeWidth="3.2" strokeLinecap="round"/>
    <path d="M66 25c8-6 20-8 29-4" fill="none" stroke="#a9775f" strokeWidth="3.5" strokeLinecap="round"/>
    <path d="M64 54c6 4 14 5 21 3" fill="none" stroke="#4a2e24" strokeWidth="2.5" strokeLinecap="round" opacity=".7"/>
  </svg>
}

// Path of one die in "die sizes" on the table: x to the right, y towards the viewer, z height above the table.
function flight(index, end) {
  const [ex, ey] = end, side = index ? 1 : -1
  const points = index
    ? [[0, -3.05, .5, .9], [.15, -2.75, .35, 1.1], [.36, -.8, -.2, 1.5], [.5, 1.25, -.15, 0], [.64, .56, -.02, .35], [.8, ex + .2, ey + .05, 0], [.9, ex + .05, ey, .1], [1, ex, ey, 0]]
    : [[0, -3.2, .6, .8], [.15, -2.9, .45, 1], [.38, -1.6, .05, 1.6], [.54, -1.15, .1, 0], [.64, -.56, .02, .3], [.77, ex - .18, ey + .04, 0], [.9, ex - .05, ey, .08], [1, ex, ey, 0]]
  return points.map(([offset, x, y, z]) => ({offset, x, y, z, side}))
}

/**
 * Two dice thrown by the roller's hoof. The faces always end on `values`: every spin is a whole number of turns
 * added to the orientation that puts the rolled value on top.
 */
export function DiceThrow({values, animate, color = '#c0533a'}) {
  const [settled, setSettled] = useState(!animate)
  const stage = useRef(null), hand = useRef(null)
  const dice = [useRef(null), useRef(null)], cubes = [useRef(null), useRef(null)], shadows = [useRef(null), useRef(null)]
  // Where the dice come to rest and how they lie: random but fixed for this throw.
  const pose = useMemo(() => values.map((value, index) => {
    const [x, y] = UP[value]
    return {end: [(index ? .8 : -.8) + rand(-.1, .1), rand(-.12, .12)], spin: rand(-14, 14), rx: x, ry: y,
      turns: [index ? 3 : -3, index ? -2 : 2, index ? 2 : -1]}
  }), [values[0], values[1]])
  const finalCube = ({rx, ry, spin}) => `rotateZ(${spin}deg) rotateX(${rx}deg) rotateY(${ry}deg)`
  const place = (x, y, z) => `translate3d(calc(var(--s) * ${x}), calc(var(--s) * ${y}), calc(var(--s) * ${z + .5}))`
  const shade = (x, y, z) => `translate3d(calc(var(--s) * ${x + z * .25}), calc(var(--s) * ${y + z * .3}), 1px) scale(${1 + z * .28})`

  useLayoutEffect(() => {
    if (!animate) return
    if (!stage.current?.animate) {
      setSettled(true)
      return
    }
    const running = []
    if (!fullThrow()) {
      // Calm throw: the dice drop where they lie, hop once and finish their turn. No flight across the board.
      playThrow(false)
      const calm = {duration: CALM_MS, fill: 'backwards', easing: 'ease-out'}
      pose.forEach((die, index) => {
        const [x, y] = die.end
        const hops = [[0, .9, 0], [.45, 0, 1], [.65, .15, 1], [.82, 0, 1], [1, 0, 1]]
        running.push(dice[index].current.animate(hops.map(([offset, z, opacity]) => ({offset, transform: place(x, y, z), opacity})), calm))
        running.push(shadows[index].current.animate(hops.map(([offset, z, opacity]) => ({offset, transform: shade(x, y, z), opacity: opacity * .85})), calm))
        const turn = share => `rotateZ(${die.spin + 90 * share * (index ? 1 : -1)}deg) rotateX(${die.rx + 360 * share}deg) rotateY(${die.ry}deg)`
        running.push(cubes[index].current.animate([{transform: turn(1)}, {offset: .45, transform: turn(.25)}, {transform: turn(0)}], calm))
      })
      const done = setTimeout(() => setSettled(true), CALM_MS)
      return () => { clearTimeout(done); running.forEach(animation => animation.cancel()) }
    }
    playThrow(true)
    const timing = {duration: THROW_MS, fill: 'backwards'}
    pose.forEach((die, index) => {
      const path = flight(index, die.end)
      running.push(dice[index].current.animate(path.map(({offset, x, y, z}) => ({offset, transform: place(x, y, z), opacity: offset < .1 ? 0 : 1})), timing))
      running.push(shadows[index].current.animate(path.map(({offset, x, y, z}) => ({offset, transform: shade(x, y, z), opacity: offset < .12 ? 0 : Math.max(.25, .85 - z * .25)})), timing))
      // Spins slow down after each bounce and end exactly on the final pose.
      const [tx, ty, tz] = die.turns
      const turn = share => `rotateZ(${die.spin + tz * 360 * share}deg) rotateX(${die.rx + tx * 360 * share}deg) rotateY(${die.ry + ty * 360 * share}deg)`
      running.push(cubes[index].current.animate([
        {offset: 0, transform: turn(1)}, {offset: .15, transform: turn(1)}, {offset: .5, transform: turn(.45)},
        {offset: .66, transform: turn(.2)}, {offset: .8, transform: turn(.05)}, {offset: 1, transform: turn(0)},
      ], timing))
    })
    running.push(hand.current.animate([
      {offset: 0, transform: 'translate(-70%, 45%) rotate(-28deg)', opacity: 0},
      {offset: .07, transform: 'translate(-8%, 14%) rotate(-34deg)', opacity: 1},
      {offset: .17, transform: 'translate(6%, -6%) rotate(16deg)', opacity: 1},
      {offset: .3, transform: 'translate(-60%, 40%) rotate(4deg)', opacity: 0},
      {offset: 1, transform: 'translate(-60%, 40%) rotate(4deg)', opacity: 0},
    ], {duration: THROW_MS, fill: 'both'}))
    const done = setTimeout(() => setSettled(true), THROW_MS)
    return () => { clearTimeout(done); running.forEach(animation => animation.cancel()) }
  }, [])

  const double = values[0] === values[1]
  return <div className={`mp-dice mp-dice-3d${settled ? '' : ' is-rolling'}`} role="status"
    aria-label={settled ? `Выпало ${values[0]} и ${values[1]}` : 'Кубики катятся'}>
    <div className="mp-dice-stage" ref={stage}>
      <div className="mp-dice-table">
        {pose.map((die, index) => <React.Fragment key={index}>
          <i className="mp-die-shadow" ref={shadows[index]} style={{transform: shade(die.end[0], die.end[1], 0)}}/>
          <div className="mp-die3d" ref={dice[index]} style={{transform: place(die.end[0], die.end[1], 0)}}>
            <Cube innerRef={cubes[index]} rotation={finalCube(die)}/>
          </div>
        </React.Fragment>)}
      </div>
      {animate && !settled && fullThrow() && <Hoof color={color} innerRef={hand}/>}
    </div>
    <span className={`mp-dice-sum${double && settled ? ' is-double' : ''}`} aria-hidden={!settled}>
      {settled ? `${values[0]} + ${values[1]} = ${values[0] + values[1]}${double ? ' · дубль!' : ''}` : 'Бросок…'}
    </span>
  </div>
}
