window.__ModuleLoader__.load({
	id: "@rkfg/dsh-notify-browser",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		//#region settings
		/** Defaults; overridden by the JSON kept in localStorage under the dsh-notify key. */
		const DEFAULTS = {
			enabled: true,
			volume: 0.45,
			wave: "triangle",
			minGapMs: 1200,
			onlyWhenUnattended: false,
			ignoreSubagents: true,
			notifications: false,
			sounds: { done: true, approval: true, question: true, error: true },
		};
		const STORAGE_KEY = "dsh-notify";
		const WAVES = ["sine", "triangle", "square", "sawtooth"];

		function number(value, fallback, low, high) {
			const parsed = Number(value);
			if (!Number.isFinite(parsed)) return fallback;
			return Math.min(high, Math.max(low, parsed));
		}

		let cachedRaw;
		let cachedOptions;

		/**
		 * Page settings; a damaged JSON must not break the plugin. They are read again for
		 * every signal, so an edit in localStorage is picked up without reloading the tab.
		 */
		function readOptions() {
			let raw = null;
			try {
				raw = window.localStorage.getItem(STORAGE_KEY);
			} catch {}
			if (raw === cachedRaw && cachedOptions !== void 0) return cachedOptions;
			let stored = {};
			try {
				if (raw) stored = JSON.parse(raw) ?? {};
			} catch {}
			if (typeof stored !== "object" || stored === null) stored = {};
			const sounds = typeof stored.sounds === "object" && stored.sounds !== null ? stored.sounds : {};
			cachedRaw = raw;
			cachedOptions = {
				enabled: stored.enabled !== false,
				// Above 1 the tone is amplified into clipping: audibly louder, but with a buzz.
				volume: number(stored.volume, DEFAULTS.volume, 0, 2),
				wave: WAVES.includes(stored.wave) ? stored.wave : DEFAULTS.wave,
				minGapMs: number(stored.minGapMs, DEFAULTS.minGapMs, 0, 60000),
				onlyWhenUnattended: stored.onlyWhenUnattended === true,
				ignoreSubagents: stored.ignoreSubagents !== false,
				notifications: stored.notifications === true,
				sounds: {
					done: sounds.done !== false,
					approval: sounds.approval !== false,
					question: sounds.question !== false,
					error: sounds.error !== false,
				},
			};
			return cachedOptions;
		}

		/** Persist part of the settings; returns the applied result. */
		function saveSettings(patch) {
			let stored = {};
			try {
				stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)) ?? {};
			} catch {}
			if (typeof stored !== "object" || stored === null) stored = {};
			const merged = { ...stored, ...patch };
			try {
				window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
			} catch {}
			cachedRaw = void 0;
			return readOptions();
		}
		//#endregion

		//#region wording
		/**
		 * Notification wording belongs to the page, not to the host: the host half knows
		 * nothing about the language the reader picked. The dictionary is registered into the
		 * client `locale` service under LOCALE_NS and read back through a bound translate
		 * function, so a language switch changes the next notification without a reload.
		 */
		const LOCALE_NS = "notify-browser";
		const DICTIONARY = {
			en: {
				"title.done": "Task finished",
				"title.approval": "Approval needed",
				"title.question": "Agent is waiting for your answer",
				"title.error": "Session error",
				"body.tool": "Tool: {tool}",
			},
			zh: {
				"title.done": "任务完成",
				"title.approval": "需要批准",
				"title.question": "智能体正在等待你的回答",
				"title.error": "会话出错",
				"body.tool": "工具：{tool}",
			},
		};

		/**
		 * English literals kept in the bundle. They are what the reader sees when the page has
		 * no `locale` service at all, and they are also the last stop when a key is missing
		 * from a registered dictionary — the locale service answers an unknown key with the
		 * key itself, which would otherwise reach the notification as `title.done`.
		 */
		const FALLBACK = {
			"title.done": "Task finished",
			"title.approval": "Approval needed",
			"title.question": "Agent is waiting for your answer",
			"title.error": "Session error",
			"body.tool": "Tool: {tool}",
		};

		/** Set while the entry is mounted; unset means "no locale service on this page". */
		let translate;

		/** One piece of wording, in the page language, falling back to the English literal. */
		function text(key, params) {
			if (translate !== void 0) {
				let value;
				try {
					value = translate(key, params);
				} catch {
					value = void 0;
				}
				if (typeof value === "string" && value !== key) {
					return params === void 0 ? value : value.replace(/\{(\w+)\}/g, (match, name) =>
						name in params ? String(params[name]) : match);
				}
			}
			const literal = FALLBACK[key] ?? key;
			return params === void 0 ? literal : literal.replace(/\{(\w+)\}/g, (match, name) =>
				name in params ? String(params[name]) : match);
		}

		function title(kind) {
			return text(`title.${kind}`);
		}
		//#endregion

		//#region audio engine
		/** The notes of each signal: [frequency in Hz, start in seconds, duration in seconds]. */
		const NOTES = {
			done: [[659.25, 0, 0.16], [987.77, 0.14, 0.3]],
			approval: [[880, 0, 0.12], [880, 0.2, 0.12], [1174.66, 0.4, 0.24]],
			question: [[523.25, 0, 0.14], [783.99, 0.18, 0.26]],
			error: [[392, 0, 0.2], [261.63, 0.24, 0.42]],
		};

		let audio;
		let volume = DEFAULTS.volume;
		let wave = DEFAULTS.wave;
		let unlocked = false;
		let deferred = 0;
		let unlockArmed = false;
		const lastPlayed = new Map();

		/** One AudioContext per page; the browser only raises it after a user gesture. */
		function context() {
			const Ctor = window.AudioContext ?? window.webkitAudioContext;
			if (Ctor === void 0) return void 0;
			if (audio === void 0) {
				try {
					audio = new Ctor();
				} catch {
					return void 0;
				}
			}
			if (audio.state !== "running") {
				Promise.resolve(audio.resume()).then(() => {
					if (audio.state !== "running") return;
					unlocked = true;
					// Signals piled up while the page was silent: compensate with a single one.
					if (deferred > 0) {
						deferred = 0;
						emit("done");
					}
				}).catch(() => {});
				return void 0;
			}
			unlocked = true;
			return audio;
		}

		function tone(ac, frequency, start, duration) {
			const when = ac.currentTime + start;
			const oscillator = ac.createOscillator();
			const gain = ac.createGain();
			oscillator.type = wave;
			oscillator.frequency.setValueAtTime(frequency, when);
			gain.gain.setValueAtTime(0.0001, when);
			gain.gain.linearRampToValueAtTime(volume, when + 0.012);
			gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
			oscillator.connect(gain);
			gain.connect(ac.destination);
			oscillator.start(when);
			oscillator.stop(when + duration + 0.02);
		}

		/** Play the melody of a signal; the filters have already been checked by the caller. */
		function emit(kind) {
			const settings = readOptions();
			volume = settings.volume;
			wave = settings.wave;
			const ac = context();
			if (ac === void 0 || volume <= 0) {
				deferred += 1;
				return;
			}
			for (const [frequency, start, duration] of NOTES[kind]) tone(ac, frequency, start, duration);
		}

		/**
		 * Play a signal when it is enabled, not repeating too fast, and — for
		 * onlyWhenUnattended — when the page is not in front of the reader. Settings are read
		 * again here, so an edit in localStorage takes effect without a reload; `force` skips
		 * the repeat gap.
		 */
		function play(kind, options, force) {
			const settings = options ?? readOptions();
			if (!settings.enabled || settings.sounds[kind] === false || settings.volume <= 0) return;
			if (settings.onlyWhenUnattended && !window.document.hidden && window.document.hasFocus()) return;
			const now = Date.now();
			const previous = lastPlayed.get(kind);
			if (force !== true && previous !== void 0 && now - previous < settings.minGapMs) return;
			lastPlayed.set(kind, now);
			if (context() === void 0) {
				deferred += 1;
				return;
			}
			emit(kind);
		}

		function notify(options, kind, body) {
			if (!options.notifications || !("Notification" in window)) return;
			if (window.Notification.permission !== "granted") return;
			try {
				new window.Notification(title(kind), { body, tag: `dsh-notify-${kind}` });
			} catch {}
		}

		/** Unlock the audio and, when enabled, ask for notification permission on the first gesture. */
		function armUnlock(options) {
			if (unlockArmed) return;
			unlockArmed = true;
			for (const type of ["pointerdown", "keydown", "touchstart"]) {
				window.document.addEventListener(type, () => context(), { passive: true });
			}
			if (options.notifications && "Notification" in window && window.Notification.permission === "default") {
				try {
					Promise.resolve(window.Notification.requestPermission()).catch(() => {});
				} catch {}
			}
		}
		//#endregion

		//#region signal sources
		/**
		 * Classify an interaction that is waiting for the user. A permission card carries
		 * `toolName`, a question card carries a `questions` list (plan review cards land
		 * there too).
		 */
		function pendingKind(interaction) {
			if (interaction === null || typeof interaction !== "object") return "approval";
			if (Array.isArray(interaction.questions) || interaction.kind === "plan-review") return "question";
			return "approval";
		}

		/** Body text of the notification about a waiting interaction. */
		function pendingBody(interaction) {
			if (interaction === null || typeof interaction !== "object") return "";
			if (Array.isArray(interaction.questions)) {
				const first = interaction.questions[0];
				return String(first?.question ?? first?.header ?? "").slice(0, 180);
			}
			if (interaction.toolName) return text("body.tool", { tool: String(interaction.toolName) });
			return "";
		}

		/**
		 * Subagent sessions: their completion is not an event for the reader, so voicing them
		 * would only add noise.
		 */
		function isSubagentSession(sessions, sessionId) {
			if (sessions === void 0) return false;
			const snapshot = sessions.list?.getSnapshot?.();
			const row = snapshot?.byId?.[sessionId];
			if (row === void 0) return false;
			return row.origin === "subagent";
		}

		/**
		 * The primary signal source: the observable session status held by the client.
		 * `pendingInteraction` is the card waiting for the user (permission, question, plan);
		 * `running` says whether the session is working.
		 *
		 * The waterfall events `approval/request` and `user-questions/request` cannot be used
		 * for this: the UI plugins answer them themselves and never call `next()`, so a
		 * listener queued after them is not reached at all.
		 */
		function watchStatus(ctx, options) {
			const status = ctx.uiSession?.sessionStatus;
			if (typeof status?.subscribe !== "function" || typeof status.getSnapshot !== "function") return false;
			const sessions = ctx.sessions;
			const runningSeen = new Map();
			const pendingSeen = new Map();

			function handle() {
				const settings = readOptions();
				const snapshot = status.getSnapshot();
				if (!(snapshot instanceof Map)) return;
				for (const [sessionId, value] of snapshot) {
					const subagent = settings.ignoreSubagents && isSubagentSession(sessions, sessionId);
					const pending = value?.pendingInteraction;
					const wasPending = pendingSeen.get(sessionId);
					if (pending !== void 0 && pending !== wasPending) {
						pendingSeen.set(sessionId, pending);
						if (!subagent) {
							const kind = pendingKind(pending);
							play(kind, settings);
							notify(settings, kind, pendingBody(pending));
						}
					} else if (pending === void 0) {
						pendingSeen.delete(sessionId);
					}
					const running = value?.running;
					if (runningSeen.get(sessionId) === true && running === false && !subagent) play("done", settings);
					runningSeen.set(sessionId, running);
				}
				for (const sessionId of [...pendingSeen.keys()]) {
					if (!snapshot.has(sessionId)) pendingSeen.delete(sessionId);
				}
			}

			status.subscribe(handle);
			handle();
			return true;
		}

		/**
		 * Fallback source for a build without the observable status (no dsh-client-ui-session):
		 * only session completion, from the status forwarded by the host.
		 */
		function watchForwardedStatus(ctx) {
			const running = new Map();
			ctx.remote.$on("api-session/status", (sessionId, isRunning) => {
				if (isSubagentSession(ctx.sessions, sessionId)) return;
				if (isRunning) {
					running.set(sessionId, true);
					return;
				}
				if (running.get(sessionId) !== true) return;
				running.delete(sessionId);
				play("done");
			});
		}
		//#endregion

		//#region plugin
		/** Required browser services: host event forwarding, session status, the session list, page wording. */
		const inject = ["remote", "uiSession", "sessions", "locale"];

		function apply(ctx) {
			const options = readOptions();
			volume = options.volume;
			wave = options.wave;
			armUnlock(options);

			// The dictionary is a registration, so it lives in an effect: unloading the entry
			// removes it again instead of leaving a namespace owned by nobody.
			if (typeof ctx?.locale?.register === "function" && typeof ctx.locale.bind === "function") {
				try {
					ctx.effect(() => ctx.locale.register(LOCALE_NS, DICTIONARY), "notify-browser: dictionary");
					translate = ctx.locale.bind(LOCALE_NS);
				} catch (error) {
					translate = void 0;
					console.warn("[notify-browser] cannot register the wording dictionary, using English:", error);
				}
			}

			/** Self-check entry point in the browser console. */
			window.__DSH_NOTIFY__ = {
				version: "3",
				mountedAt: new Date().toISOString(),
				options,
				settingsKey: STORAGE_KEY,
				unlocked: () => unlocked,
				/** Titles as the next notification would use them, in the page language. */
				titles: () => ({
					done: title("done"),
					approval: title("approval"),
					question: title("question"),
					error: title("error"),
				}),
				/** Trigger one signal by hand, skipping the repeat gap. */
				test: (kind) => play(kind ?? "done", void 0, true),
				/** Volume 0..2 (above 1 clips); saves and immediately plays an example. */
				setVolume: (value) => {
					const saved = saveSettings({ volume: number(value, DEFAULTS.volume, 0, 2) });
					volume = saved.volume;
					wave = saved.wave;
					play("done", void 0, true);
					return saved.volume;
				},
				/** Waveform: sine | triangle | square | sawtooth. */
				setWave: (value) => saveSettings({ wave: value }).wave,
				/** Save arbitrary settings and return the applied ones. */
				set: (patch) => saveSettings(patch),
			};

			// A subscription failure must not take the page down: a plugin that throws in the
			// boot graph aborts the start of the whole interface.
			if (typeof ctx?.remote?.$on !== "function") {
				console.warn("[notify-browser] no ctx.remote.$on — audio not connected");
				return;
			}
			let source = "none";
			try {
				if (watchStatus(ctx, options)) {
					source = "uiSession.sessionStatus";
				} else {
					watchForwardedStatus(ctx);
					source = "api-session/status";
					console.warn("[notify-browser] no ctx.uiSession.sessionStatus — task completion only");
				}
				// An error arrives as a host emit event: it is not part of a waterfall chain, so
				// it always reaches this listener.
				ctx.remote.$on("api-session/error", (sessionId, message) => {
					if (isSubagentSession(ctx.sessions, sessionId)) return;
					play("error");
					notify(options, "error", String(message ?? ""));
				});
			} catch (error) {
				console.warn("[notify-browser] cannot subscribe to session events:", error);
				return;
			}
			const kinds = Object.entries(options.sounds).filter(([, on]) => on).map(([kind]) => kind);
			console.info(
				`[notify-browser] ready: ${kinds.join(" ")} | source ${source}`
					+ ` | volume ${options.volume} | gap ${options.minGapMs}ms | subagents hidden=${options.ignoreSubagents}`,
			);
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
