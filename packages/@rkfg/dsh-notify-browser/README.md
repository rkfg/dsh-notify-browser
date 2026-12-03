# @rkfg/dsh-notify-browser

Audio notifications for DeepSeek Harness, **played by the browser tab**. The tones are synthesized with WebAudio inside the page that shows the GUI, so they are heard on the machine you are looking at — including when the harness itself runs on another host and you only have an SSH session and a browser. Russian copy: [README.ru.md](README.ru.md).

The host half of the package owns no behavior; it exists so the profile row is a plugin and so
`dsh-client-modules` can read the `dsh.client` declaration and serve the browser bundle. Everything else — signal detection, melodies, filters, settings — lives in `client.js`.

## Signals

| Moment | Signal source | Melody |
| --- | --- | --- |
| A session was busy and became idle (task finished) | `uiSession.sessionStatus[].running` | rising E5 → B5 |
| A permission card appeared (`pendingInteraction` with `toolName`) | `uiSession.sessionStatus[].pendingInteraction` | three notes A5 · A5 · D6 |
| A question or plan-review card appeared (`questions`, `kind: "plan-review"`) | same place | C5 → G5 |
| A session error | the forwarded `api-session/error` emit event | falling G4 → C4 |

Subagent sessions (`origin: "subagent"`) are **silent** by default: neither their completion nor
their cards are voiced, because a fan-out of children would only add noise. Bring them back with
`ignoreSubagents: false`.

### Why not `approval/request`

The obvious source — `ctx.remote.$on('approval/request')` — is a waterfall event, and
`dsh-client-ui-approval` and `dsh-client-ui-user-questions` answer it themselves **without calling
`next()`**, so a listener queued after them is never reached at all. The observable session status
(`ctx.uiSession.sessionStatus`) carries the same fact and cannot be swallowed on the way. If a build
has no `dsh-client-ui-session`, the plugin falls back to the forwarded `api-session/status` (task
completion only) and says so once in the console.

## Install

```sh
dsh plugin --profile web add @rkfg/dsh-notify-browser@1.0.0
```

Then restart the profile: a running process does not take a new row, and a changed module file needs
the same restart. In the GUI the same operation is **Plugins → install a package**.

### Without a package manager

The package is a bundle: `package.json` declares `dsh.bundle.patch: "./cordis.patch.yml"`, and that
layer is what turns an installed package into plugin rows. Adding the package name to
`dsh.profile.bundles` in `<profile>/package.json` is therefore enough — no hand-written YAML:

```json
{
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@rkfg/dsh-notify-browser"]
    }
  }
}
```

The layer itself is one row, named by package subpath because every patch-layer row resolves through
the package's `exports` map:

```yaml
- insert:
    - id: notify-browser
      name: '@rkfg/dsh-notify-browser'
```

To place the package by hand, copy this directory (the published file set) into
`<DSH_HOME>/profiles/<profile>/node_modules/@rkfg/dsh-notify-browser` and add the name to `bundles`.
A row inserted by a profile patch resolves the same way, so `name: '@rkfg/dsh-notify-browser'` works
in `cordis.patch.yml` too.

## Settings

The settings live in the page's `localStorage` under the key `dsh-notify`, as one JSON object. They
are read again before every signal, so an edit works without reloading the tab:

| Key | Values | Default | Effect |
| --- | --- | --- | --- |
| `enabled` | boolean | `true` | master switch |
| `volume` | `0`…`2` | `0.45` | above `1` the tone is amplified into clipping: audibly louder, with a buzz |
| `wave` | `sine`, `triangle`, `square`, `sawtooth` | `triangle` | oscillator waveform |
| `minGapMs` | `0`…`60000` | `1200` | pause before the same signal repeats |
| `onlyWhenUnattended` | boolean | `false` | stay silent while the tab is visible and focused |
| `ignoreSubagents` | boolean | `true` | do not voice subagent sessions |
| `notifications` | boolean | `false` | also raise a native browser notification |
| `sounds.done`, `sounds.approval`, `sounds.question`, `sounds.error` | boolean | `true` | per-signal switches |

```js
localStorage.setItem('dsh-notify', JSON.stringify({
  volume: 0.9,
  wave: 'sine',
  minGapMs: 800,
  onlyWhenUnattended: true,
  ignoreSubagents: false,
  notifications: true,
  sounds: { done: true, approval: true, question: true, error: false },
}))
```

There is deliberately no Settings section and no plugin `Config`: the settings belong to the browser
that plays them, not to the host, so a per-host configuration form would edit values the reader never
uses. This is the owner's choice, and it is why the entry exports no `Config`.

