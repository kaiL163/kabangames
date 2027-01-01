// Builds the dark theme from the light stylesheets at compile time.
// Every rule that sets a colour gets a twin right after it, scoped to <html data-theme="dark">.
// The twin keeps the original specificity (via :where), so the cascade works exactly as in the light theme.
// Neutral colours (paper, ink, lines, muted text) flip their lightness; saturated accents stay as they are,
// pale tinted surfaces become deep tinted ones. Text that sits on an accent background in the same rule is
// left alone so lime buttons keep their dark labels.
import fs from 'node:fs'
import path from 'node:path'

const DARK = ':where(:root[data-theme="dark"])'
const SKIP_FILES = new Set(['boss.css','sigame.css','siHall.css','winter.css']) // These pages have their own palettes.
// .tt-hat is already dark; captions over illustrations must stay light on the picture;
// coloured Codenames cards are the key itself and keep their colours.
const SKIP_SELECTOR = /\.tt-hat\b|\.party-hero-art\b|\.cn-card\.is-(red|blue|green|assassin)\b/
const COLOR_PROPS = /^(color|background|background-color|background-image|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline|outline-color|box-shadow|text-shadow|filter|fill|stroke|stop-color|flood-color|caret-color|text-decoration|text-decoration-color|column-rule|accent-color|scrollbar-color|-webkit-text-stroke|-webkit-text-stroke-color|-webkit-tap-highlight-color|--.+)$/
const SHORTHAND = /^(border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|background|outline|text-decoration|column-rule)$/
const INK_HUE = 234
const TOKEN = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\([^)]*\)|\b(?:white|black)\b/gi

function parse(token) {
  const t = token.toLowerCase()
  if (t === 'white') return [255, 255, 255, 1]
  if (t === 'black') return [0, 0, 0, 1]
  if (t[0] === '#') {
    let h = t.slice(1)
    if (h.length <= 4) h = [...h].map(c => c + c).join('')
    const n = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
    return [...n, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1]
  }
  const parts = t.slice(t.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3 || parts.some(p => p.startsWith('var'))) return null
  const rgb = parts.slice(0, 3).map(p => p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p))
  const a = parts[3] == null ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])
  return rgb.some(Number.isNaN) || Number.isNaN(a) ? null : [...rgb, a]
}

function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

function fromHsl(h, s, l) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  return [0, 8, 4].map(n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))))
}

function format([r, g, b], a) {
  if (a >= 1) return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
  return `rgba(${r},${g},${b},${+a.toFixed(3)})`
}

// Accent: a saturated colour that is neither a pale surface nor nearly black. Those stay unchanged.
const chroma = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255

function isAccent(rgba) {
  const l = toHsl(rgba)[2]
  return chroma(rgba) >= .22 && l <= .85 && l >= .2
}

export function darken(token, {shadow = false} = {}) {
  const rgba = parse(token)
  if (!rgba) return token
  const [h, s, l] = toHsl(rgba)
  if (shadow && l < .5) return token // dark shadows stay dark
  if (isAccent(rgba)) return token
  let next
  // Paper surfaces (page, cards) keep their order: white cards stay a step above the cream page.
  const flipped = l >= .9 ? .115 + (l - .9) * .5 : .07 + (1 - l) * .9
  // Neutrals turn into the brand's cool ink-graphite; tinted ones keep a hint of their hue.
  if (chroma(rgba) < .1) next = fromHsl(INK_HUE, Math.min(.14, .06 + s * .3), flipped)
  else next = fromHsl(h, s * .4, flipped)
  return format(next, rgba[3])
}

function transform(value, options) {
  // Leave url(...) untouched: it may contain #fragment ids or encoded data.
  return value.split(/(url\([^)]*\))/i).map(part => part.startsWith('url(') ? part : part.replace(TOKEN, t => darken(t, options))).join('')
}

function collectVariables(dir) {
  const vars = {}
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(dir, file), 'utf8')
    for (const [, name, value] of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) vars[name] ??= value.trim()
  }
  return vars
}

function firstColor(rule, props, vars) {
  for (const node of rule.nodes ?? []) {
    if (node.type !== 'decl' || !props.test(node.prop)) continue
    const value = node.value.replace(/var\((--[\w-]+)[^)]*\)/g, (_, name) => vars[name] ?? '')
    const first = value.match(TOKEN)?.[0]
    const rgba = first && parse(first)
    if (rgba) return rgba
  }
  return null
}

