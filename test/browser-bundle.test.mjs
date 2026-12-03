// Browser-bundle contour for @rkfg/dsh-notify-browser: the bundle is executed in Node
// against a fake window, AudioContext and client services, so every signal path, both
// notification languages and every settings filter are exercised without a browser.
//
// The bundle touches the environment only through `window.*` and through the `ctx` it is
// handed, which is what makes running it as a plain script possible.
import { readFileSync } from 'node:fs'

const client = new URL('../packages/@rkfg/dsh-notify-browser/client.js', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('../packages/@rkfg/dsh-notify-browser/package.json', import.meta.url), 'utf8'))
const source = readFileSync(client, 'utf8')

/** @param state initial AudioContext state, counts — call statistics */
function makeAudio(state, counts) {
  return class FakeAudioContext {
    constructor() {
      this.state = state
      this.currentTime = 0
      this.destination = { kind: 'destination' }
    }
    createOscillator() {
      counts.oscillators += 1
      return {
        type: '',
        frequency: { setValueAtTime: () => {} },
        connect: (node) => node,
        start: () => {
          counts.started += 1
        },
        stop: () => {},
      }
    }
    createGain() {
      counts.gains += 1
      return {
        gain: {
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
        },
        connect: (node) => node,
      }
    }
    resume() {
      this.state = 'running'
      return Promise.resolve()
    }
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

/**
 * A stand-in for `dsh-client-locale` that keeps the parts the bundle relies on: the
 * duplicate-locale rejection, a disposer that removes exactly what was registered, a
 * stable bound translate function, the active-lookup-then-English chain, and the answer
 * of the service to an unknown key — the key itself.
 *
 * @param passthrough when set, lookups always return the key, as a registered namespace
 *   without the requested entry would.
 * @param collide when set, registration throws, as it does when a namespace is already
 *   owned by another mount of the same plugin.
 */
function makeLocale(counts, { active = 'en', passthrough = false, collide = false } = {}) {
  const dicts = new Map()
  const bound = new Map()
  const state = { active }
  const locale = {
    register(ns, perLocale) {
      if (collide) throw new Error(`locale namespace "${ns}" already has locale "en"`)
      let box = dicts.get(ns)
      if (box === undefined) {
        box = new Map()
        dicts.set(ns, box)
      }
      for (const lang of Object.keys(perLocale)) {
        if (box.has(lang)) throw new Error(`locale namespace "${ns}" already has locale "${lang}"`)
      }
      for (const [lang, entries] of Object.entries(perLocale)) box.set(lang, entries)
      counts.registrations += 1
      counts.registered = Object.keys(perLocale).sort()
      return () => {
        let removed = false
        for (const [lang, entries] of Object.entries(perLocale)) {
          if (box.get(lang) === entries) {
            box.delete(lang)
            removed = true
          }
        }
        if (removed) counts.disposals += 1
      }
    },
    bind(ns) {
      let t = bound.get(ns)
      if (t === undefined) {
        t = (key, params) => {
          counts.lookups += 1
          if (passthrough) return key
          const box = dicts.get(ns)
          for (const lang of [state.active, 'en']) {
            const value = box?.get(lang)?.[key]
            if (value !== undefined) {
              return params === undefined
                ? value
                : value.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
            }
          }
          return key
        }
        bound.set(ns, t)
      }
      return t
    },
    /** Switch the active locale the way a language selection would. */
    select(lang) {
      state.active = lang
    },
  }
  return locale
}

/** Load the bundle into a fresh fake browser. */
function load(options = {}) {
  const counts = {
    oscillators: 0,
    gains: 0,
    started: 0,
    notifications: 0,
    registrations: 0,
    disposals: 0,
    lookups: 0,
    warns: [],
  }
  const handlers = new Map()
  const domListeners = []
  const effects = []
  const store = { value: options.storage ?? null }
  const fakeConsole = {
    info: () => {},
    warn: (message) => counts.warns.push(String(message)),
  }
  const window = {
    localStorage: {
      getItem: () => store.value,
      setItem: (_key, value) => {
        store.value = value
      },
    },
    document: {
      hidden: options.hidden ?? false,
      hasFocus: () => options.focus ?? true,
      addEventListener: (type) => {
        domListeners.push(type)
      },
    },
    AudioContext: makeAudio(options.audioState ?? 'running', counts),
    Notification: class FakeNotification {
      static permission = options.notificationPermission ?? 'denied'
      static requestPermission() {
        return Promise.resolve('granted')
      }
      constructor(title, init) {
        counts.notifications += 1
        counts.lastNotification = { title, init }
      }
    },
    __ModuleLoader__: {
      load: (bundle) => {
        counts.bundle = bundle
      },
    },
  }

  // Fake observable session status (a stand-in for uiSession.sessionStatus).
  const listeners = []
  const snapshot = new Map()
  const status = {
    subscribe: (fn) => {
      listeners.push(fn)
      return () => {}
    },
    getSnapshot: () => snapshot,
  }
  const rows = { byId: options.rows ?? {} }

  new Function('window', 'console', source)(window, fakeConsole)
  const bundle = counts.bundle
  const mod = bundle.factory(() => {
    throw new Error('the client bundle must not require anything')
  })

  const locale = options.locale === false
    ? void 0
    : makeLocale(counts, {
        active: options.localeActive ?? 'en',
        passthrough: options.locale === 'passthrough',
        collide: options.locale === 'collide',
      })

  const ctx = {
    remote:
      options.remote === false
        ? {}
        : {
            $on: (event, handler) => {
              handlers.set(event, handler)
            },
          },
    ...(options.uiSession === false ? {} : { uiSession: { sessionStatus: status } }),
    ...(options.sessions === false ? {} : { sessions: { list: { getSnapshot: () => rows } } }),
    ...(locale === undefined
      ? {}
      : {
          locale,
          // ctx.effect runs the callback now and keeps what it returns as the teardown.
          effect: (fn, label) => {
            effects.push({ label, dispose: fn() })
          },
        }),
  }

  /** Set a session status and notify subscribers. */
  const setStatus = (sessionId, value) => {
    snapshot.set(sessionId, value)
    for (const fn of listeners) fn()
  }

  mod.apply(ctx)
  return { window, counts, handlers, domListeners, mod, bundle, store, setStatus, rows, snapshot, locale, effects }
}

const checks = []
const check = (label, ok) => checks.push([label, ok])

// ---------- registration
const first = load({ rows: { 'session-main': { sessionId: 'session-main' } } })
check('the bundle registers under the package name', first.bundle.id === manifest.name)
check(
  'inject = remote + uiSession + sessions + locale',
  JSON.stringify(first.mod.inject) === '["remote","uiSession","sessions","locale"]',
)
check('the signal source is the observable status, without warnings', first.counts.warns.length === 0)
check('audio unlock is attached to gestures', first.domListeners.length === 3)
check('the self-check entry point exists', typeof first.window.__DSH_NOTIFY__?.test === 'function')

// ---------- the wording dictionary
check('the dictionary is registered once', first.counts.registrations === 1)
check('the dictionary covers en and zh', JSON.stringify(first.counts.registered) === '["en","zh"]')
check('the registration is an effect that names its owner', first.effects.length === 1 && typeof first.effects[0].label === 'string')
check(
  'a language switch changes the next title',
  (first.locale.select('zh'), first.window.__DSH_NOTIFY__.titles().approval === '需要批准')
    && (first.locale.select('en'), first.window.__DSH_NOTIFY__.titles().approval === 'Approval needed'),
)
check('unloading the entry disposes the dictionary', (first.effects[0].dispose(), first.counts.disposals === 1))
check('the English titles are the documented ones', JSON.stringify(first.window.__DSH_NOTIFY__.titles()) === JSON.stringify({
  done: 'Task finished',
  approval: 'Approval needed',
  question: 'Agent is waiting for your answer',
  error: 'Session error',
}))

const noLocale = load({ locale: false, rows: { s: {} } })
check('without ctx.locale the English literals are used', noLocale.window.__DSH_NOTIFY__.titles().question === 'Agent is waiting for your answer')
check('without ctx.locale there is no warning', noLocale.counts.warns.length === 0)

const passthrough = load({ locale: 'passthrough', notificationPermission: 'granted', storage: JSON.stringify({ minGapMs: 0, notifications: true }), rows: { s: {} } })
passthrough.setStatus('s', { running: true, pendingInteraction: { toolName: 'bash' } })
check(
  'a key the dictionary lacks falls back to English, not to the key itself',
  passthrough.counts.lastNotification?.title === 'Approval needed'
    && passthrough.counts.lastNotification?.init?.body === 'Tool: bash',
)

// ---------- task completion
const before = first.counts.started
first.setStatus('session-main', { running: true })
check('silent while the session starts working', first.counts.started === before)
first.setStatus('session-main', { running: false })
check('busy -> idle plays done (2 notes)', first.counts.started === before + 2)

const again = first.counts.started
first.setStatus('session-main', { running: true })
first.setStatus('session-main', { running: false })
check('a second done inside the repeat gap is skipped', first.counts.started === again)
first.setStatus('session-unknown', { running: false })
check('status:false without preceding work stays silent', first.counts.started === again)

// ---------- subagents stay quiet
const sub = load({
  storage: JSON.stringify({ minGapMs: 0 }),
  rows: { 'session-main': {}, 'session-child': { sessionId: 'session-child', origin: 'subagent' } },
})
const subBefore = sub.counts.started
sub.setStatus('session-child', { running: true })
sub.setStatus('session-child', { running: false })
check('a subagent session completion is not voiced', sub.counts.started === subBefore)
sub.setStatus('session-child', { running: true, pendingInteraction: { toolName: 'bash' } })
check('a permission card in a subagent session is silent too', sub.counts.started === subBefore)
sub.setStatus('session-main', { running: true })
sub.setStatus('session-main', { running: false })
check('an ordinary session still plays', sub.counts.started === subBefore + 2)

const shown = load({
  storage: JSON.stringify({ ignoreSubagents: false, minGapMs: 0 }),
  rows: { 'session-child': { origin: 'subagent' } },
})
shown.setStatus('session-child', { running: true })
shown.setStatus('session-child', { running: false })
check('ignoreSubagents:false brings subagent audio back', shown.counts.started === 2)

// ---------- waiting interactions (permission, question, plan)
const card = { toolName: 'bash' }
const pending = load({ storage: JSON.stringify({ minGapMs: 0 }), rows: { s: {} } })
const p0 = pending.counts.started
pending.setStatus('s', { running: true, pendingInteraction: card })
check('a permission card plays approval (3 notes)', pending.counts.started === p0 + 3)
const p1 = pending.counts.started
pending.setStatus('s', { running: true, pendingInteraction: card })
pending.setStatus('s', { running: true })
check('the same card on a status re-run does not repeat', pending.counts.started === p1)
pending.setStatus('s', { running: true, pendingInteraction: { toolName: 'write' } })
check('a new card plays again', pending.counts.started === p1 + 3)

const question = load({ storage: JSON.stringify({ minGapMs: 0 }), rows: { s: {} } })
const q0 = question.counts.started
question.setStatus('s', { running: true, pendingInteraction: { questions: [{ question: 'Which option?' }] } })
check('a question card plays question (2 notes)', question.counts.started === q0 + 2)

const plan = load({ storage: JSON.stringify({ minGapMs: 0 }), rows: { s: {} } })
const pl0 = plan.counts.started
plan.setStatus('s', { running: true, pendingInteraction: { kind: 'plan-review' } })
check('a plan card counts as a question', plan.counts.started === pl0 + 2)

// ---------- system notifications about a waiting interaction
const announced = load({
  storage: JSON.stringify({ minGapMs: 0, notifications: true }),
  notificationPermission: 'granted',
  rows: { s: {} },
})
announced.setStatus('s', { running: true, pendingInteraction: { toolName: 'bash' } })
check('the permission notification is shown', announced.counts.notifications === 1)
check('its title is localized', announced.counts.lastNotification?.title === 'Approval needed')
check('its body names the tool in English', announced.counts.lastNotification?.init?.body === 'Tool: bash')
announced.setStatus('s', { running: true, pendingInteraction: { questions: [{ question: 'Where should it go?' }] } })
check('the question notification carries the question text verbatim', /Where should it go\?/.test(String(announced.counts.lastNotification?.init?.body)))
check('the question is voiced', announced.counts.started === 5)

const announcedZh = load({
  localeActive: 'zh',
  storage: JSON.stringify({ minGapMs: 0, notifications: true }),
  notificationPermission: 'granted',
  rows: { s: {} },
})
announcedZh.setStatus('s', { running: true, pendingInteraction: { toolName: 'bash' } })
check('the same notification in Chinese', announcedZh.counts.lastNotification?.title === '需要批准' && announcedZh.counts.lastNotification?.init?.body === '工具：bash')

const quiet = load({ storage: JSON.stringify({ minGapMs: 0 }), rows: { s: {} } })
quiet.setStatus('s', { running: true, pendingInteraction: { toolName: 'bash' } })
check('system notifications are silent by default', quiet.counts.notifications === 0)

// ---------- errors
const errored = load({ storage: JSON.stringify({ minGapMs: 0 }), rows: { s: {}, c: { origin: 'subagent' } } })
const e0 = errored.counts.started
errored.handlers.get('api-session/error')('s', 'the model is unavailable')
check('a session error plays error (2 notes)', errored.counts.started === e0 + 2)
errored.handlers.get('api-session/error')('c', 'a subagent error')
check('a subagent session error is silent', errored.counts.started === e0 + 2)

// ---------- muting signals and live settings changes
const muted = load({ storage: JSON.stringify({ minGapMs: 0, sounds: { done: false } }), rows: { s: {} } })
muted.setStatus('s', { running: true })
muted.setStatus('s', { running: false })
check('sounds.done=false mutes done', muted.counts.started === 0)

const live = load({ storage: JSON.stringify({ minGapMs: 0 }), rows: { s: {} } })
live.setStatus('s', { running: true, pendingInteraction: { toolName: 'bash' } })
check('approval played', live.counts.started === 3)
live.store.value = JSON.stringify({ minGapMs: 0, sounds: { approval: false } })
live.setStatus('s', { running: true, pendingInteraction: { toolName: 'write' } })
check('a localStorage edit works without reloading the tab', live.counts.started === 3)

const unattended = load({ storage: JSON.stringify({ onlyWhenUnattended: true, minGapMs: 0 }), rows: { s: {} } })
unattended.setStatus('s', { running: true, pendingInteraction: { toolName: 'bash' } })
check('onlyWhenUnattended: silent while the page is focused', unattended.counts.started === 0)

const background = load({
  storage: JSON.stringify({ onlyWhenUnattended: true, minGapMs: 0 }),
  hidden: true,
  focus: false,
  rows: { s: {} },
})
background.setStatus('s', { running: true, pendingInteraction: { toolName: 'bash' } })
check('onlyWhenUnattended: plays in the background', background.counts.started === 3)

const broken = load({ storage: '{ not json', rows: { s: {} } })
broken.setStatus('s', { running: true })
broken.setStatus('s', { running: false })
check('a broken settings JSON is harmless', broken.counts.started === 2)

// ---------- volume
check('the default volume is 0.45', load().window.__DSH_NOTIFY__.options.volume === 0.45)
check('the default wave is triangle', load().window.__DSH_NOTIFY__.options.wave === 'triangle')
const loud = load()
check('setVolume returns the applied value', loud.window.__DSH_NOTIFY__.setVolume(1.2) === 1.2)
check('setVolume persists to localStorage', JSON.parse(loud.store.value).volume === 1.2)
check('setVolume plays an example right away', loud.counts.started > 0)
check('amplification above 1 is allowed', JSON.parse(loud.store.value).volume > 1)
check('an unknown wave falls back to triangle', load({ storage: JSON.stringify({ wave: 'nope' }) }).window.__DSH_NOTIFY__.options.wave === 'triangle')

// ---------- a blocked AudioContext
const locked = load({ audioState: 'suspended', rows: { s: {} } })
locked.setStatus('s', { running: true })
locked.setStatus('s', { running: false })
check('with a blocked context it is silent at first', locked.counts.started === 0)
await tick()
await tick()
check('after unlocking it catches up with a single signal', locked.counts.started === 2)

// ---------- a rejected subscription does not take the page down
let threw = null
const noRemote = load()
try {
  noRemote.mod.apply({})
} catch (error) {
  threw = error
}
check('a ctx without remote does not throw', threw === null)
check('a ctx without remote still exposes the self-check', typeof noRemote.window.__DSH_NOTIFY__?.test === 'function')

threw = null
try {
  load().mod.apply({ remote: { $on: () => { throw new Error('subscription failure') } } })
} catch (error) {
  threw = error
}
check('a throwing subscription does not escape', threw === null)

// A second mount on the same page would collide with the namespace the first one owns;
// the service rejects it, and a rejected registration must not abort the page.
const collide = load({ locale: 'collide', rows: { s: {} } })
check('a dictionary collision does not escape and keeps the page usable', collide.counts.warns.some((m) => m.includes('dictionary')))
check('a dictionary collision keeps the English wording', collide.window.__DSH_NOTIFY__.titles().error === 'Session error')

// ---------- the fallback path without uiSession
const fallback = load({
  uiSession: false,
  storage: JSON.stringify({ minGapMs: 0 }),
  rows: { s: {}, c: { origin: 'subagent' } },
})
check('without uiSession there is a warning and the forwarded status is used', fallback.counts.warns.some((m) => m.includes('sessionStatus')))
fallback.handlers.get('api-session/status')('s', true)
fallback.handlers.get('api-session/status')('s', false)
check('the fallback path plays task completion', fallback.counts.started === 2)
fallback.handlers.get('api-session/status')('c', true)
fallback.handlers.get('api-session/status')('c', false)
check('the fallback path also hides subagents', fallback.counts.started === 2)

let failures = 0
for (const [label, ok] of checks) {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`)
  if (!ok) failures += 1
}
console.log(`\nchecks: ${checks.length}, failures: ${failures}`)
process.exit(failures ? 1 : 0)
