# dsh-notify-browser

Workspace for the DeepSeek Harness audio-notification plugin: it plays a short WebAudio tone in the
browser tab that shows the GUI when a task finishes, when a card waits for approval or an answer, or
when a session fails. Russian copy: [README.ru.md](README.ru.md).

The reason the sound lives in the browser is reachability: the harness is often a process on another
machine, and the only thing connecting you to it is a browser tab. A tone synthesized on the server
would be heard by the server. A tone synthesized in the tab is heard by you, needs no audio devices
on the host, and follows the language, the volume and the mute button of the machine you are looking
at.

| Path | Role |
| --- | --- |
| `packages/@rkfg/dsh-notify-browser/` | the published package: host entry, browser bundle, bundle patch layer, locale, icon |
| `test/browser-bundle.test.mjs` | the browser half run in Node against a fake `window`, `AudioContext` and client services |
| `scripts/lint.sh` | syntax of every module, plus a parse of the patch layer, the manifests and the locale files |
| `scripts/check.sh` | the verification contour: static checks, the browser-bundle test, and a real boot of a web profile |
| `.github/workflows/` | CI on every push, and the tag-triggered publish to npm over OIDC |

## Install

```sh
dsh plugin --profile web add @rkfg/dsh-notify-browser@1.0.0
```

Restart the profile afterwards; a running process does not accept a new row. What the plugin does,
its settings and its limits are documented in
[the package README](packages/@rkfg/dsh-notify-browser/README.md).

## Development

```sh
npm ci          # the pinned harness tree; the contour runs this copy of the CLI, not a global one
npm run lint    # syntax and parses; needs only node and python3
npm test        # the browser bundle against a fake window
npm run check   # everything above plus a real boot on its own port
```

`scripts/check.sh` keeps the contour inside the repository: `DSH_HOME` points at `.dsh-test/`, the
harness runs on port 3183 (3184 for the second profile), and the live profile is never opened. It
builds two profiles that differ only in how the row arrives — inserted by a profile patch, or
inserted by the package's own bundle layer — boots each, and then reads what the page is handed:
`__DSH_BOOT__` in the served index must contain the entry, and the bundle the graph advertises must
be fetched back with the module id equal to the package name. A contour that cannot fail is a contour
that never runs, so `DSH_EXPECT_BOOT_FAILURE=1 npm run check` injects a row that cannot resolve and
requires the script to notice.

The published code is English throughout — comments, log lines, test labels. Cyrillic belongs to
`locale/*.json` and to `README.ru.md`, and `scripts/check.sh` fails anything else.

## Release

Push a tag whose name is the package version (`v1.0.1`), and `publish.yml` runs the contour, checks
the tag against `packages/@rkfg/dsh-notify-browser/package.json`, and publishes with provenance over
npm trusted publishing — no token is stored in the repository. The `npm` environment carries the
required-reviewer gate.

## License

MIT, see [LICENSE](LICENSE).