## Self-check

`window.__DSH_NOTIFY__` is the console entry point of the browser half. It exists even when the
subscription failed, so a broken page can still be diagnosed:

```js
__DSH_NOTIFY__.options            // the settings as they were applied at mount
__DSH_NOTIFY__.unlocked()         // has the AudioContext been raised by a gesture yet
__DSH_NOTIFY__.titles()           // the notification titles in the current page language
__DSH_NOTIFY__.test('approval')   // play one signal by hand, skipping the repeat gap
__DSH_NOTIFY__.setVolume(0.9)     // 0..2, saves and plays an example right away
__DSH_NOTIFY__.setWave('sine')    // sine | triangle | square | sawtooth
__DSH_NOTIFY__.set({ ignoreSubagents: false })  // save any part of the settings, return the result
```

A ready plugin says so once in the console: `[notify-browser] ready: done approval question error |
source uiSession.sessionStatus | volume 0.45 | gap 1200ms | subagents hidden=true`.

## Audio unlocking and language

Browsers refuse to start an `AudioContext` before the user has interacted with the page. The plugin
attaches its unlock to the first `pointerdown`, `keydown` or `touchstart`, and signals that arrived
before the unlock are compensated with a single tone rather than played as a pile-up. So the first
sound is heard after the first click — that is the browser's policy, not a defect.

Notification titles and the tool line of the body are translated through the client `locale` service
(`ctx.locale.register('notify-browser', …)` inside an effect, read back with `ctx.locale.bind`), so
selecting another language in Settings changes the next notification without a reload. The
dictionaries ship for `en` and `zh`; the English literals are inlined in the bundle, so a page
without the `locale` service — or a key a dictionary lacks — still reads `Task finished`,
`Approval needed`, `Agent is waiting for your answer`, `Session error`, `Tool: <name>`. A question
notification carries the question text itself, untranslated.

## Compatibility

Checked against `@deepseek-ai/dsh` 0.2.2-rc.5 with the `web` profile. `engines.dsh` is
`>=0.2.2-rc.5 <0.3.0-0`, which is what `dsh plugin add` reads as the compatibility gate. The client
bundle imports nothing, and the host entry imports nothing outside the Node builtins, so the package
declares no dependencies.

The browser boot graph identifies an entry by **package name**: the bundle registers itself as
`window.__ModuleLoader__.load({ id: "@rkfg/dsh-notify-browser" })` and is served as
`/plugins/??@rkfg/dsh-notify-browser/client.js&rev=…`. An id that is not the package name loads
nothing, which is why `scripts/check.sh` asserts the two are equal and then fetches the bundle from a
booting profile.

## Model Experience

None, as this package never sends text to a model.

#### KV Cache effect

Independent. The plugin observes the client's session status and synthesizes tones in the browser; it
adds nothing to the system prompt, to tool schemas, or to any conversation message, so it neither
extends nor invalidates a reusable prefix. Notification wording is registered as a client locale
dictionary, which lives in the page and is never sent anywhere.

## Known Limitations and Deferred Work

- **No Settings section** — the settings are a `localStorage` object in the page, edited through
  `__DSH_NOTIFY__.set()` or `localStorage.setItem`. A host-side form would show the values of the
  machine running the harness while the ones that matter are in each browser, and a per-browser
  durable store does not exist in the plugin surface today.
- **No sound until the page has taken a gesture** — the `AudioContext` is raised by the first
  `pointerdown`, `keydown` or `touchstart`. Signals that arrive earlier are compensated with one
  tone after the unlock, not replayed one by one.
- **Native notifications need the browser's permission** — `notifications: true` only asks for it
  when the permission is still `default`; a browser where it was denied stays silent, and the plugin
  does not re-ask.
- **Silence when the GUI tab is closed** — the sound is played by that tab. Closing it, or closing
  the laptop lid with the tab suspended, stops the audio; a second browser open on the same GUI plays
  the same signals twice.
- **No host-side fallback** — a profile without a web UI gets a host entry that logs one line and
  does nothing. For a headless profile the package is inert by design.
- **The fallback source knows only completion** — without `dsh-client-ui-session` the plugin listens
  to the forwarded `api-session/status`, which reports running/idle and errors but carries no
  permission or question card, so those signals are lost with a console warning.
- **Repeat detection is per signal, not per session** — `minGapMs` is applied to the signal kind
  across all sessions, so two sessions finishing within the gap produce one tone. This is deliberate
  for fan-out workloads and is the reason a burst of subagent completions cannot storm the mixer.