// Lime button with a dark label: keep the label.
function accentBackground(rule, vars) {
  const bg = firstColor(rule, /^background(-color)?$/, vars)
  return Boolean(bg && isAccent(bg) && bg[3] > .6)
}

// Dark chip with a lime label (brand badge): keep the chip dark.
function accentOnInk(rule, vars) {
  const fg = firstColor(rule, /^color$/, vars), bg = firstColor(rule, /^background(-color)?$/, vars)
  return Boolean(fg && bg && isAccent(fg) && toHsl(bg)[2] < .25 && chroma(bg) < .1)
}

// Translucent dark plate with light text, e.g. a label laid over a picture: keep it exactly as it is.
function overlayLabel(rule, vars) {
  const fg = firstColor(rule, /^color$/, vars), bg = firstColor(rule, /^background(-color)?$/, vars)
  return Boolean(fg && bg && bg[3] < 1 && bg[3] > .4 && toHsl(bg)[2] < .3 && toHsl(fg)[2] > .75)
}

// Anything inside .theme-keep (an immersive game screen with its own art) keeps the light colours.
const KEEP = ':where(:not(.theme-keep, .theme-keep *))'
const PSEUDO_ELEMENT = /(?:::?(?:before|after|placeholder|selection|marker|backdrop|file-selector-button|first-line|first-letter)|::-(?:webkit|moz)-[\w-]+)(?:\([^)]*\))?$/

function keep(selector) {
  const pseudo = selector.match(PSEUDO_ELEMENT)
  return pseudo ? selector.slice(0, pseudo.index) + KEEP + pseudo[0] : selector + KEEP
}

function scope(selector) {
  return selector.split(',').map(part => {
    const s = part.trim()
    if (s.startsWith(':root')) return ':root:where([data-theme="dark"])' + s.slice(5)
    if (/^html\b/.test(s)) return 'html:where([data-theme="dark"])' + s.slice(4)
    if (/^body\b/.test(s)) return `${DARK} ${s}`
    return `${DARK} ${keep(s)}`
  }).join(',')
}

export default function darkTheme({srcDir}) {
  let vars
  return {
    postcssPlugin: 'kaban-dark-theme',
    Once(root) {
      const raw = root.source?.input?.file
      const file = raw && path.resolve(raw.split('?')[0])
      if (!file || !file.toLowerCase().startsWith(path.resolve(srcDir).toLowerCase()) || SKIP_FILES.has(path.basename(file))) return
      vars ??= collectVariables(srcDir)
      const rules = []
      root.walkRules(rule => {
        if (/keyframes$/i.test(rule.parent?.name ?? '') || SKIP_SELECTOR.test(rule.selector)) return
        rules.push(rule)
      })
      for (const rule of rules) {
        if (overlayLabel(rule, vars)) continue
        const keepText = accentBackground(rule, vars), keepBackground = accentOnInk(rule, vars)
        const decls = [], families = new Set()
        for (const node of rule.nodes ?? []) {
          if (node.type !== 'decl') continue
          const family = node.prop.match(SHORTHAND)?.[1]
          let value = node.value
          if (COLOR_PROPS.test(node.prop) && !(keepText && node.prop === 'color') &&
              !(keepBackground && /^background(-color)?$/.test(node.prop))) {
            value = transform(node.value, {shadow: /shadow$|^filter$/.test(node.prop)})
          }
          if (value !== node.value) {
            decls.push(node.clone({value}))
            if (family && SHORTHAND.test(node.prop) && node.prop === family) families.add(family)
          } else if ([...families].some(f => node.prop.startsWith(f + '-'))) {
            // A shorthand in the twin resets its longhands, so the longhands that followed it in the
            // original rule (border-bottom:0, background-size:cover…) must follow it in the twin too.
            decls.push(node.clone())
          }
        }
        if (!decls.length) continue
        const twin = rule.clone({selector: scope(rule.selector)})
        twin.removeAll()
        twin.append(decls)
        rule.after(twin)
      }
      // Native controls, scrollbars and autofill follow the theme too.
      if (path.basename(file) === 'style.css') {
        const native = root.first.clone({selector: ':root[data-theme="dark"]'})
        native.removeAll()
        native.append({prop: 'color-scheme', value: 'dark'})
        root.append(native)
      }
    },
  }
}
darkTheme.postcss = true
