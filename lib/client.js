window.__ModuleLoader__.load({
	id: "dsh-easy-prompt",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		//#region \0rolldown/runtime.js
		var __create = Object.create;
		var __defProp = Object.defineProperty;
		var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
		var __getOwnPropNames = Object.getOwnPropertyNames;
		var __getProtoOf = Object.getPrototypeOf;
		var __hasOwnProp = Object.prototype.hasOwnProperty;
		var __copyProps = (to, from, except, desc) => {
			if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
				key = keys[i];
				if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
					get: ((k) => from[k]).bind(null, key),
					enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
				});
			}
			return to;
		};
		var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
			value: mod,
			enumerable: true
		}) : target, mod));
		//#endregion
		let react = require("react");
		react = __toESM(react, 1);
		//#region src/command.ts
		/** `/name` — letters, digits, underscore, hyphen; the shape the composer claims. */
		const COMMAND_RE = /^(\s*)\/([A-Za-z0-9_][A-Za-z0-9_-]*)([ \t]*)([\s\S]*)$/;
		/** Only slashes: a command still being typed, or stray slashes after one. */
		const BARE_SLASHES_RE = /^\/+$/;
		/**
		* Split a draft into its command prefix and its body.
		*
		* A bare `/`, a command with no body, and a non-command draft all resolve to a body
		* of `''` or the whole text respectively, so callers can treat `body === ''` as
		* "nothing to enhance" without re-deriving the rule.
		*
		* @param draft - the raw composer text.
		* @returns the prefix, the command token, and the body.
		*/
		function splitCommand(draft) {
			const text = typeof draft === "string" ? draft : "";
			const match = COMMAND_RE.exec(text);
			if (match === null) {
				const bare = text.trim();
				if (BARE_SLASHES_RE.test(bare)) return {
					prefix: bare,
					command: bare,
					body: ""
				};
				return {
					prefix: "",
					command: "",
					body: bare
				};
			}
			const lead = match[1] ?? "";
			const name = match[2] ?? "";
			const gap = match[3] ?? "";
			const rest = match[4] ?? "";
			const restLead = /^\s*/.exec(rest)?.[0] ?? "";
			const body = rest.trim();
			if (body === "" || BARE_SLASHES_RE.test(body)) return {
				prefix: lead + "/" + name,
				command: "/" + name,
				body: ""
			};
			const separator = gap + restLead === "" ? " " : gap + restLead;
			return {
				prefix: lead + "/" + name + separator,
				command: "/" + name,
				body
			};
		}
		//#endregion
		//#region src/settings-fields.ts
		/**
		* The settings-page fields' closed value sets, defaults and bounds.
		*
		* Pure data with no host imports, so both halves read the same values: the host Config
		* schema and resolver (config.ts) and the browser settings section (client/settings.ts),
		* which validates before Save and must agree with what the schema accepts.
		*
		* @module dsh-easy-prompt/settings-fields
		*/
		/**
		* Settings-page mode choices, in display order. `detailed` is `standard` with a different
		* prompt template only, so every mode-keyed decision outside the template treats it as
		* `standard` (same length ceiling, same optional acceptance clause).
		*/
		const MODE_VALUES = [
			"standard",
			"detailed",
			"light"
		];
		/** Settings-page model-source choices, in display order. */
		const MODEL_SOURCE_VALUES = ["conversation", "dedicated"];
		const CONVERSATION_EFFORT_VALUES = [
			"follow",
			"low",
			"medium",
			"high",
			"xhigh",
			"max"
		];
		const DEFAULT_CONVERSATION_EFFORT = "follow";
		/** Mode used when none is saved. */
		const DEFAULT_MODE = "standard";
		/** Model source used when none is saved. */
		const DEFAULT_MODEL_SOURCE = "conversation";
		const SHOW_SIDEBAR_REFINE_STATUS_FIELD = "showSidebarRefineStatus";
		const SHORTCUT_DEFAULTS = {
			refineShortcut: "Ctrl+P",
			refineAndSendShortcut: "Ctrl+Shift+P",
			revertShortcut: "",
			retryShortcut: "",
			iterateShortcut: ""
		};
		/** Empty disables the binding; letter or digit combos require Ctrl, Alt or Meta. */
		const REFINE_SHORTCUT_PATTERN = /^(?:|ShiftLeft\+ShiftRight|(?=(?:Ctrl|Alt|Meta)\+)(?:Ctrl\+)?(?:Alt\+)?(?:Meta\+)?(?:Shift\+)?[A-Z0-9])$/u;
		function shortcutOf(field, value) {
			return typeof value === "string" && REFINE_SHORTCUT_PATTERN.test(value) ? value : SHORTCUT_DEFAULTS[field];
		}
		/**
		* Whether a value is one of a closed set of choices.
		*
		* @param value - anything.
		* @param allowed - the choices.
		* @returns true when `value` is one of them.
		*/
		function isOneOf(value, allowed) {
			return allowed.includes(value);
		}
		//#endregion
		//#region src/values.ts
		/**
		* Coercions for values that arrive untyped from the host (loader config, request bodies,
		* service payloads). One implementation each, so every boundary treats malformed input
		* the same way.
		*
		* @module dsh-easy-prompt/values
		*/
		/**
		* View any value as a plain field bag.
		*
		* @param value - anything.
		* @returns the value itself when it is a non-null object, else an empty object.
		*/
		function asRecord(value) {
			return value !== null && typeof value === "object" ? value : {};
		}
		//#endregion
		//#region src/client/shortcut.ts
		/**
		* Keyboard bindings for the focused composer. The legacy left + right Shift chord observes
		* the two physical Shift keys without consuming their events.
		*
		* The editor carries `data-composer-input` and
		* the star is mounted inside that editor's `data-composer-card`; comparing the two cards keeps
		* a resident or hidden composer from refining another session's draft.
		*
		* @module dsh-easy-prompt/client/shortcut
		*/
		/** `KeyboardEvent.code` of the two physical Shift keys. */
		const LEFT_SHIFT = "ShiftLeft";
		const RIGHT_SHIFT = "ShiftRight";
		/** The host's composer markers (InputBar); see {@link isComposerEvent}. */
		const COMPOSER_INPUT = "[data-composer-input=\"true\"]";
		const COMPOSER_CARD = "[data-composer-card]";
		/** Fallback for hosts that do not mark the editor but still expose a contenteditable. */
		const CONTENT_EDITABLE = "[contenteditable=\"true\"]";
		/** A keydown target as a DOM element, without requiring the same realm's `Element` class. */
		function asElement(value) {
			const element = value;
			return element !== null && typeof element === "object" && typeof element.closest === "function" ? element : null;
		}
		/**
		* Whether a key event happened in the composer that owns `star`.
		*
		* The star itself also counts, so a star focused by keyboard takes the chord too. Without a star
		* element (tests, or a host that has not mounted the ref yet) the editor marker alone decides;
		* without a card (older hosts) the chord is allowed rather than silently lost.
		*
		* @param target - the key event's target.
		* @param star - the star's root element, or null before it is mounted.
		*/
		function isComposerEvent(target, star) {
			const element = asElement(target);
			if (element === null) return false;
			if (star !== null && typeof star.contains === "function" && star.contains(element)) return true;
			const editor = element.closest(COMPOSER_INPUT) ?? element.closest(CONTENT_EDITABLE);
			if (editor === null) return false;
			if (star === null || typeof star.closest !== "function") return true;
			const card = star.closest(COMPOSER_CARD);
			return card === null || card.contains(editor);
		}
		/** Leave composition and platform text-entry gestures alone, including AltGr. */
		function isShortcutComposition(event) {
			return event.isComposing || event.keyCode === 229 || event.key === "Process" || event.key === "Dead" || event.getModifierState?.("AltGraph") === true;
		}
		/** The same recorded string is used for settings and key matching. */
		function refineShortcutFromKey(event) {
			if (isShortcutComposition(event) || !(event.ctrlKey || event.altKey || event.metaKey)) return void 0;
			const key = /^(?:Key([A-Z])|Digit([0-9]))$/u.exec(event.code);
			if (key === null) return void 0;
			return [
				event.ctrlKey && "Ctrl",
				event.altKey && "Alt",
				event.metaKey && "Meta",
				event.shiftKey && "Shift",
				key[1] ?? key[2]
			].filter(Boolean).join("+");
		}
		/** Install a binding for one visible, enabled composer action. */
		function useComposerShortcut(run, shortcut, enabled, rootRef) {
			const latest = react.default.useRef(run);
			react.default.useEffect(() => {
				latest.current = run;
			}, [run]);
			react.default.useEffect(() => {
				if (!enabled || shortcut === "" || typeof window === "undefined" || typeof window.addEventListener !== "function") return void 0;
				if (shortcut === "ShiftLeft+ShiftRight") return listenForBothShifts(rootRef, () => latest.current());
				const onKeyDown = (event) => {
					const root = rootRef.current;
					if (event.defaultPrevented || root === null || root.isConnected === false || refineShortcutFromKey(event) !== shortcut) return;
					const target = asElement(event.target);
					if (target === null || target.closest("[inert]") !== null) return;
					const card = root.closest(COMPOSER_CARD);
					const editor = target.closest(COMPOSER_INPUT);
					if (!root.contains(target) && (card === null || editor?.closest(COMPOSER_CARD) !== card)) return;
					event.preventDefault();
					if (!event.repeat) latest.current();
				};
				window.addEventListener("keydown", onKeyDown);
				return () => {
					window.removeEventListener("keydown", onKeyDown);
				};
			}, [
				shortcut,
				enabled,
				rootRef
			]);
		}
		/**
		* Run the star's action when the left and right Shift keys are pressed together in the composer.
		*
		* The two keydowns may arrive in either order. The chord fires once per press: holding either
		* Shift does not repeat it, and both must be released before the next chord. A non-Shift key
		* pressed between the two Shifts, or Ctrl/Alt/Meta held with them, cancels the chord. Losing
		* the window or moving focus out of the composer clears the held keys, so a missing keyup can
		* not make a later single Shift look like half of a chord.
		*
		* @param star - ref to the star's root element, used to identify its composer card.
		* @param run - the star's own action.
		*/
		function listenForBothShifts(star, run) {
			let left = false;
			let right = false;
			/** The current chord already ran; released only when both Shifts are up. */
			let fired = false;
			/** A non-Shift key was pressed while a Shift was down, so this is not the two-key chord. */
			let dirty = false;
			const reset = () => {
				left = false;
				right = false;
				fired = false;
				dirty = false;
			};
			const onKeyDown = (event) => {
				if (event.isComposing) return;
				if (!isComposerEvent(event.target, star.current)) {
					reset();
					return;
				}
				if (event.code === LEFT_SHIFT || event.code === RIGHT_SHIFT) {
					if (event.ctrlKey || event.altKey || event.metaKey) {
						dirty = true;
						return;
					}
					if (event.code === LEFT_SHIFT) left = true;
					else right = true;
					if (left && right && !fired && !dirty) {
						fired = true;
						run();
					}
					return;
				}
				if (left || right) dirty = true;
			};
			const onKeyUp = (event) => {
				if (event.code === LEFT_SHIFT) left = false;
				else if (event.code === RIGHT_SHIFT) right = false;
				else return;
				if (!left && !right) {
					fired = false;
					dirty = false;
				}
			};
			const onFocusIn = (event) => {
				if (!isComposerEvent(event.target, star.current)) reset();
			};
			const onFocusOut = (event) => {
				if (isComposerEvent(event.target, star.current) && !isComposerEvent(event.relatedTarget, star.current)) reset();
			};
			window.addEventListener("keydown", onKeyDown, true);
			window.addEventListener("keyup", onKeyUp, true);
			window.addEventListener("focusin", onFocusIn, true);
			window.addEventListener("focusout", onFocusOut, true);
			window.addEventListener("blur", reset);
			return () => {
				window.removeEventListener("keydown", onKeyDown, true);
				window.removeEventListener("keyup", onKeyUp, true);
				window.removeEventListener("focusin", onFocusIn, true);
				window.removeEventListener("focusout", onFocusOut, true);
				window.removeEventListener("blur", reset);
			};
		}
		//#endregion
		//#region src/api-routes.ts
		/** Wire paths shared by the Host and the browser, without runtime-specific dependencies. */
		const PLUGIN_ID = "dsh-easy-prompt";
		const API_PREFIX = `/${PLUGIN_ID}/api`;
		const POST = Object.freeze({
			improve: "improve",
			completion: "completion",
			answer: "answer",
			cancel: "cancel",
			inspiration: "inspiration"
		});
		/** Reuse prompts at this point in the conversation, or request additional ones. */
		const INSPIRATION_REQUEST = Object.freeze({
			get: "get",
			more: "more"
		});
		function apiPath(endpoint) {
			return `${API_PREFIX}/${endpoint}`;
		}
		//#endregion
		//#region src/client/settings.ts
		/**
		* The plugin's settings section on the DSH 0.2+ Plugins page (`plugins.bundle.config`).
		*
		* Fields are the host Config's `.volatile()` keys, edited through the host's shared
		* `configForms` entry form and saved together with the host `SettingsForm` (staged:
		* only Save writes). Holding and sliding the composer star also picks the improvement mode
		* (mode.ts): it writes the same field at once through the same entry form, so the two stay in sync.
		*
		* Host primitives are reached through the runtime `require` the module loader gives the
		* bundle, and described structurally here, so a primitives version skew degrades to "no
		* settings section" instead of breaking the composer button.
		*
		* @module dsh-easy-prompt/client/settings
		*/
		const SETTINGS_STATE_SOURCE = "settingsState";
		const SETTINGS_STATE_HOOK = "useSettingsState";
		/** Field names, as declared in the host Config. */
		const FIELD = {
			mode: "defaultMode",
			source: "modelSource",
			provider: "provider",
			model: "model",
			effort: "dedicatedReasoningEffort",
			conversationEffort: "conversationReasoningEffort",
			maxQuestions: "maxQuestions",
			lookupRounds: "sessionLookupRounds",
			completionAnswers: "completionAnswers",
			completionRounds: "completionRounds",
			completionWeb: "completionWebSearch",
			autoInspiration: "autoInspiration",
			multiDraftsEnabled: "multiDraftsEnabled",
			refineAndSend: "refineAndSend",
			/** The first-use window was shown or dismissed (see onboarding.ts); no settings-page row. */
			onboardingSeen: "onboardingSeen"
		};
		/** The whole-number fields, bounded by the same constants as the host Config schema. */
		const NUMBER_FIELDS = {
			maxQuestions: {
				field: FIELD.maxQuestions,
				min: 1,
				max: Infinity,
				fallback: 5,
				label: "settingsMaxQuestions",
				hint: "settingsMaxQuestionsHint"
			},
			lookupRounds: {
				field: FIELD.lookupRounds,
				min: 0,
				max: 10,
				fallback: 3,
				label: "settingsLookupRounds",
				hint: "settingsLookupRoundsHint"
			},
			completionAnswers: {
				field: FIELD.completionAnswers,
				min: 1,
				max: 8,
				fallback: 4,
				label: "settingsCompletionCandidateAnswers",
				hint: "settingsCompletionCandidateAnswersHint"
			},
			completionRounds: {
				field: FIELD.completionRounds,
				min: 0,
				max: 10,
				fallback: 1,
				label: "settingsCompletionRounds",
				hint: "settingsCompletionRoundsHint"
			}
		};
		const SHORTCUT_ROWS = [
			{
				field: "refineShortcut",
				label: "settingsShortcutRefine"
			},
			{
				field: "refineAndSendShortcut",
				label: "buttonSend",
				requiresSend: true
			},
			{
				field: "revertShortcut",
				label: "revert"
			},
			{
				field: "retryShortcut",
				label: "retry"
			},
			{
				field: "iterateShortcut",
				label: "iterate"
			}
		];
		function shortcutConflict(shortcuts, refineAndSend) {
			const bound = SHORTCUT_ROWS.filter((spec) => !("requiresSend" in spec && spec.requiresSend) || refineAndSend).map(({ field }) => shortcuts[field]).filter(Boolean);
			return new Set(bound).size !== bound.length;
		}
		/** The number fields in display order. */
		const NUMBER_KEYS = Object.keys(NUMBER_FIELDS);
		/**
		* Label and description (hint) of each mode; the settings page shows both, the first-use window
		* the descriptions. The settings page's display order comes from MODE_VALUES.
		*/
		const MODE_COPY = {
			standard: {
				label: "modeStandard",
				hint: "modeStandardHint"
			},
			detailed: {
				label: "modeDetailed",
				hint: "modeDetailedHint"
			},
			light: {
				label: "modeLight",
				hint: "modeLightHint"
			}
		};
		/**
		* Draft text of an on/off field. The host form model stages every field as text and ships
		* only text and number specs, so a switch stages one of these and {@link settingsFlagField}
		* turns it into the boolean the host Config schema declares.
		*/
		const FLAG_TEXT = Object.freeze({
			on: "true",
			off: "false"
		});
		/**
		* Conversion spec of an on/off field, in the shape of the host's `settingsTextField`.
		*
		* @param field - field name in the host Config.
		* @returns the spec: an empty draft clears the field (the schema default applies again),
		*   'true'/'false' set it, anything else is invalid and blocks the save.
		*/
		function settingsFlagField(field) {
			return {
				field,
				format: (value) => value === true ? FLAG_TEXT.on : value === false ? FLAG_TEXT.off : "",
				parse: (text) => text === "" ? { kind: "clear" } : text === FLAG_TEXT.on ? {
					kind: "set",
					value: true
				} : text === FLAG_TEXT.off ? {
					kind: "set",
					value: false
				} : void 0
			};
		}
		/** A staged on/off draft as a boolean; empty (nothing saved) reads as the default. */
		function flagOf(text, fallback) {
			return text === FLAG_TEXT.on ? true : text === FLAG_TEXT.off ? false : fallback;
		}
		/** Separator inside the `<select>` value; provider/model ids never contain it. */
		const ROUTE_SEP = "\0";
		/** Session projections may also carry adapter-specific ids. */
		function effortLabel(value, t) {
			if (value === void 0) return t("settingsEffortDefault");
			return isOneOf(value, CONVERSATION_EFFORT_VALUES) ? t("effort_" + value) : value;
		}
		/** Mode, source and conversation effort fields store a closed set; anything else reads as the default. */
		function pick(text, allowed, fallback) {
			return isOneOf(text, allowed) ? text : fallback;
		}
		/**
		* Build the section's state store and actions over one configForms entry.
		*
		* @param primitives - host settings primitives.
		* @param scope - `configForms.get(ENTRY_ID)`.
		* @param loadCatalog - reads the host model catalog.
		* @returns the store, the actions the component injects, and a disposer.
		*/
		function settingsSection(primitives, scope, loadCatalog) {
			const form = new primitives.SettingsFormModel(scope, [
				primitives.settingsTextField(FIELD.mode),
				primitives.settingsTextField(FIELD.source),
				primitives.settingsTextField(FIELD.provider),
				primitives.settingsTextField(FIELD.model),
				primitives.settingsTextField(FIELD.effort),
				primitives.settingsTextField(FIELD.conversationEffort),
				...NUMBER_KEYS.map((key) => primitives.settingsNumberField(NUMBER_FIELDS[key].field)),
				settingsFlagField(FIELD.completionWeb),
				settingsFlagField(FIELD.autoInspiration),
				settingsFlagField(FIELD.multiDraftsEnabled),
				settingsFlagField(SHOW_SIDEBAR_REFINE_STATUS_FIELD),
				settingsFlagField(FIELD.refineAndSend),
				...SHORTCUT_ROWS.map(({ field }) => ({
					field,
					format: (value) => shortcutOf(field, value),
					parse: (text) => REFINE_SHORTCUT_PATTERN.test(text) ? {
						kind: "set",
						value: text
					} : void 0
				}))
			]);
			let catalog = {
				status: "idle",
				groups: []
			};
			const catalogListeners = /* @__PURE__ */ new Set();
			const formStore = form.bind(() => {
				const source = pick(form.field(FIELD.source).text, MODEL_SOURCE_VALUES, DEFAULT_MODEL_SOURCE);
				const provider = form.field(FIELD.provider).text;
				const model = form.field(FIELD.model).text;
				const numbers = Object.fromEntries(NUMBER_KEYS.map((key) => [key, form.field(NUMBER_FIELDS[key].field).text]));
				const shortcuts = Object.fromEntries(SHORTCUT_ROWS.map(({ field }) => [field, shortcutOf(field, form.field(field).text)]));
				const refineAndSend = flagOf(form.field(FIELD.refineAndSend).text, true);
				const shell = form.shell();
				return {
					...shell,
					invalid: shell.invalid || source === "dedicated" && (provider === "" || model === "") || NUMBER_KEYS.some((key) => !validNumber(numbers[key], NUMBER_FIELDS[key])) || shortcutConflict(shortcuts, refineAndSend),
					mode: pick(form.field(FIELD.mode).text, MODE_VALUES, DEFAULT_MODE),
					source,
					provider,
					model,
					effort: form.field(FIELD.effort).text,
					conversationEffort: pick(form.field(FIELD.conversationEffort).text, CONVERSATION_EFFORT_VALUES, DEFAULT_CONVERSATION_EFFORT),
					...numbers,
					completionWebSearch: flagOf(form.field(FIELD.completionWeb).text, false),
					autoInspiration: flagOf(form.field(FIELD.autoInspiration).text, false),
					multiDraftsEnabled: flagOf(form.field(FIELD.multiDraftsEnabled).text, false),
					showSidebarRefineStatus: flagOf(form.field(SHOW_SIDEBAR_REFINE_STATUS_FIELD).text, true),
					refineAndSend,
					...shortcuts
				};
			});
			let cachedForm;
			let cachedOut;
			const stable = {
				getSnapshot: () => {
					const current = formStore.getSnapshot();
					if (cachedOut === void 0 || cachedForm !== current || cachedOut.catalog !== catalog) {
						cachedForm = current;
						cachedOut = {
							...current,
							catalog
						};
					}
					return cachedOut;
				},
				subscribe: (listener) => {
					catalogListeners.add(listener);
					const off = formStore.subscribe(listener);
					return () => {
						catalogListeners.delete(listener);
						off();
					};
				}
			};
			const setCatalog = (next) => {
				catalog = next;
				for (const listener of catalogListeners) listener();
			};
			let disposed = false;
			const refreshCatalog = () => {
				if (disposed || catalog.status === "loading") return;
				setCatalog({
					status: "loading",
					groups: catalog.groups
				});
				loadCatalog().then((groups) => {
					if (!disposed) setCatalog(groups === void 0 ? {
						status: "error",
						groups: []
					} : {
						status: "ready",
						groups
					});
				}, () => {
					if (!disposed) setCatalog({
						status: "error",
						groups: []
					});
				});
			};
			const base = form.actions();
			const actions = {
				save: () => {
					const snapshot = stable.getSnapshot();
					if (!shortcutConflict(snapshot, snapshot.refineAndSend)) base.save();
				},
				discard: base.discard,
				setMode: (mode) => {
					base.edit(FIELD.mode, mode);
				},
				setSource: (source) => {
					base.edit(FIELD.source, source);
					if (source === "dedicated") refreshCatalog();
				},
				setRoute: (provider, model, effort) => {
					base.edit(FIELD.provider, provider);
					base.edit(FIELD.model, model);
					base.edit(FIELD.effort, effort);
				},
				setEffort: (effort) => {
					base.edit(FIELD.effort, effort);
				},
				setConversationEffort: (effort) => {
					if (isOneOf(effort, CONVERSATION_EFFORT_VALUES)) base.edit(FIELD.conversationEffort, effort);
				},
				setMaxQuestions: (text) => {
					base.edit(FIELD.maxQuestions, text);
				},
				setLookupRounds: (text) => {
					base.edit(FIELD.lookupRounds, text);
				},
				setCompletionCandidateAnswers: (text) => {
					base.edit(FIELD.completionAnswers, text);
				},
				setCompletionRounds: (text) => {
					base.edit(FIELD.completionRounds, text);
				},
				setCompletionWebSearch: (on) => {
					base.edit(FIELD.completionWeb, on ? FLAG_TEXT.on : FLAG_TEXT.off);
				},
				setAutoInspiration: (on) => {
					base.edit(FIELD.autoInspiration, on ? FLAG_TEXT.on : FLAG_TEXT.off);
				},
				setMultiDraftsEnabled: (on) => {
					base.edit(FIELD.multiDraftsEnabled, on ? FLAG_TEXT.on : FLAG_TEXT.off);
				},
				setShowSidebarRefineStatus: (on) => {
					base.edit(SHOW_SIDEBAR_REFINE_STATUS_FIELD, on ? FLAG_TEXT.on : FLAG_TEXT.off);
				},
				setRefineAndSend: (on) => {
					base.edit(FIELD.refineAndSend, on ? FLAG_TEXT.on : FLAG_TEXT.off);
				},
				setShortcut: (field, shortcut) => {
					base.edit(field, shortcutOf(field, shortcut));
				},
				refreshCatalog
			};
			if (stable.getSnapshot().source === "dedicated") refreshCatalog();
			return {
				store: stable,
				actions,
				dispose: () => {
					disposed = true;
					form.dispose();
				}
			};
		}
		/** Empty (the default) or a whole number within the field's bounds. */
		function validNumber(text, spec) {
			if (text === "") return true;
			const value = Number(text);
			return Number.isInteger(value) && value >= spec.min && value <= spec.max;
		}
		/** One shortcut: bind on the Record button, keep the value staged for the form's Save. */
		function ShortcutRecorder({ label, value, fallback, edit, disabled, disabledHint, t }) {
			const [status, setStatus] = react.default.useState("idle");
			const recordButton = react.default.useRef(null);
			const actionsMenu = react.default.useRef(null);
			const labelId = react.default.useId();
			const disabledHintId = react.default.useId();
			react.default.useEffect(() => {
				if (disabled) setStatus("idle");
			}, [disabled]);
			const recording = status !== "idle" && !disabled;
			const canRestore = fallback !== "" && value !== fallback;
			const canClear = value !== "";
			const canOpenActions = canRestore || canClear;
			const recordLabel = t(recording ? "settingsShortcutCancel" : value === "" ? "settingsShortcutRecord" : "settingsShortcutChange");
			const stop = () => setStatus("idle");
			const changeAndFocus = (next) => {
				edit(next);
				stop();
				if (actionsMenu.current !== null) actionsMenu.current.open = false;
				recordButton.current?.focus();
			};
			const onKeyDown = (event) => {
				if (!recording || isShortcutComposition(event.nativeEvent) || event.key === "Tab") return;
				event.preventDefault();
				event.stopPropagation();
				if (event.repeat) return;
				if (event.key === "Escape") {
					stop();
					return;
				}
				if ([
					"Control",
					"Alt",
					"Meta",
					"Shift"
				].includes(event.key)) return;
				const next = refineShortcutFromKey(event.nativeEvent);
				if (next === void 0) {
					setStatus("invalid");
					return;
				}
				edit(next);
				stop();
			};
			const keyNames = value === "" || value === "ShiftLeft+ShiftRight" ? [] : value.split("+");
			return react.default.createElement("div", {
				className: "dsep-set-shortcut",
				role: "group",
				"aria-labelledby": labelId,
				"aria-describedby": disabledHint !== void 0 ? disabledHintId : void 0,
				"aria-disabled": disabled,
				"data-disabled": disabled ? "true" : "false",
				"data-recording": recording ? "true" : "false",
				"data-invalid": status === "invalid" ? "true" : "false"
			}, react.default.createElement("span", {
				id: labelId,
				className: "dsep-set-shortcut-label"
			}, label), react.default.createElement("span", { className: "dsep-set-sr-only" }, value === "ShiftLeft+ShiftRight" ? t("settingsShortcutBothShift") : value || t("settingsShortcutUnset")), value !== "" ? react.default.createElement("span", {
				className: "dsep-set-shortcut-keycaps",
				"aria-hidden": true
			}, value === "ShiftLeft+ShiftRight" ? [react.default.createElement("kbd", { key: "left" }, "⇧ L"), react.default.createElement("span", {
				key: "right-group",
				className: "dsep-set-key-group"
			}, react.default.createElement("span", { className: "dsep-set-key-plus" }, "+"), react.default.createElement("kbd", null, "⇧ R"))] : keyNames.map((key, index) => react.default.createElement("span", {
				key: "key-group-" + String(index),
				className: "dsep-set-key-group"
			}, ...index === 0 ? [] : [react.default.createElement("span", {
				key: "plus",
				className: "dsep-set-key-plus"
			}, "+")], react.default.createElement("kbd", { key: "key" }, key)))) : react.default.createElement("span", {
				className: "dsep-set-shortcut-unset",
				"aria-hidden": true
			}, t("settingsShortcutUnset")), react.default.createElement("div", { className: "dsep-set-shortcut-actions" }, recording ? react.default.createElement("span", {
				className: "dsep-set-shortcut-capture",
				"aria-hidden": true
			}, "…") : null, react.default.createElement("button", {
				ref: recordButton,
				type: "button",
				className: "dsep-set-shortcut-button dsep-set-shortcut-record",
				disabled,
				"aria-label": label + " · " + recordLabel,
				"aria-pressed": recording,
				onClick: () => setStatus(recording ? "idle" : "recording"),
				onKeyDown,
				onBlur: stop
			}, recordLabel), canOpenActions ? react.default.createElement("details", {
				ref: actionsMenu,
				className: "dsep-set-shortcut-menu",
				onBlur: (event) => {
					if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
				},
				onKeyDown: (event) => {
					if (event.key !== "Escape") return;
					event.preventDefault();
					event.stopPropagation();
					if (actionsMenu.current !== null) {
						actionsMenu.current.open = false;
						actionsMenu.current.querySelector("summary")?.focus();
					}
				}
			}, react.default.createElement("summary", {
				className: "dsep-set-shortcut-more",
				"aria-label": label + " · " + t("settingsShortcutMore"),
				"aria-disabled": disabled,
				onClick: (event) => {
					if (disabled) event.preventDefault();
				}
			}, "⋯"), react.default.createElement("div", { className: "dsep-set-shortcut-menu-items" }, canClear ? react.default.createElement("button", {
				type: "button",
				className: "dsep-set-shortcut-menu-item",
				disabled,
				onClick: () => changeAndFocus("")
			}, t("settingsShortcutClear")) : null, canRestore ? react.default.createElement("button", {
				type: "button",
				className: "dsep-set-shortcut-menu-item",
				disabled,
				onClick: () => changeAndFocus(fallback)
			}, t("settingsShortcutRestore")) : null)) : null), disabled && disabledHint !== void 0 ? react.default.createElement("span", {
				id: disabledHintId,
				className: "dsep-set-shortcut-disabled"
			}, disabledHint) : null, react.default.createElement("span", {
				className: "dsep-set-shortcut-status",
				role: "status",
				"aria-live": "polite"
			}, recording ? t(status === "invalid" ? "settingsShortcutInvalid" : "settingsShortcutWaiting") : null));
		}
		/**
		* Render the settings section.
		*
		* @param primitives - host settings primitives.
		* @returns the slot component.
		*/
		function SettingsSection(primitives) {
			const { SettingsForm, SegmentedControl, Switch } = primitives;
			return function PromptSettings(props) {
				const { t } = props;
				const state = props[SETTINGS_STATE_HOOK]((s) => s);
				const baseId = react.default.useId();
				if (props.view === "summary") return null;
				const disabled = !state.writable || state.saving;
				const models = state.catalog.groups.flatMap((group) => group.models.map((model) => ({
					group,
					model
				})));
				const current = models.find((m) => m.group.id === state.provider && m.model.id === state.model);
				const efforts = current?.model.reasoning?.efforts ?? [];
				const routeValue = state.provider !== "" && state.model !== "" ? state.provider + ROUTE_SEP + state.model : "";
				const row = (label, hint, control, tip) => react.default.createElement("div", { className: "dsep-set-row" }, react.default.createElement("div", { className: "dsep-set-text" }, react.default.createElement("div", { className: "dsep-set-label" }, label), hint !== void 0 ? react.default.createElement("div", { className: "dsep-set-hint" }, hint) : null, tip !== void 0 ? react.default.createElement("div", { className: "dsep-set-hint dsep-set-tip" }, tip) : null), react.default.createElement("div", { className: "dsep-set-control" }, control));
				const section = (key, titleKey, hintKey, ...children) => {
					const titleId = baseId + "-" + key + "-title";
					return react.default.createElement("section", {
						className: "dsep-set-section",
						"aria-labelledby": titleId
					}, react.default.createElement("header", { className: "dsep-set-section-head" }, react.default.createElement("h3", {
						id: titleId,
						className: "dsep-set-section-title"
					}, t(titleKey)), hintKey !== void 0 ? react.default.createElement("p", { className: "dsep-set-section-hint" }, t(hintKey)) : null), react.default.createElement("div", { className: "dsep-set-section-body" }, ...children));
				};
				const subgroup = (key, titleKey, hintKey, ...children) => {
					const titleId = baseId + "-" + key + "-title";
					return react.default.createElement("div", {
						className: "dsep-set-subgroup",
						"aria-labelledby": titleId
					}, react.default.createElement("header", { className: "dsep-set-subgroup-head" }, react.default.createElement("h4", {
						id: titleId,
						className: "dsep-set-subgroup-title"
					}, t(titleKey)), hintKey !== void 0 ? react.default.createElement("p", { className: "dsep-set-hint" }, t(hintKey)) : null), react.default.createElement("div", { className: "dsep-set-subgroup-body" }, ...children));
				};
				const numberRow = (key, onEdit) => {
					const spec = NUMBER_FIELDS[key];
					const value = state[key];
					return row(t(spec.label), t(spec.hint), react.default.createElement("input", {
						className: "dsep-set-number",
						type: "number",
						min: spec.min,
						max: Number.isFinite(spec.max) ? spec.max : void 0,
						step: 1,
						inputMode: "numeric",
						"aria-label": t(spec.label),
						placeholder: String(spec.fallback),
						value,
						disabled,
						"aria-invalid": !validNumber(value, spec),
						onChange: (event) => {
							onEdit(event.target.value);
						}
					}));
				};
				const modeRow = row(t("settingsMode"), t(MODE_COPY[state.mode].hint), react.default.createElement(SegmentedControl, {
					id: baseId + "-mode",
					value: state.mode,
					label: t("settingsMode"),
					disabled,
					options: MODE_VALUES.map((value) => ({
						value,
						label: t(MODE_COPY[value].label)
					})),
					onChange: (next) => {
						props.setMode(next);
					}
				}), t("settingsModeDragHint"));
				const sourceRow = row(t("settingsModel"), state.source === "dedicated" ? t("settingsModelDedicatedHint") : t("settingsModelConversationHint"), react.default.createElement(SegmentedControl, {
					id: baseId + "-source",
					value: state.source,
					label: t("settingsModel"),
					disabled,
					options: [{
						value: "conversation",
						label: t("settingsModelConversation")
					}, {
						value: "dedicated",
						label: t("settingsModelDedicated")
					}],
					onChange: (next) => {
						props.setSource(next);
					}
				}));
				const modelControls = state.source === "dedicated" ? react.default.createElement("div", { className: "dsep-set-dedicated" }, state.catalog.status === "error" ? react.default.createElement("p", {
					className: "dsep-set-error",
					role: "alert"
				}, t("settingsCatalogError"), " ", react.default.createElement("button", {
					type: "button",
					className: "dsep-set-link",
					onClick: props.refreshCatalog
				}, t("settingsRetry"))) : null, react.default.createElement("label", { className: "dsep-set-field" }, react.default.createElement("span", { className: "dsep-set-label" }, t("settingsPickModel")), react.default.createElement("select", {
					className: "dsep-set-select",
					value: routeValue,
					disabled: disabled || state.catalog.status === "loading",
					onChange: (event) => {
						const [provider = "", model = ""] = event.target.value.split(ROUTE_SEP);
						const picked = models.find((m) => m.group.id === provider && m.model.id === model);
						props.setRoute(provider, model, picked?.model.reasoning?.defaultEffort ?? "");
					}
				}, react.default.createElement("option", {
					value: "",
					disabled: true
				}, state.catalog.status === "loading" ? t("settingsLoadingModels") : t("settingsChooseModel")), routeValue !== "" && current === void 0 ? react.default.createElement("option", { value: routeValue }, state.provider + "/" + state.model + " · " + t("settingsUnavailableModel")) : null, ...state.catalog.groups.map((group) => react.default.createElement("optgroup", {
					key: group.id,
					label: group.name
				}, ...group.models.map((model) => react.default.createElement("option", {
					key: model.id,
					value: group.id + ROUTE_SEP + model.id
				}, model.name)))))), efforts.length > 0 ? react.default.createElement("label", { className: "dsep-set-field" }, react.default.createElement("span", { className: "dsep-set-label" }, t("settingsEffort")), react.default.createElement("select", {
					className: "dsep-set-select",
					value: state.effort,
					disabled,
					onChange: (event) => {
						props.setEffort(event.target.value);
					}
				}, react.default.createElement("option", { value: "" }, t("settingsEffortDefault")), ...efforts.map((effort) => react.default.createElement("option", {
					key: effort.id,
					value: effort.id
				}, effort.name)))) : null, state.provider === "" || state.model === "" ? react.default.createElement("p", { className: "dsep-set-error" }, t("settingsPickModelRequired")) : null) : row(t("settingsConversationEffort"), t("settingsConversationEffortHint"), react.default.createElement("select", {
					className: "dsep-set-select",
					"aria-label": t("settingsConversationEffort"),
					value: state.conversationEffort,
					disabled,
					onChange: (event) => {
						props.setConversationEffort(event.target.value);
					}
				}, CONVERSATION_EFFORT_VALUES.map((value) => react.default.createElement("option", {
					key: value,
					value
				}, effortLabel(value, t)))));
				const refineAndSendRow = row(t("settingsRefineAndSend"), t("settingsRefineAndSendHint"), react.default.createElement(Switch, {
					checked: state.refineAndSend,
					label: t("settingsRefineAndSend"),
					disabled,
					onChange: props.setRefineAndSend
				}));
				const shortcutRow = (spec) => react.default.createElement(ShortcutRecorder, {
					key: spec.field,
					label: t(spec.label),
					value: state[spec.field],
					fallback: SHORTCUT_DEFAULTS[spec.field],
					edit: (shortcut) => {
						props.setShortcut(spec.field, shortcut);
					},
					disabled: disabled || "requiresSend" in spec && spec.requiresSend && !state.refineAndSend,
					disabledHint: "requiresSend" in spec && spec.requiresSend && !state.refineAndSend ? t("settingsShortcutDisabled") : void 0,
					t
				});
				const shortcuts = section("shortcuts", "settingsShortcut", "settingsShortcutHint", subgroup("input-shortcuts", "settingsShortcutInputGroup", void 0, shortcutRow(SHORTCUT_ROWS[0]), shortcutRow(SHORTCUT_ROWS[1])), subgroup("result-shortcuts", "settingsShortcutResultGroup", "settingsShortcutResultHint", shortcutRow(SHORTCUT_ROWS[2]), shortcutRow(SHORTCUT_ROWS[3]), shortcutRow(SHORTCUT_ROWS[4])), shortcutConflict(state, state.refineAndSend) ? react.default.createElement("p", {
					className: "dsep-set-error",
					role: "alert"
				}, t("settingsShortcutConflict")) : null);
				const multiDraftsRow = row(t("settingsMultiDrafts"), t("settingsMultiDraftsHint"), react.default.createElement(Switch, {
					checked: state.multiDraftsEnabled,
					label: t("settingsMultiDrafts"),
					disabled,
					onChange: props.setMultiDraftsEnabled
				}));
				return react.default.createElement(SettingsForm, {
					labels: {
						unavailable: t("settingsUnavailable"),
						readOnly: t("settingsReadOnly"),
						saveFailed: t("settingsSaveFailed"),
						save: t("settingsSave"),
						saving: t("settingsSaving")
					},
					state,
					onSave: props.save,
					onDiscard: props.discard
				}, react.default.createElement("div", { className: "dsep-settings" }, section("completion", "settingsGroupImprove", "settingsGroupImproveHint", modeRow, sourceRow, modelControls, refineAndSendRow), shortcuts, section("follow-up", "settingsGroupFollowup", "settingsGroupFollowupHint", subgroup("questions", "settingsGroupQuestions", void 0, numberRow("maxQuestions", props.setMaxQuestions), numberRow("lookupRounds", props.setLookupRounds)), subgroup("completion", "settingsGroupCandidateAnswers", "settingsGroupCandidateAnswersHint", numberRow("completionAnswers", props.setCompletionCandidateAnswers), numberRow("completionRounds", props.setCompletionRounds), row(t("settingsCompletionWeb"), t("settingsCompletionWebHint"), react.default.createElement(Switch, {
					checked: state.completionWebSearch,
					label: t("settingsCompletionWeb"),
					disabled,
					onChange: (next) => {
						props.setCompletionWebSearch(next);
					}
				})))), section("display", "settingsGroupDisplay", "settingsGroupDisplayHint", row(t("settingsAutoInspiration"), t("settingsAutoInspirationHint"), react.default.createElement(Switch, {
					checked: state.autoInspiration,
					label: t("settingsAutoInspiration"),
					disabled,
					onChange: (next) => {
						props.setAutoInspiration(next);
					}
				})), multiDraftsRow, row(t("settingsSidebarRefineStatus"), void 0, react.default.createElement(Switch, {
					checked: state.showSidebarRefineStatus,
					label: t("settingsSidebarRefineStatus"),
					disabled,
					onChange: (next) => {
						props.setShowSidebarRefineStatus(next);
					}
				})))));
			};
		}
		//#endregion
		//#region src/client/store.ts
		const states$1 = /* @__PURE__ */ new Map();
		const listeners$3 = /* @__PURE__ */ new Map();
		let visibleRefineSession;
		let navigationRevision = 0;
		/** Revoke outstanding one-shot sends when the saved feature setting is turned off. */
		function revokeAllSendIntents() {
			for (const state of states$1.values()) if (state.sendIntent !== null) state.sendIntent.eligible = false;
		}
		/** Preserve a send on A→B navigation; revoke it on same-session remount or leaving the session surface. */
		function shouldRevokeSendIntentOnUnmount(sessionId) {
			return sessionId === void 0 || typeof visibleRefineSession !== "string" || visibleRefineSession === sessionId;
		}
		/** Changes even when the user leaves and returns before a rewrite settles. */
		function refineNavigationRevision(sessionId) {
			return visibleRefineSession === void 0 || visibleRefineSession === sessionId ? navigationRevision : void 0;
		}
		let sidebarRefineStatusEnabled = true;
		function fresh() {
			return {
				phase: "idle",
				unreadRefine: false,
				baseline: null,
				sendIntent: null,
				backup: "",
				mode: null,
				trail: [],
				enhanced: "",
				meta: null,
				error: null,
				controller: null,
				actions: null,
				attachmentIds: [],
				serialize: null,
				doneBubbleOwner: null,
				ask: null,
				inspiration: {
					prompts: [],
					key: "",
					current: false,
					open: false,
					waitingForReply: false,
					dismissedKey: "",
					controller: null,
					generating: false,
					error: null
				}
			};
		}
		/** State for one session, created on first use. */
		function storeFor(sessionId) {
			let state = states$1.get(sessionId);
			if (state === void 0) {
				state = fresh();
				states$1.set(sessionId, state);
			}
			return state;
		}
		/** Mark an accepted reply before publishing its pending phase. */
		function recordRefineSuccess(sessionId) {
			if (sidebarRefineStatusEnabled && visibleRefineSession !== void 0) storeFor(sessionId).unreadRefine = visibleRefineSession !== sessionId;
		}
		/** Change only sidebar presentation; completed marks must not return on re-enable. */
		function setSidebarRefineStatusEnabled(enabled) {
			if (enabled === sidebarRefineStatusEnabled) return;
			sidebarRefineStatusEnabled = enabled;
			if (!enabled) for (const state of states$1.values()) state.unreadRefine = false;
			for (const sessionId of listeners$3.keys()) notify(sessionId);
		}
		/** A visible session has been visited, regardless of how the host navigated to it. */
		function setVisibleRefineSession(sessionId) {
			if (visibleRefineSession !== sessionId) navigationRevision += 1;
			const previous = visibleRefineSession;
			if (typeof previous === "string" && sessionId === null) {
				const state = states$1.get(previous);
				if (state !== void 0 && state.sendIntent !== null) state.sendIntent.eligible = false;
			}
			visibleRefineSession = sessionId;
			if (typeof sessionId !== "string") return;
			const state = states$1.get(sessionId);
			if (state?.unreadRefine !== true) return;
			state.unreadRefine = false;
			notify(sessionId);
		}
		/** Sidebar snapshot, without allocating state for rows that have never run a refine. */
		function refineActivity(sessionId) {
			if (!sidebarRefineStatusEnabled) return null;
			const state = states$1.get(sessionId);
			if (state?.phase === "busy") return state.ask === null ? "running" : "waiting";
			return state?.unreadRefine === true ? "unread" : null;
		}
		/** Subscribe to changes for one session. */
		function subscribe$2(sessionId, listener) {
			let set = listeners$3.get(sessionId);
			if (set === void 0) {
				set = /* @__PURE__ */ new Set();
				listeners$3.set(sessionId, set);
			}
			set.add(listener);
			return () => {
				if (set.delete(listener) && set.size === 0) listeners$3.delete(sessionId);
			};
		}
		/** Publish a change for one session. */
		function notify(sessionId) {
			const set = listeners$3.get(sessionId);
			if (set === void 0) return;
			for (const listener of set) try {
				listener();
			} catch {}
		}
		/**
		* Withdraw one session's follow-up panel, if open. Does not notify: every caller settles the
		* phase right after and notifies once for both changes.
		*
		* @param sessionId - the session whose panel goes.
		*/
		function closeAsk(sessionId) {
			const state = storeFor(sessionId);
			if (state.ask === null) return;
			state.ask.unpublish();
			state.ask.completion.abort();
			state.ask = null;
		}
		/**
		* Reset one session to idle, dropping any stale Revert/Retry information.
		*
		* @param sessionId - the session to reset.
		* @param phase - the phase to land on.
		* @param error - message for the error phase.
		*/
		function clear(sessionId, phase = "idle", error = null) {
			const state = storeFor(sessionId);
			state.phase = phase;
			state.error = error;
			state.backup = "";
			state.baseline = null;
			state.sendIntent = null;
			state.mode = null;
			state.trail = [];
			state.enhanced = "";
			state.meta = null;
			state.controller = null;
			state.doneBubbleOwner = null;
			notify(sessionId);
		}
		//#endregion
		//#region src/client/mode.ts
		/**
		* The composer star's mode switch: the active improvement mode, and the press-and-slide on the
		* star that picks it.
		*
		* The mode has one store: the host Config field `defaultMode` of this plugin's entry, the field
		* the settings page edits. The star reads and writes it through the shared `configForms` entry
		* form the settings section is built over, so a slide and a settings-page Save change the same
		* document, and each side sees the other's change through that form's snapshot. The one extra
		* value kept here is the mode a slide has just written and the host has not confirmed yet: the
		* star shows it at once, and the next slide starts from it. It goes when that write settles.
		*
		* @module dsh-easy-prompt/client/mode
		*/
		/**
		* The modes as the star lays them out, left to right (user decision). Not MODE_VALUES, which is
		* the settings page's display order with the default first.
		*/
		const MODE_ORDER = Object.freeze([
			"detailed",
			"standard",
			"light"
		]);
		/**
		* The press-and-slide on the star, and the mode bar it opens. The bar's geometry is shared with
		* styles.ts, so where the bar is placed and how far a slide moves the selection match what is drawn.
		*/
		const SLIDE = Object.freeze({
			/** How long a still press on the star takes to open the mode bar, in ms (user decision). */
			holdMs: 300,
			/**
			* Sideways travel, in CSS pixels, that opens the bar without waiting for the hold: well above
			* the jitter of an ordinary click, so a click never opens it.
			*/
			startPx: 16,
			/**
			* Width of one mode's segment on the bar, in CSS pixels, and so the slide that moves the
			* selection by one mode: room for the longest mode name, and a comfortable slide per mode.
			*/
			segmentPx: 88,
			/** Height of the bar, in CSS pixels. */
			heightPx: 40,
			/** The bar's frame around its segments (its border included), in CSS pixels. */
			insetPx: 4,
			/** The bar's border width, in CSS pixels; part of {@link SLIDE}.insetPx. */
			borderPx: 1,
			/** Least gap between the bar and the left or right edge of the window, in CSS pixels. */
			edgePx: 8,
			/** Gap between the bar's bottom edge and the star's top edge, in CSS pixels. */
			gapPx: 8
		});
		/** The bar's full width, in CSS pixels: the segments and the padding on both sides. */
		const SLIDE_BAR_WIDTH_PX = MODE_ORDER.length * SLIDE.segmentPx + 2 * SLIDE.insetPx;
		/** `PointerEvent.button` of the main button (left mouse button, touch or pen contact). */
		const MAIN_BUTTON = 0;
		/** `KeyboardEvent.key` that closes the open bar without changing the mode. */
		const CANCEL_KEY = "Escape";
		/**
		* Window events that end an open slide wherever the pointer is. The capsule's own handlers miss a
		* release outside it once its pointer capture is gone (a release outside the window, focus moving
		* to the composer when the user types), and the bar then stayed open with nothing to close it.
		*/
		const WINDOW_EVENT = Object.freeze({
			up: "pointerup",
			cancel: "pointercancel",
			blur: "blur"
		});
		/** `ConfigFormSnapshot.status` of an entry form that holds an accepted value. */
		const FORM_READY = "ready";
		/**
		* Whether a press has travelled far enough sideways to be a slide rather than a click.
		*
		* @param dx - horizontal travel since the press, in CSS pixels (negative = left).
		* @param dy - vertical travel since the press, in CSS pixels.
		* @returns true from {@link SLIDE}.startPx across, when that is more than the travel up or down.
		*/
		function isSlide(dx, dy) {
			const across = Math.abs(dx);
			return across >= SLIDE.startPx && across > Math.abs(dy);
		}
		/**
		* The mode a slide selects. The bar opens with the starting mode's segment under the press, so
		* the selection moves one mode for each segment of travel, from half a segment on, the same
		* distance either way (`Math.round` would round -0.5 and 0.5 differently).
		*
		* @param start - the mode the star showed when the press began.
		* @param dx - horizontal travel since the press, in CSS pixels (negative = left).
		* @returns the selected mode; travel past either end selects that end (no wrap-around).
		*/
		function slideMode(start, dx) {
			const steps = Math.sign(dx) * Math.floor(Math.abs(dx) / SLIDE.segmentPx + .5);
			const index = Math.min(Math.max(MODE_ORDER.indexOf(start) + steps, 0), MODE_ORDER.length - 1);
			return MODE_ORDER[index] ?? start;
		}
		function isModeForm(value) {
			const form = value;
			return typeof form?.getSnapshot === "function" && typeof form.subscribe === "function" && typeof form.set === "function";
		}
		/** Without the host form the star shows the default mode and cannot switch. */
		const NO_FORM = Object.freeze({
			mode: DEFAULT_MODE,
			switchable: false,
			autoInspiration: false,
			multiDraftsEnabled: false,
			...SHORTCUT_DEFAULTS,
			refineAndSend: true,
			onboardingSeen: false
		});
		let form = null;
		/** The mode the latest slide wrote, until that write settles; `token` tells that write apart. */
		let pending = null;
		let state = NO_FORM;
		const listeners$2 = /* @__PURE__ */ new Set();
		/** Recompute {@link state} from the form and the pending write; notify only when it changed. */
		function refresh() {
			let next = NO_FORM;
			let sidebarEnabled = true;
			if (form !== null) {
				const snapshot = form.getSnapshot();
				const value = asRecord(snapshot.value);
				const showSidebarStatus = value[SHOW_SIDEBAR_REFINE_STATUS_FIELD];
				if (typeof showSidebarStatus === "boolean") sidebarEnabled = showSidebarStatus;
				const saved = value[FIELD.mode];
				const auto = value[FIELD.autoInspiration];
				const multiDraftsEnabled = value[FIELD.multiDraftsEnabled];
				const refineAndSend = value[FIELD.refineAndSend];
				next = {
					mode: pending !== null ? pending.mode : isOneOf(saved, MODE_VALUES) ? saved : DEFAULT_MODE,
					switchable: snapshot.status === FORM_READY && snapshot.writable === true,
					autoInspiration: typeof auto === "boolean" ? auto : false,
					multiDraftsEnabled: typeof multiDraftsEnabled === "boolean" ? multiDraftsEnabled : false,
					refineShortcut: shortcutOf("refineShortcut", value.refineShortcut),
					refineAndSend: typeof refineAndSend === "boolean" ? refineAndSend : true,
					refineAndSendShortcut: shortcutOf("refineAndSendShortcut", value.refineAndSendShortcut),
					revertShortcut: shortcutOf("revertShortcut", value.revertShortcut),
					retryShortcut: shortcutOf("retryShortcut", value.retryShortcut),
					iterateShortcut: shortcutOf("iterateShortcut", value.iterateShortcut),
					onboardingSeen: value[FIELD.onboardingSeen] === true
				};
			}
			setSidebarRefineStatusEnabled(sidebarEnabled);
			if (next.mode === state.mode && next.switchable === state.switchable && next.autoInspiration === state.autoInspiration && next.multiDraftsEnabled === state.multiDraftsEnabled && next.refineShortcut === state.refineShortcut && next.refineAndSend === state.refineAndSend && next.refineAndSendShortcut === state.refineAndSendShortcut && next.revertShortcut === state.revertShortcut && next.retryShortcut === state.retryShortcut && next.iterateShortcut === state.iterateShortcut && next.onboardingSeen === state.onboardingSeen) return;
			if (next.refineAndSend === false && state.refineAndSend) revokeAllSendIntents();
			state = next;
			for (const listener of listeners$2) try {
				listener();
			} catch {}
		}
		/** Current saved preference, also used by session-owned completions after their UI unmounts. */
		function refineAndSendEnabled() {
			return state.refineAndSend;
		}
		/**
		* Hand the switch this plugin's host entry form.
		*
		* @param candidate - `configForms.get(ENTRY_ID)`; anything without the form's methods is ignored.
		* @returns undoes it: the star falls back to the default mode and stops switching.
		*/
		function provideModeForm(candidate) {
			if (!isModeForm(candidate)) return () => {};
			const own = candidate;
			form = own;
			pending = null;
			const off = own.subscribe(refresh);
			refresh();
			return () => {
				off();
				if (form !== own) return;
				form = null;
				pending = null;
				refresh();
			};
		}
		/**
		* Save a mode the slide selected; the star shows it at once. Nothing happens while switching is
		* unavailable or when it is the mode shown already.
		*
		* @param next - the mode to save.
		*/
		function selectMode(next) {
			const target = form;
			if (target === null || !state.switchable || next === state.mode) return;
			const token = {};
			pending = {
				mode: next,
				token
			};
			refresh();
			const settle = () => {
				if (pending?.token !== token) return;
				pending = null;
				refresh();
			};
			try {
				target.set(FIELD.mode, next).then(settle, settle);
			} catch {
				settle();
			}
		}
		/**
		* Record in the profile that the first-use window was shown or dismissed, through the same entry
		* form as the mode, so it survives restarts (see onboarding.ts). Nothing is written when the profile
		* already says so or cannot be written.
		*
		* @returns whether the profile now records it or a write that should record it was sent.
		*/
		function recordOnboardingSeen() {
			const target = form;
			if (state.onboardingSeen) return true;
			if (target === null || !state.switchable) return false;
			try {
				target.set(FIELD.onboardingSeen, true).catch(() => {});
				return true;
			} catch {
				return false;
			}
		}
		/** Whether the profile records that the first-use window was shown or dismissed. */
		function onboardingSeenInProfile() {
			return state.onboardingSeen;
		}
		function subscribe$1(listener) {
			listeners$2.add(listener);
			return () => {
				listeners$2.delete(listener);
			};
		}
		function currentState() {
			return state;
		}
		/** The active mode and saved preferences. Re-renders when a state field changes. */
		function useModeState() {
			return react.default.useSyncExternalStore(subscribe$1, currentState, currentState);
		}
		/**
		* Where the bar floats: just above the star, with the starting mode's segment centred under the
		* press, and kept inside the window. It is positioned in the window rather than in the composer,
		* so it covers the page without moving anything.
		*
		* @param start - the mode the star showed when the press began.
		* @param pressX - the press point's distance from the window's left edge, in CSS pixels.
		* @param starTop - the star's top edge, from the window's top edge, in CSS pixels.
		*/
		function placeBar(start, pressX, starTop) {
			const width = typeof window !== "undefined" && typeof window.innerWidth === "number" ? window.innerWidth : 0;
			const height = typeof window !== "undefined" && typeof window.innerHeight === "number" ? window.innerHeight : 0;
			const centred = pressX - SLIDE.insetPx - (MODE_ORDER.indexOf(start) + .5) * SLIDE.segmentPx;
			const left = Math.max(SLIDE.edgePx, Math.min(centred, width - SLIDE_BAR_WIDTH_PX - SLIDE.edgePx));
			return {
				left,
				bottom: height - starTop + SLIDE.gapPx,
				originX: pressX - left
			};
		}
		/**
		* The star's press-and-slide. A press with the main button opens the mode bar once it is held for
		* {@link SLIDE}.holdMs or slides {@link SLIDE}.startPx sideways; sliding then moves the selection
		* one mode per segment, and letting go saves the selected mode. Escape or a cancelled pointer
		* closes the bar and keeps the mode. A short press without a slide stays an ordinary click.
		*
		* While switching is unavailable nothing opens, so the star behaves exactly as it did before it
		* could switch: nothing on screen mentions the slide then, and a slide on it must not silently
		* swallow the click.
		*/
		function useModeSlide() {
			const press = react.default.useRef(null);
			/** Horizontal travel of the press at its latest move: where a hold opens the selection. */
			const travel = react.default.useRef(0);
			const holdTimer = react.default.useRef(null);
			/** Mirrors `bar !== null` for the handlers, which are made once and must not read stale state. */
			const opened = react.default.useRef(false);
			const swallow = react.default.useRef(false);
			const [bar, setBar] = react.default.useState(null);
			const fixed = react.default.useMemo(() => {
				const stopHold = () => {
					if (holdTimer.current === null) return;
					clearTimeout(holdTimer.current);
					holdTimer.current = null;
				};
				const close = () => {
					stopHold();
					opened.current = false;
					setBar(null);
				};
				const capture = (element, pointerId) => {
					try {
						element.setPointerCapture(pointerId);
					} catch {}
				};
				const open = () => {
					stopHold();
					const current = press.current;
					if (current === null || opened.current || !state.switchable) return;
					opened.current = true;
					capture(current.element, current.pointerId);
					setBar({
						start: current.start,
						selected: slideMode(current.start, travel.current),
						...placeBar(current.start, current.x, current.starTop)
					});
				};
				const ownPointer = (event) => {
					const current = press.current;
					return current !== null && event.pointerId === current.pointerId ? current : null;
				};
				/** End the press: the bar closes and the mode stays (Esc, a cancelled or lost pointer). */
				const abandon = () => {
					press.current = null;
					close();
				};
				/**
				* Letting go of the press: on the capsule, or anywhere in the window while the bar is open
				* (see {@link WINDOW_EVENT}). Selects the mode under the release point. Runs once per press:
				* the first of the two deliveries clears it.
				*/
				const release = (event) => {
					const current = ownPointer(event);
					if (current === null) return;
					press.current = null;
					const wasOpen = opened.current;
					close();
					const dx = event.clientX - current.x;
					if (!wasOpen && !(state.switchable && isSlide(dx, event.clientY - current.y))) return;
					swallow.current = true;
					const selected = slideMode(current.start, dx);
					if (selected !== current.start) selectMode(selected);
				};
				return {
					handlers: {
						onPointerDown: (event) => {
							swallow.current = false;
							close();
							if (!event.isPrimary || event.button !== MAIN_BUTTON) {
								press.current = null;
								return;
							}
							const element = event.currentTarget;
							const top = typeof element.getBoundingClientRect === "function" ? element.getBoundingClientRect().top : event.clientY;
							press.current = {
								pointerId: event.pointerId,
								x: event.clientX,
								y: event.clientY,
								start: state.mode,
								starTop: top,
								element
							};
							travel.current = 0;
							if (state.switchable) holdTimer.current = setTimeout(open, SLIDE.holdMs);
						},
						onPointerMove: (event) => {
							const current = ownPointer(event);
							if (current === null) return;
							const dx = event.clientX - current.x;
							travel.current = dx;
							if (!opened.current) {
								if (isSlide(dx, event.clientY - current.y)) open();
								return;
							}
							const selected = slideMode(current.start, dx);
							setBar((view) => view === null || view.selected === selected ? view : {
								...view,
								selected
							});
						},
						onPointerLeave: (event) => {
							const current = ownPointer(event);
							if (current !== null && state.switchable) capture(current.element, current.pointerId);
						},
						onPointerUp: (event) => {
							release(event);
						},
						onPointerCancel: (event) => {
							if (ownPointer(event) === null) return;
							abandon();
						},
						onLostPointerCapture: (event) => {
							if (ownPointer(event) === null || !opened.current) return;
							abandon();
						},
						onContextMenu: (event) => {
							if (press.current !== null) event.preventDefault();
						}
					},
					endsSlide: (event) => {
						if (!swallow.current || event.detail === 0) return false;
						swallow.current = false;
						return true;
					},
					/** Escape: close the bar, keep the mode; the release that follows does nothing. */
					cancel: () => {
						swallow.current = true;
						abandon();
					},
					release,
					/** A pointer cancelled anywhere in the window: the slide ends, the mode stays. */
					cancelPointer: (event) => {
						if (ownPointer(event) !== null) abandon();
					},
					/** The window lost focus mid-slide (switching apps or windows): end it, keep the mode. */
					blur: () => {
						if (press.current !== null) abandon();
					},
					stopHold
				};
			}, []);
			const isOpen = bar !== null;
			react.default.useEffect(() => {
				if (!isOpen || typeof window === "undefined" || typeof window.addEventListener !== "function") return void 0;
				const onKeyDown = (event) => {
					if (event.key !== CANCEL_KEY) return;
					event.preventDefault();
					event.stopPropagation();
					fixed.cancel();
				};
				const onUp = (event) => {
					fixed.release(event);
				};
				const onCancel = (event) => {
					fixed.cancelPointer(event);
				};
				const onBlur = () => {
					fixed.blur();
				};
				window.addEventListener("keydown", onKeyDown, true);
				window.addEventListener(WINDOW_EVENT.up, onUp, true);
				window.addEventListener(WINDOW_EVENT.cancel, onCancel, true);
				window.addEventListener(WINDOW_EVENT.blur, onBlur);
				return () => {
					window.removeEventListener("keydown", onKeyDown, true);
					window.removeEventListener(WINDOW_EVENT.up, onUp, true);
					window.removeEventListener(WINDOW_EVENT.cancel, onCancel, true);
					window.removeEventListener(WINDOW_EVENT.blur, onBlur);
				};
			}, [isOpen, fixed]);
			react.default.useEffect(() => fixed.stopHold, [fixed]);
			return {
				handlers: fixed.handlers,
				endsSlide: fixed.endsSlide,
				bar
			};
		}
		//#endregion
		//#region src/client/host-modules.ts
		/**
		* One host-served module, read when it is needed rather than at bundle load, so a host (or a
		* harness) without it still runs everything that does not need it.
		*
		* @param id - the module's specifier.
		* @returns its exports, or undefined when the loader is absent or does not serve it.
		*/
		function hostModule(id) {
			try {
				return typeof require === "function" ? require(id) : void 0;
			} catch {
				return;
			}
		}
		//#endregion
		//#region src/client/onboarding.ts
		/**
		* The first-use window's state: whether it is open, and the record that it was shown.
		*
		* It opens once per DSH profile: the first time the composer star appears while its slide can
		* switch modes (a window teaching a gesture that cannot work would mislead). That is also when the
		* host entry form has loaded, so the saved record is known before anything renders and the window
		* never flashes.
		*
		* The record is the host Config field `onboardingSeen` of this plugin's entry, written through the
		* same entry form as the mode (see mode.ts). It used to live only in `localStorage`, which is per
		* origin; the DSH Web GUI listens on a port the OS picks at every launch, so each restart was a new
		* origin with empty storage and the window came back. The field is written as soon as the window
		* opens and again on every dismissal (Got it, ×, a click on the star), so no later load opens it,
		* even when it was never dismissed. The old `localStorage` key is still read and written: a
		* browser that recorded it before keeps it closed, and it covers a profile write that failed.
		*
		* @module dsh-easy-prompt/client/onboarding
		*/
		/** `localStorage` key recording that the window was shown in this browser origin; only its presence counts. */
		const ONBOARDING_SHOWN_KEY = "dsh-easy-prompt.onboarding-shown";
		/** Value written under {@link ONBOARDING_SHOWN_KEY}. */
		const SHOWN_VALUE = "1";
		let phase = "undecided";
		const listeners$1 = /* @__PURE__ */ new Set();
		function setPhase(next) {
			phase = next;
			for (const listener of listeners$1) try {
				listener();
			} catch {}
		}
		/** Read the browser-local record; storage that is missing or denied reads as not recorded. */
		function seenInBrowser() {
			try {
				return window.localStorage.getItem(ONBOARDING_SHOWN_KEY) !== null;
			} catch {
				return false;
			}
		}
		/** Write the browser-local record; storage that is missing or denied is skipped. */
		function recordInBrowser() {
			try {
				window.localStorage.setItem(ONBOARDING_SHOWN_KEY, SHOWN_VALUE);
			} catch {}
		}
		/** Record that the window was shown or dismissed, in the profile and in this browser. */
		function recordSeen() {
			recordInBrowser();
			return recordOnboardingSeen();
		}
		/** Open the window unless it was shown before. Call once the slide can switch modes; later calls do nothing. */
		function claimOnboarding() {
			if (phase !== "undecided") return;
			const seen = onboardingSeenInProfile() || seenInBrowser();
			setPhase(recordSeen() && !seen ? "open" : "closed");
		}
		/** Close the window for good: for this page load, and recorded so no later load opens it. */
		function dismissOnboarding() {
			if (phase !== "open") return;
			recordSeen();
			setPhase("closed");
		}
		function subscribe(listener) {
			listeners$1.add(listener);
			return () => {
				listeners$1.delete(listener);
			};
		}
		function isOpen() {
			return phase === "open";
		}
		/** Whether the window is open; re-renders when that changes. */
		function useOnboardingOpen() {
			return react.default.useSyncExternalStore(subscribe, isOpen, isOpen);
		}
		//#endregion
		//#region src/client/ui-controls.ts
		/** Controls shared by multiple composer views. */
		/**
		* Keep a press on the chip from taking focus out of the composer.
		*
		* The host's Lexical setDraft() puts the caret at the end of the new text, but Lexical
		* only applies a selection to the DOM while its contenteditable has focus. A plain
		* button press moved focus onto the chip (and the refine then swaps the star for the
		* Revert | Retry capsule, unmounting the focused button), so the caret ended up outside
		* the input. The host's own toolbar buttons use the same mousedown preventDefault
		* (keepDraftFocus in dsh-client-ui-conversation); click and keyboard activation still work.
		*/
		const keepComposerFocus = (event) => {
			event.preventDefault();
		};
		/**
		* Stroke paths (12x12 grid) for the small line glyphs: a back-arrow for Revert, a circular
		* arrow for Retry, a double chevron up for Iterate (one more pass), a cross for closing the
		* follow-up panel.
		*/
		const STROKE_ICON_PATH = {
			revert: "M4.6 2.2L1.8 5L4.6 7.8M1.8 5H7.4A3 3 0 0 1 7.4 11H5.2",
			retry: "M10.2 6A4.2 4.2 0 1 1 8.6 2.7M8.9 0.9L9.2 3.2L6.9 3.6",
			iterate: "M2.8 6.2L6 3L9.2 6.2M2.8 9.6L6 6.4L9.2 9.6",
			close: "M3 3L9 9M9 3L3 9",
			apply: "M2.5 6L5 8.5L9.5 4"
		};
		/** Small stroke glyph that inherits the label colour (capsule halves, panel close). */
		function StrokeIcon(className, kind) {
			return react.default.createElement("svg", {
				className,
				viewBox: "0 0 12 12",
				width: "12",
				height: "12",
				"aria-hidden": "true",
				focusable: "false"
			}, react.default.createElement("path", {
				d: STROKE_ICON_PATH[kind],
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.4",
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}));
		}
		/** Lucide Send 0.511.0 (ISC, see LICENSE). The plane never animates. */
		function SendIcon() {
			return react.default.createElement("svg", {
				className: "dsep-send-icon",
				viewBox: "0 0 24 24",
				width: "13",
				height: "13",
				"aria-hidden": "true",
				focusable: "false",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "2.35",
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}, react.default.createElement("path", { d: "M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" }), react.default.createElement("path", { d: "m21.854 2.147-10.94 10.939" }));
		}
		/**
		* One labelled capsule button (Revert, Retry, Iterate, or the failure bubble's Retry). Every one
		* keeps the composer's focus on press.
		*/
		function capsuleButton(className, icon, title, label, onClick, disabled) {
			return react.default.createElement("button", {
				type: "button",
				className,
				title,
				disabled,
				onMouseDown: keepComposerFocus,
				onClick
			}, StrokeIcon("dsep-capsule-icon", icon), label);
		}
		/** Four-point sparkle outline on a 16x16 grid, centred on (8, 8). */
		const SPARKLE_PATH = "M8 1.2l1.35 3.9a2 2 0 001.25 1.25l3.9 1.35-3.9 1.35a2 2 0 00-1.25 1.25L8 14.8l-1.35-3.9a2 2 0 00-1.25-1.25L1.5 8.3l3.9-1.35A2 2 0 006.65 5.7L8 1.2z";
		/** Short burst rays (16x16 grid) on the diagonals between the sparkle's four points. */
		const SPARKLE_RAYS_PATH = "M12.2 3.8L13.6 2.4M3.8 3.8L2.4 2.4M12.2 12.2L13.6 13.6M3.8 12.2L2.4 13.6";
		/** Shrinks the sparkle about its centre so the rays fit around it. */
		const SPARKLE_STAR_TRANSFORM = "translate(8 8) scale(.68) translate(-8 -8)";
		/**
		* A four-point sparkle with burst rays. `pops` counts clicks: a new count remounts the svg,
		* which replays the pop/burst animation in styles.ts once per click.
		* Shared by the follow-up answer and inspiration buttons and the composer star's inspiration face.
		* The star sits in its own group because the animation's CSS transform would otherwise
		* replace the path's shrinking transform.
		*/
		function SparkleGlyph(pops) {
			return react.default.createElement("svg", {
				key: pops,
				className: "dsep-sparkle-glyph",
				viewBox: "0 0 16 16",
				"data-pop": pops > 0 ? "true" : "false",
				"aria-hidden": "true",
				focusable: "false"
			}, react.default.createElement("g", { className: "dsep-sparkle-star" }, react.default.createElement("path", {
				d: SPARKLE_PATH,
				transform: SPARKLE_STAR_TRANSFORM,
				fill: "currentColor"
			})), react.default.createElement("path", {
				className: "dsep-sparkle-rays",
				d: SPARKLE_RAYS_PATH,
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.4",
				strokeLinecap: "round"
			}));
		}
		/** Stroke width of the outlined glyph parts (16x16 grid), as heavy as the filled parts read at 14px. */
		const GLYPH_STROKE_WIDTH = "1.2";
		/**
		* The star's glyph per mode, on the same 16x16 grid as the sparkle (user decision):
		* - standard: the original sparkle, unchanged.
		* - detailed: the sparkle stretched into a pen, its lower point on the end of the last
		*   (handwritten) line of a page.
		* - light: a lightning bolt.
		*/
		const MODE_GLYPH = {
			standard: [{
				d: SPARKLE_PATH,
				paint: "fill"
			}],
			detailed: [
				{
					d: "M8.5 9.6V2.5H1.5v12h7v-1.6M3.5 5.5h3M3.5 8h3M3.5 10.5h2.2",
					paint: "stroke"
				},
				{
					d: "M3.5 12.6c.8-.7 1.5.6 2.3 0s1.2-.4 1.9-.4",
					paint: "stroke",
					className: "dsep-glyph-ink",
					pathLength: "1"
				},
				{
					d: SPARKLE_PATH,
					paint: "fill",
					transform: "translate(11.41 7.94) rotate(40) scale(.42 .78) translate(-8 -8)",
					groupClassName: "dsep-glyph-pen"
				}
			],
			light: [{
				d: "M9.6 1.2L3.2 9.2h4.1l-1 5.6 6.5-8.1H8.6l1-5.5z",
				paint: "fill"
			}]
		};
		/**
		* The glyph of one mode in the text colour, so it follows the host theme: the composer star and
		* the first-use window's mode list draw the same icons.
		*
		* @param className - the svg's class.
		* @param mode - whose glyph.
		*/
		function ModeIcon(className, mode) {
			return react.default.createElement("svg", {
				className,
				viewBox: "0 0 16 16",
				"data-mode": mode,
				"aria-hidden": "true",
				focusable: "false"
			}, ...MODE_GLYPH[mode].map((part, index) => {
				const shape = {
					d: part.d,
					transform: part.transform,
					className: part.className,
					pathLength: part.pathLength
				};
				const path = react.default.createElement("path", part.paint === "fill" ? {
					key: index,
					...shape,
					fill: "currentColor"
				} : {
					key: index,
					...shape,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: GLYPH_STROKE_WIDTH,
					strokeLinecap: "round",
					strokeLinejoin: "round"
				});
				return part.groupClassName !== void 0 ? react.default.createElement("g", {
					key: index,
					className: part.groupClassName
				}, path) : path;
			}));
		}
		/**
		* Clicks inside the overlay must not reach the composer card around its anchor, whose own click
		* handler (workspace trigger) would also fire.
		*/
		const keepInOverlay = (event) => {
			event.stopPropagation();
		};
		//#endregion
		//#region src/client/mode-views.ts
		/** Mode selection and its first-use explanation. */
		/**
		* The mode bar's segment names: shorter than the settings page's mode names (user decision), so
		* each fits its segment.
		*/
		const SLIDE_LABEL = Object.freeze({
			detailed: "slideDetailed",
			standard: "slideStandard",
			light: "slideLight"
		});
		/** Host module that draws the mode bar into the page body. */
		const REACT_DOM_MODULE = "react-dom";
		/** ReactDOM's createPortal; null on a host that does not serve it, where the bar is not drawn. */
		function loadCreatePortal() {
			const mod = hostModule(REACT_DOM_MODULE);
			return typeof mod?.createPortal === "function" ? mod.createPortal : null;
		}
		/**
		* The mode bar a press on the star opens: a capsule with one segment per mode, icon and name,
		* and a thumb on the selected one. It is drawn into the page body at a fixed position above the
		* star (mode.ts places it), so it covers the page without taking or moving any layout, and the
		* composer's overflow cannot clip it. The host's theme tokens are set on the body, so it still
		* follows the theme. It takes no pointer input: the star keeps the pointer while it is open.
		* Without a page body or ReactDOM nothing is drawn; the slide still picks the mode on release.
		*/
		function SlideBar(props) {
			const { view, t } = props;
			const createPortal = loadCreatePortal();
			if (createPortal === null || typeof document === "undefined" || document.body === null || document.body === void 0) return null;
			const index = MODE_ORDER.indexOf(view.selected);
			return createPortal(react.default.createElement("div", {
				className: "dsep-slide",
				role: "listbox",
				"aria-label": t("settingsMode"),
				style: {
					left: view.left,
					bottom: view.bottom,
					transformOrigin: String(view.originX) + "px 100%"
				}
			}, react.default.createElement("span", {
				className: "dsep-slide-thumb",
				"aria-hidden": "true",
				style: { transform: "translateX(" + String(index * SLIDE.segmentPx) + "px)" }
			}), ...MODE_ORDER.map((mode) => react.default.createElement("span", {
				key: mode,
				className: "dsep-slide-seg",
				role: "option",
				"data-mode": mode,
				"data-selected": mode === view.selected ? "true" : "false",
				"aria-selected": mode === view.selected
			}, ModeIcon("dsep-slide-icon", mode), react.default.createElement("span", { className: "dsep-slide-label" }, t(SLIDE_LABEL[mode]))))), document.body);
		}
		/**
		* The first-use window: a small card floating above the composer, by the star, that explains the
		* press-and-slide and what each mode does. Open once per browser (see onboarding.ts); it takes no
		* focus and no composer space, so typing carries on while it shows. The active mode's row is
		* highlighted, so a slide tried while reading it shows its effect here too.
		*/
		function OnboardingWindow(props) {
			const { t } = props;
			const open = useOnboardingOpen();
			const { mode } = useModeState();
			const titleId = react.default.useId();
			if (!open) return null;
			return react.default.createElement("div", {
				className: "dsep-onboard",
				role: "dialog",
				"aria-labelledby": titleId,
				onClick: keepInOverlay
			}, react.default.createElement("div", { className: "dsep-onboard-head" }, react.default.createElement("p", {
				id: titleId,
				className: "dsep-onboard-title"
			}, t("onboardingTitle")), react.default.createElement("button", {
				type: "button",
				className: "dsep-onboard-close",
				"aria-label": t("onboardingClose"),
				title: t("onboardingClose"),
				onMouseDown: keepComposerFocus,
				onClick: dismissOnboarding
			}, StrokeIcon("dsep-onboard-close-icon", "close"))), react.default.createElement("p", { className: "dsep-onboard-text" }, t("onboardingDrag")), react.default.createElement("ul", { className: "dsep-onboard-modes" }, ...MODE_ORDER.map((value) => react.default.createElement("li", {
				key: value,
				className: "dsep-onboard-mode",
				"data-mode": value,
				"data-active": value === mode ? "true" : "false"
			}, ModeIcon("dsep-onboard-icon", value), react.default.createElement("span", { className: "dsep-onboard-desc" }, t(MODE_COPY[value].hint), value === "standard" ? react.default.createElement("span", { className: "dsep-onboard-tag" }, t("onboardingDefault")) : null)))), react.default.createElement("p", { className: "dsep-onboard-text dsep-onboard-note" }, t("onboardingSettings")), react.default.createElement("div", { className: "dsep-onboard-foot" }, react.default.createElement("button", {
				type: "button",
				className: "dsep-onboard-ok",
				onMouseDown: keepComposerFocus,
				onClick: dismissOnboarding
			}, t("onboardingDismiss"))));
		}
		//#endregion
		//#region src/client/api.ts
		/**
		* The host routes the client calls. Every route takes a JSON `POST` and answers HTTP 200
		* with JSON, so one request helper serves them all.
		*
		* @module dsh-easy-prompt/client/api
		*/
		/**
		* POST one JSON body to a plugin route.
		*
		* @param endpoint - the route.
		* @param body - the request body, serialized as JSON.
		* @param signal - aborts the request.
		* @returns the parsed response body.
		* @throws on network failure, abort (see {@link isAbort}) or a body that is not JSON.
		*/
		async function postJson(endpoint, body, signal) {
			return await (await fetch(apiPath(endpoint), {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
				signal
			})).json();
		}
		/** Whether a rejected request was aborted through its signal. */
		function isAbort(error) {
			return error instanceof DOMException && error.name === "AbortError";
		}
		//#endregion
		//#region src/client/refine.ts
		/**
		* The refine flow, as store transitions. A draft goes to the host; the reply either rewrites
		* the composer, fails, or opens the follow-up panel, whose answers continue the same refine.
		* The composer button, the status bubble and the panel all drive refines through these
		* functions, so each step has one implementation.
		*
		* @module dsh-easy-prompt/client/refine
		*/
		/** `kind` of the pending interaction the follow-up panel is published as. */
		const FOLLOW_UP_KIND = "dsh-easy-prompt-follow-up";
		/**
		* Set once the uiSession mount ran. Refines ask for follow-up questions only while it is set:
		* without it the panel could not be shown, and the host would wait for answers forever.
		*/
		let publisher = null;
		/**
		* Make follow-up questions possible.
		*
		* @param publish - the host's pending-interaction publisher.
		* @returns undoes it (refines started after that ask no questions).
		*/
		function providePublisher(publish) {
			publisher = publish;
			return () => {
				if (publisher === publish) publisher = null;
			};
		}
		/**
		* The interaction if it is this plugin's follow-up panel, else null (the composer-chain
		* selector: another domain's interaction leaves the seat to its own entry).
		*
		* @param value - a session's current pending interaction (any domain's).
		*/
		function asFollowUp(value) {
			if (typeof value !== "object" || value === null) return null;
			const { kind, key, sessionId } = value;
			return kind === "dsh-easy-prompt-follow-up" && typeof key === "string" && typeof sessionId === "string" ? value : null;
		}
		/**
		* Localized copy for a failure reply: the copy for its code, else the host's own message,
		* else the generic failure.
		*/
		function failureText(data, t) {
			const key = "err_" + (typeof data.code === "string" ? data.code : "UNKNOWN");
			const localized = t(key);
			if (localized !== key) return localized;
			return typeof data.message === "string" && data.message !== "" ? data.message : t("err_UNKNOWN");
		}
		/** Localized copy for a request that never got a reply. */
		function transportFailureText(error, t) {
			return isAbort(error) ? t("err_ABORTED") : t("err_UPSTREAM");
		}
		/** End the refine as failed. The draft is untouched; `backup` keeps the request's draft for Retry. */
		function fail(sessionId, message) {
			closeAsk(sessionId);
			const latest = storeFor(sessionId);
			latest.phase = "error";
			latest.sendIntent = null;
			latest.error = message;
			latest.controller = null;
			notify(sessionId);
		}
		/** The follow-up questions of a reply, or null when it carries none (or a malformed set). */
		function parseAsk(value) {
			if (typeof value !== "object" || value === null) return null;
			const { runId, questions } = value;
			if (typeof runId !== "string" || runId === "" || !Array.isArray(questions)) return null;
			const valid = questions.flatMap((item) => {
				const question = item;
				return typeof question === "object" && question !== null && typeof question.id === "string" && typeof question.question === "string" ? [{
					id: question.id,
					question: question.question
				}] : [];
			});
			return valid.length > 0 ? {
				runId,
				questions: valid
			} : null;
		}
		/** Well-formed candidate answers from a `/completion` reply. */
		function parseCandidateAnswers(value) {
			return value.flatMap((item) => {
				const candidateAnswer = item;
				return typeof candidateAnswer === "object" && candidateAnswer !== null && typeof candidateAnswer.id === "string" && typeof candidateAnswer.text === "string" && candidateAnswer.text !== "" ? [{
					id: candidateAnswer.id,
					text: candidateAnswer.text,
					source: typeof candidateAnswer.source === "string" ? candidateAnswer.source : ""
				}] : [];
			});
		}
		/** Tell the host to drop a waiting refine. The panel is gone either way, so the reply is not needed. */
		function postCancel(runId) {
			return postJson(POST.cancel, { runId }).then(() => void 0, () => void 0);
		}
		/** Cancel the refine whose panel is open: the refine ends as cancelled, the draft untouched. */
		function cancelAsk(sessionId, t) {
			const run = storeFor(sessionId).ask;
			if (run === null) return Promise.resolve();
			fail(sessionId, t("err_ABORTED"));
			return postCancel(run.runId);
		}
		/** Show the follow-up panel for a refine the host keeps waiting until it is answered. */
		function openAsk(sessionId, reply, t) {
			const publish = publisher;
			if (publish === null) {
				postCancel(reply.runId);
				fail(sessionId, t("err_ABORTED"));
				return;
			}
			const run = {
				runId: reply.runId,
				questions: reply.questions.map(({ id, question }) => ({
					id,
					question,
					candidateAnswers: [],
					selected: /* @__PURE__ */ new Set(),
					custom: "",
					pending: false,
					notice: null
				})),
				completion: new AbortController(),
				unpublish: () => {}
			};
			const state = storeFor(sessionId);
			state.ask = run;
			state.controller = null;
			try {
				run.unpublish = publish({
					kind: FOLLOW_UP_KIND,
					key: run.runId,
					sessionId
				}, () => storeFor(sessionId).ask === run ? cancelAsk(sessionId, t) : Promise.resolve());
			} catch (error) {
				console.error("[dsh-easy-prompt] follow-up panel could not be shown", error);
				cancelAsk(sessionId, t);
				return;
			}
			notify(sessionId);
		}
		/** Generated slashes and quoted blocks keep native composer behavior; do not auto-submit them. */
		function isPlainMessage(text) {
			const trimmed = text.trimStart();
			return trimmed !== "" && !trimmed.startsWith("/") && !/^[ \t]*>/mu.test(text);
		}
		/**
		* A detached session has no mounted component to apply its completed send. Resolve the original
		* session's action face through the baseline's weak owner reference, then require its text revision
		* to remain unchanged. The public face cannot read detached attachments, so submit intentionally
		* uses that Session's current attachment list and normal queue behavior.
		*/
		function submitDetachedResult(sessionId) {
			const state = storeFor(sessionId);
			const intent = state.sendIntent;
			const baseline = state.baseline;
			if (state.phase !== "pending" || state.actions !== null || intent === null || !intent.eligible) return;
			if (!refineAndSendEnabled()) {
				intent.eligible = false;
				return;
			}
			if (!isPlainMessage(state.enhanced)) {
				intent.eligible = false;
				return;
			}
			if (baseline === null) {
				intent.eligible = false;
				return;
			}
			const actions = baseline.owner?.deref();
			if (actions === void 0) {
				intent.eligible = false;
				return;
			}
			const revision = actions.captureInsertion?.().draftRev;
			if (revision === void 0 || baseline.revision !== revision) {
				intent.eligible = false;
				return;
			}
			const enhanced = state.enhanced;
			intent.eligible = false;
			state.phase = "done";
			state.baseline = null;
			state.sendIntent = null;
			state.error = null;
			actions.setDraft(enhanced);
			notify(sessionId);
			actions.submit?.();
		}
		/** Apply one refine reply: `/improve` and `/answer` answer in the same shapes. */
		function settle(sessionId, data, t) {
			if (data.ok === true && typeof data.text === "string" && data.text !== "") {
				const latest = storeFor(sessionId);
				latest.enhanced = data.text;
				latest.meta = data.meta !== void 0 ? data.meta : null;
				latest.phase = "pending";
				latest.controller = null;
				recordRefineSuccess(sessionId);
				notify(sessionId);
				submitDetachedResult(sessionId);
				return;
			}
			const ask = data.ok === true ? parseAsk(data.ask) : null;
			if (ask !== null) openAsk(sessionId, ask, t);
			else fail(sessionId, failureText(data, t));
		}
		/** Settle only the current request, including when a transport replies after cancellation. */
		async function send$1(sessionId, controller, endpoint, body, t) {
			try {
				const data = await postJson(endpoint, body, controller.signal);
				if (storeFor(sessionId).controller !== controller || controller.signal.aborted) {
					if (storeFor(sessionId).controller === controller) fail(sessionId, t("err_ABORTED"));
					return;
				}
				settle(sessionId, data, t);
			} catch (error) {
				if (storeFor(sessionId).controller === controller) fail(sessionId, transportFailureText(error, t));
			}
		}
		/** Save a comparison point without keeping a detached composer's actions alive. */
		function draftBaseline(text, revision, attachmentIds, actions) {
			return {
				text,
				revision,
				attachmentIds: [...attachmentIds],
				owner: revision !== void 0 && actions !== null ? new WeakRef(actions) : void 0
			};
		}
		/** A recreated shell has a new revision counter, so compare its restored text. */
		function draftMatches(baseline, text, revision, attachmentIds, actions) {
			return baseline !== null && baseline.text === text && baseline.attachmentIds.length === attachmentIds.length && baseline.attachmentIds.every((id, index) => id === attachmentIds[index]) && (baseline.owner?.deref() !== actions || baseline.revision === revision);
		}
		/** Apply through the committed composer only. A click explicitly permits replacing an edited draft. */
		function applyRefine(sessionId, text, revision, actions, explicit = false) {
			const state = storeFor(sessionId);
			if (state.phase !== "pending" || state.actions !== actions) return false;
			const liveRevision = actions.captureInsertion?.().draftRev;
			if (revision !== void 0 && liveRevision !== void 0 && revision !== liveRevision) return false;
			if (!draftMatches(state.baseline, text, revision, state.attachmentIds, actions) && !explicit) return false;
			state.phase = "done";
			state.baseline = null;
			state.sendIntent = null;
			actions.setDraft(state.enhanced);
			notify(sessionId);
			return true;
		}
		/**
		* Send one draft to the host and hold the result for the mounted composer.
		*
		* Shared by the composer button, Iterate and both Retries, so all follow the same state
		* transitions: busy -> pending (result ready to apply), busy -> error (draft
		* untouched), or busy with the follow-up panel open, which continues the refine through
		* {@link submitAsk}. A slash-command draft with no body is ignored.
		*
		* @param sessionId - the session whose composer is rewritten.
		* @param text - the draft to enhance; becomes the Revert target.
		* @param baseline - composer draft that may be replaced automatically.
		* @param t - localized copy lookup for failure messages.
		* @param options - the mode to ask for, and whether the Iterate trail stays.
		*/
		function runImprove(sessionId, text, baseline, t, options = {}) {
			if (splitCommand(text).body === "") return;
			const mode = options.mode ?? null;
			const current = storeFor(sessionId);
			const controller = new AbortController();
			current.controller = controller;
			current.phase = "busy";
			current.error = null;
			current.backup = text;
			current.baseline = baseline;
			current.sendIntent = options.sendIntent ?? null;
			current.mode = mode;
			if (options.keepTrail !== true) current.trail = [];
			current.meta = null;
			current.enhanced = "";
			current.doneBubbleOwner = null;
			notify(sessionId);
			const attachmentIds = current.attachmentIds;
			const serialize = current.serialize;
			(async () => {
				let attachments = [];
				try {
					if (attachmentIds.length > 0 && serialize !== null) attachments = await serialize(attachmentIds);
				} catch {
					if (current.controller === controller) fail(sessionId, controller.signal.aborted ? t("err_ABORTED") : t("err_ATTACHMENTS"));
					return;
				}
				if (current.controller !== controller || controller.signal.aborted) return;
				await send$1(sessionId, controller, POST.improve, {
					sessionId,
					text,
					...mode !== null ? { mode } : {},
					...attachments.length > 0 ? { attachments } : {},
					...publisher !== null ? { interactive: true } : {}
				}, t);
			})();
		}
		/**
		* Redo the current refine (the capsule's Retry, the failure bubble's Retry): from the text it
		* started from, in the mode it asked for, keeping the Iterate trail. After an Iterate that text is
		* the previous refined version, so Retry regenerates the step Revert would undo (user decision).
		*/
		function retryRefine(sessionId, t, baseline) {
			const current = storeFor(sessionId);
			runImprove(sessionId, current.backup, baseline ?? current.baseline, t, {
				mode: current.mode,
				keepTrail: true
			});
		}
		/**
		* Marks a refine Revert stepped back to: its success bubble was shown when it was made, so the
		* status bar treats it as claimed and does not show it again.
		*/
		const RESTORED_BUBBLE_OWNER = Object.freeze({});
		/**
		* Whether the session's last refine was an Iterate (or its Retry) that failed or was cancelled.
		* The composer still holds the refined version it started from, so that version keeps its
		* Revert | Retry | Iterate capsule rather than losing the trail.
		*/
		function failedIterate(sessionId) {
			const current = storeFor(sessionId);
			const top = current.trail.at(-1);
			return current.phase === "error" && top !== void 0 && current.backup === top.enhanced;
		}
		/** Make the newest trail version the current refine again (its bubble already shown). */
		function restoreVersion(sessionId) {
			const current = storeFor(sessionId);
			const previous = current.trail.at(-1);
			if (previous === void 0) return null;
			current.trail = current.trail.slice(0, -1);
			current.backup = previous.backup;
			current.enhanced = previous.enhanced;
			current.meta = previous.meta;
			current.mode = previous.mode;
			current.baseline = null;
			current.phase = "done";
			current.error = null;
			current.controller = null;
			current.doneBubbleOwner = RESTORED_BUBBLE_OWNER;
			notify(sessionId);
			return previous.enhanced;
		}
		/**
		* The failure bubble timed out: a failed Iterate falls back to the version it started from (still
		* in the composer, with its capsule); any other failure resets the session.
		*/
		function expireFailure(sessionId) {
			if (failedIterate(sessionId)) restoreVersion(sessionId);
			else clear(sessionId);
		}
		/**
		* Refine the refined prompt again, in the mode that made it, so iterating stays consistent (user
		* decision). The current version joins the trail Revert steps back through. After a failed Iterate
		* it tries that Iterate again.
		*/
		function iterateRefine(sessionId, baseline, t) {
			if (failedIterate(sessionId)) {
				retryRefine(sessionId, t, baseline);
				return;
			}
			const current = storeFor(sessionId);
			if (current.phase !== "done" || current.enhanced === "") return;
			const made = current.meta?.mode;
			const mode = isOneOf(made, MODE_VALUES) ? made : current.mode;
			const version = {
				backup: current.backup,
				enhanced: current.enhanced,
				meta: current.meta,
				mode: current.mode
			};
			current.trail = [...current.trail, version];
			runImprove(sessionId, version.enhanced, baseline, t, {
				mode,
				keepTrail: true
			});
		}
		/**
		* The capsule's Revert: step back one version (user decision). After an Iterate that is the
		* refined prompt it built on, with its own Revert, Retry and Iterate; otherwise the original
		* draft, and the star returns. After a failed Iterate the composer already shows the version it
		* started from, so Revert steps back from that one.
		*/
		function revertRefine(sessionId, actions) {
			if (failedIterate(sessionId)) restoreVersion(sessionId);
			const current = storeFor(sessionId);
			if (current.trail.length > 0) {
				const text = restoreVersion(sessionId);
				if (actions !== null && text !== null) actions.setDraft(text);
				return;
			}
			const backup = current.backup;
			clear(sessionId);
			if (actions !== null) actions.setDraft(backup);
		}
		/**
		* Cancel the session's running refine, whatever it waits on: the open panel's run through
		* `/cancel`, otherwise the request in flight. Both end with the cancelled failure bubble.
		*/
		function cancelRefine(sessionId, t) {
			const current = storeFor(sessionId);
			if (current.ask !== null) cancelAsk(sessionId, t);
			else if (current.controller !== null) {
				current.controller.abort();
				fail(sessionId, t("err_ABORTED"));
			}
		}
		/** Every question's answer: its selected candidate-answer text in list order, plus the user's own words. Blank questions are omitted. */
		function answersOf(run) {
			return run.questions.flatMap((question) => {
				const selected = question.candidateAnswers.filter((candidateAnswer) => question.selected.has(candidateAnswer.id)).map((candidateAnswer) => candidateAnswer.text);
				const custom = question.custom.trim();
				if (selected.length === 0 && custom === "") return [];
				return [{
					id: question.id,
					selected,
					...custom !== "" ? { custom } : {}
				}];
			});
		}
		/** Select or clear one candidate answer for an open question. */
		function toggleCandidateAnswer(sessionId, question, candidateAnswerId) {
			if (!question.selected.delete(candidateAnswerId)) question.selected.add(candidateAnswerId);
			notify(sessionId);
		}
		/** Record the user's own words for an open question. */
		function setOwnWords(sessionId, question, text) {
			question.custom = text;
			notify(sessionId);
		}
		/** `/answer` with no answers: the host keeps the first rewrite. */
		const NO_ANSWERS = () => [];
		/** Close the panel and continue the refine with the chosen answers. */
		function sendAnswers(sessionId, pick, t) {
			const state = storeFor(sessionId);
			const run = state.ask;
			if (run === null) return;
			const answers = pick(run);
			closeAsk(sessionId);
			const controller = new AbortController();
			state.controller = controller;
			notify(sessionId);
			send$1(sessionId, controller, POST.answer, {
				runId: run.runId,
				answers
			}, t);
		}
		/** Submit the panel's answers. */
		function submitAsk(sessionId, t) {
			sendAnswers(sessionId, answersOf, t);
		}
		/** Skip every question; the refine keeps its first rewrite. */
		function skipAsk(sessionId, t) {
			sendAnswers(sessionId, NO_ANSWERS, t);
		}
		/**
		* Request more candidate answers for one open question and append them to the existing list.
		* On failure or an empty response, show a note and keep the current answers.
		*
		* @param sessionId - the session whose panel shows the question.
		* @param question - the question, as held by the open run.
		* @param t - localized copy lookup.
		*/
		async function requestCandidateAnswers(sessionId, question, t) {
			const run = storeFor(sessionId).ask;
			if (run === null || question.pending || !run.questions.includes(question)) return;
			question.pending = true;
			question.notice = null;
			notify(sessionId);
			let notice = null;
			try {
				const data = await postJson(POST.completion, {
					runId: run.runId,
					questionId: question.id
				}, run.completion.signal);
				if (data.ok === true && Array.isArray(data.candidateAnswers)) {
					const known = new Set(question.candidateAnswers.map((candidateAnswer) => candidateAnswer.id));
					const before = question.candidateAnswers.length;
					for (const candidateAnswer of parseCandidateAnswers(data.candidateAnswers)) {
						if (known.has(candidateAnswer.id)) continue;
						known.add(candidateAnswer.id);
						question.candidateAnswers.push(candidateAnswer);
					}
					if (question.candidateAnswers.length === before) notice = {
						kind: "info",
						text: t("completionNoMore")
					};
				} else notice = {
					kind: "error",
					text: failureText(data, t)
				};
			} catch (error) {
				notice = {
					kind: "error",
					text: transportFailureText(error, t)
				};
			}
			question.pending = false;
			question.notice = notice;
			notify(sessionId);
		}
		//#endregion
		//#region src/client/inspiration.ts
		/** The well-formed prompts of a reply, or null when it carries none. */
		function parseReply(data) {
			if (data.ok !== true || !Array.isArray(data.prompts)) return null;
			const prompts = data.prompts.filter((item) => typeof item === "string" && item !== "");
			return {
				key: typeof data.key === "string" ? data.key : "",
				prompts
			};
		}
		/**
		* Send one `/inspiration` request and apply its reply. A reply naming a new point of the
		* conversation replaces the prompts; a failure keeps them and leaves a note.
		*
		* @param sessionId - the session.
		* @param request - what to ask for.
		* @param t - localized copy lookup.
		*/
		async function send(sessionId, request, t) {
			const state = storeFor(sessionId).inspiration;
			state.controller?.abort();
			const controller = new AbortController();
			state.controller = controller;
			state.generating = request === INSPIRATION_REQUEST.more || !state.current || state.prompts.length === 0;
			state.error = null;
			notify(sessionId);
			let error = null;
			try {
				const data = await postJson(POST.inspiration, {
					sessionId,
					request
				}, controller.signal);
				const reply = parseReply(data);
				if (reply === null) error = failureText(data, t);
				else apply$1(state, reply.key, reply.prompts);
			} catch (failure) {
				if (controller.signal.aborted) return;
				error = transportFailureText(failure, t);
			}
			if (state.controller !== controller) return;
			state.controller = null;
			state.generating = false;
			state.error = error;
			notify(sessionId);
		}
		function apply$1(state, key, prompts) {
			if (key !== state.key) {
				state.key = key;
				state.dismissedKey = "";
			}
			state.prompts = prompts;
			state.current = true;
		}
		/**
		* The star was clicked with an empty composer: it toggles the popover. Opening shows the
		* prompts already made, asking for some only when there are none; a click while it is open
		* closes it (user decision), the prompts kept.
		*
		* @param sessionId - the session.
		* @param t - localized copy lookup.
		*/
		function clickInspiration(sessionId, t, waitingForReply = false) {
			const state = storeFor(sessionId).inspiration;
			if (state.open) {
				dismissInspiration(sessionId);
				return;
			}
			state.open = true;
			state.waitingForReply = waitingForReply;
			state.error = null;
			notify(sessionId);
			if (waitingForReply) return;
			send(sessionId, INSPIRATION_REQUEST.get, t);
		}
		/**
		* The popover's More inspiration button: ask for two more prompts, added below the others. Ignored
		* while a request is already on its way.
		*
		* @param sessionId - the session.
		* @param t - localized copy lookup.
		*/
		function requestMoreInspiration(sessionId, t) {
			const state = storeFor(sessionId).inspiration;
			if (!state.open || state.waitingForReply || state.controller !== null) return;
			send(sessionId, INSPIRATION_REQUEST.more, t);
		}
		/** Close the popover; the prompts stay for the next click. */
		function dismissInspiration(sessionId) {
			const state = storeFor(sessionId).inspiration;
			if (!state.open) return;
			state.open = false;
			if (!state.waitingForReply) state.dismissedKey = state.key;
			state.waitingForReply = false;
			state.controller?.abort();
			state.controller = null;
			state.generating = false;
			state.error = null;
			notify(sessionId);
		}
		/**
		* A new turn started: the prompts belong to the reply before it. Close the popover and hold
		* the made prompts back until the host confirms them for the point the user asks about.
		*
		* @param sessionId - the session.
		*/
		function retireInspiration(sessionId) {
			dismissInspiration(sessionId);
			storeFor(sessionId).inspiration.current = false;
		}
		/**
		* The composer mounted again after being away (another session was showing): the conversation may
		* have moved on unseen, so closed prompts are held back until the host confirms them. An open
		* popover is left as it was.
		*
		* @param sessionId - the session.
		*/
		function doubtInspiration(sessionId) {
			const state = storeFor(sessionId).inspiration;
			if (!state.open) state.current = false;
		}
		/**
		* Put one prompt into the composer and close the popover (user decision); the prompts
		* are kept, so clearing the composer and clicking the star shows them again.
		*
		* @param sessionId - the session.
		* @param text - the prompt.
		* @param actions - the composer face.
		*/
		function pickInspiration(sessionId, text, actions) {
			if (actions === null) return;
			actions.setDraft(text);
			dismissInspiration(sessionId);
		}
		/**
		* Keep the popover in step with the composer: it belongs to an empty composer, so typing (or
		* sending) closes it.
		* Call it whenever the draft or the popover's open state changes: a popover opened by a reply that
		* arrived after the user started typing must close too.
		*
		* @param sessionId - the session.
		* @param draft - the composer's current text.
		*/
		function closeOnEdit(sessionId, draft) {
			if (!storeFor(sessionId).inspiration.open || draft.trim() === "") return;
			dismissInspiration(sessionId);
		}
		/**
		* Show prompts made after an agent reply (call only while the auto-inspiration default is on): ask the host for
		* them (it generates them once per reply, see the host's InspirationBook) and open the popover for
		* an empty composer, unless the user closed it for this point. Failures stay silent: nobody asked.
		*
		* @param sessionId - the session.
		* @param draft - reads the composer's text now: the reply can arrive after the user started
		*   typing, and the popover must not open over their draft then (it left them stuck).
		* @param t - localized copy lookup.
		*/
		async function autoInspiration(sessionId, draft, t) {
			if (draft().trim() !== "") return;
			const state = storeFor(sessionId).inspiration;
			if (state.controller !== null || state.waitingForReply) return;
			await send(sessionId, INSPIRATION_REQUEST.get, t);
			const latest = storeFor(sessionId).inspiration;
			if (!latest.open) latest.error = null;
			if (latest.prompts.length > 0 && latest.dismissedKey !== latest.key && !latest.open && draft().trim() === "") {
				latest.open = true;
				notify(sessionId);
			}
		}
		//#endregion
		//#region src/client/styles.ts
		/**
		* Plugin-owned CSS, scoped by a data attribute and torn down with the fiber.
		*
		* ## Material: a plain capsule in the host's own design tokens
		*
		* A click improves; holding or sliding the star opens the mode bar (mode.ts), and at rest only the
		* glyph shows the mode, so the button carries no visible switch, hover expansion, glow or animated
		* light. It reuses the host's `--dsw-alias-*`
		* tokens (border, label, hover background — the same ones the composer toolbar uses)
		* so it follows the page in both themes. The Revert | Retry capsule shares the plate.
		*
		* `.dsep-root` — the capsule (border + radius)
		*   `.dsep-btn`     — the improve action; the active mode's glyph in `currentColor`
		*   `.dsep-send`    — improve then submit; separated from the star by an inset rule
		*   `.dsep-revert` / `.dsep-divider` / `.dsep-retry` / `.dsep-iterate` — the refined state's three segments
		*
		* `.dsep-slide` — the mode bar a press on the star opens, floating in the page body above the star
		*   `.dsep-slide-thumb` — the plate under the selected segment; `.dsep-slide-seg` — one mode
		*
		* `.dsep-onboard` — the first-use window, floating above the composer by the star like the
		* status bubble (same surface, border and shadow tokens)
		*
		* `.dsep-ask` — the follow-up panel in the composer seat, framed like the host's own
		* question card (same seat padding, card radius, surface and elevation tokens)
		*   `.dsep-ask-original` — the draft being refined, read-only and scrollable
		*   `.dsep-ask-q` — one question: `.dsep-completion` (pop/burst on click), `.dsep-candidate-answer` checkboxes,
		*   `.dsep-ask-error` (last Completion note), `.dsep-ask-own` (own words)
		*
		* @module dsh-easy-prompt/client/styles
		*/
		/** Hover/press fill for every half of the capsule: the host's interactive hover token. */
		const HOVER_BG = "var(--dsw-alias-interactive-bg-hover)";
		/** Keyboard focus ring: the host's primary business colour. */
		const FOCUS_RING = "inset 0 0 0 2px var(--dsw-alias-state-business-primary)";
		/**
		* Floating bubble shadow: the host's level-3 (floating layer) shadow. The fallback is the
		* value the bubble used before it adopted the token, for hosts that do not define it.
		*/
		const BUBBLE_SHADOW = "var(--dsw-shadow-lv3,0 4px 14px rgba(0,0,0,.18))";
		/** Submit: the host's primary button fill and its foreground label colour. */
		const PRIMARY_FILL = "var(--dsw-alias-button-primary-fill,var(--dsw-alias-state-business-primary))";
		const PRIMARY_LABEL = "var(--dsw-alias-label-primary-foreground,#fff)";
		/** The bar's padding: its frame less its border (the bar is border-box). */
		const SLIDE_PAD_PX = SLIDE.insetPx - SLIDE.borderPx;
		/**
		* One written line of the Detailed glyph while a rewrite runs: unhurried, like handwriting, and
		* slower than the other modes' loops.
		*/
		const PEN_WRITE = "1.4s ease-in-out infinite";
		/**
		* The Inspiration rays on the star while the composer is empty, and the X they close into while the
		* prompts panel is open (user decision). Each ray is one arm drawn from the glyph's centre
		* (8, 8) to a corner tip, on the 16x16 glyph grid, and only a dash of it shows: a short dash near
		* the tip for a ray, a longer one from the centre for an arm of the X. A dash transition (supported
		* by every engine, unlike a path-shape transition) slides each ray inwards into its arm.
		*/
		const INSPIRATION_RAYS = Object.freeze({
			/** Where each arm ends: the corner tips of the Inspiration glyph's rays. */
			tips: Object.freeze([
				[13.6, 2.4],
				[2.4, 2.4],
				[13.6, 13.6],
				[2.4, 13.6]
			]),
			centre: 8,
			/** A ray: where its dash starts along the arm, and its length (the Inspiration glyph's rays). */
			rayStart: 5.94,
			rayLength: 1.98,
			/** An arm of the X: its length from the centre (an X about as wide as the panel's close icon). */
			crossLength: 3.6,
			/** A gap longer than any arm, so one dash shows per arm. */
			gap: 99,
			/** Ray stroke width (glyph units), drawn on a box larger than the icon: about the mode glyph's weight. */
			strokeWidth: 1
		});
		/** The icon fading out and the rays closing into an X (and back). */
		const INSPIRATION_RAYS_MORPH = "260ms cubic-bezier(.2,.8,.2,1)";
		/**
		* The dock geometry the host's own queue panel uses (dsh-client-ui-conversation): its inset from the
		* card's sides, and how far it tucks under the card's top edge, so both docks line up the same way.
		*/
		const INSPIRATION_DOCK_INSET = "var(--dsh-composer-dock-inset,8px)";
		/** The dock panel's top corners: the host's large radius, as on its queue panel. */
		const INSPIRATION_RADIUS = "var(--dsw-radius-lg,12px)";
		/** Length of one Inspiration pop/burst; short enough to never delay reading the new candidate answers. */
		const SPARKLE_POP = "420ms cubic-bezier(.2,.8,.2,1) both";
		const css = [
			".dsep-root{position:relative;display:inline-flex;align-items:stretch;height:30px;box-sizing:border-box;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:999px;overflow:hidden;user-select:none;",
			"vertical-align:middle;flex:none;background:transparent;color:var(--dsw-alias-label-secondary);transition:border-color .15s}",
			".dsep-root[data-armed=\"true\"]{border-color:var(--dsw-alias-state-business-primary)}",
			".dsep-btn,.dsep-send,.dsep-revert,.dsep-retry,.dsep-iterate,.dsep-apply{display:inline-flex;align-items:center;justify-content:center;gap:5px;",
			"height:100%;box-sizing:border-box;border:0;outline:none;background:transparent;color:inherit;cursor:pointer;",
			"font:inherit;font-size:12px;line-height:1;white-space:nowrap;transition:background-color .15s,color .15s}",
			".dsep-btn,.dsep-send{flex:none;padding:0}",
			".dsep-btn{padding:0 12px}",
			".dsep-root[data-split=\"true\"] .dsep-btn{width:30px;padding:0}",
			".dsep-send{position:relative;width:24px;color:var(--dsw-alias-label-secondary)}",
			".dsep-send::before{content:\"\";position:absolute;left:0;top:7px;bottom:7px;width:1px;",
			"background:var(--dsw-alias-border-l2);pointer-events:none}",
			".dsep-send-icon{display:block;flex:none}",
			".dsep-revert,.dsep-retry,.dsep-iterate,.dsep-apply{padding:0 10px}",
			".dsep-btn:hover:not(:disabled),.dsep-send:hover:not(:disabled),.dsep-revert:hover,.dsep-retry:hover,.dsep-iterate:hover,.dsep-apply:hover:not(:disabled){background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-btn:focus-visible,.dsep-send:focus-visible,.dsep-revert:focus-visible,.dsep-retry:focus-visible,.dsep-iterate:focus-visible,.dsep-apply:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-btn:disabled,.dsep-send:disabled,.dsep-apply:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}",
			".dsep-icon{width:14px;height:14px;flex:none;display:block}",
			".dsep-capsule-icon{display:block;flex:none}",
			".dsep-btn{position:relative}",
			".dsep-rays{position:absolute;left:50%;top:50%;width:22px;height:22px;",
			"transform:translate(-50%,-50%);overflow:visible;pointer-events:none;opacity:0;transition:opacity " + INSPIRATION_RAYS_MORPH + "}",
			".dsep-ray{stroke-dasharray:" + String(INSPIRATION_RAYS.rayLength) + " " + String(INSPIRATION_RAYS.gap) + ";stroke-dashoffset:" + String(-INSPIRATION_RAYS.rayStart) + ";",
			"transition:stroke-dasharray " + INSPIRATION_RAYS_MORPH + ",stroke-dashoffset " + INSPIRATION_RAYS_MORPH + "}",
			".dsep-root[data-inspiration] .dsep-rays{opacity:1}",
			".dsep-icon{transition:opacity " + INSPIRATION_RAYS_MORPH + ",transform " + INSPIRATION_RAYS_MORPH + "}",
			".dsep-root[data-inspiration=\"open\"] .dsep-icon{opacity:0;transform:scale(.6)}",
			".dsep-root[data-inspiration=\"open\"] .dsep-ray{stroke-dasharray:" + String(INSPIRATION_RAYS.crossLength) + " " + String(INSPIRATION_RAYS.gap) + ";stroke-dashoffset:0}",
			".dsep-root[data-mode]{touch-action:pan-y;-webkit-touch-callout:none}",
			".dsep-slide{position:fixed;z-index:2000;display:flex;box-sizing:border-box;width:" + String(SLIDE_BAR_WIDTH_PX) + "px;",
			"height:" + String(SLIDE.heightPx) + "px;padding:" + String(SLIDE_PAD_PX) + "px;border:" + String(SLIDE.borderPx) + "px solid var(--dsw-alias-border-l2);border-radius:999px;",
			"background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));box-shadow:" + BUBBLE_SHADOW + ";color:var(--dsw-alias-label-secondary);",
			"font-size:12px;line-height:1;pointer-events:none;user-select:none;animation:dsep-slide-in 160ms cubic-bezier(.2,.8,.2,1) both}",
			".dsep-slide-thumb{position:absolute;top:" + String(SLIDE_PAD_PX) + "px;bottom:" + String(SLIDE_PAD_PX) + "px;left:" + String(SLIDE_PAD_PX) + "px;",
			"width:" + String(SLIDE.segmentPx) + "px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);transition:transform 140ms cubic-bezier(.2,.8,.2,1)}",
			".dsep-slide-seg{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;",
			"width:" + String(SLIDE.segmentPx) + "px;white-space:nowrap;transition:color .12s}",
			".dsep-slide-seg[data-selected=\"true\"]{color:var(--dsw-alias-label-primary);font-weight:500}",
			".dsep-slide-icon{width:14px;height:14px;flex:none;display:block}",
			".dsep-root[data-busy=\"true\"] .dsep-btn{cursor:progress;color:var(--dsw-alias-state-business-primary)}",
			".dsep-root[data-busy=\"true\"] .dsep-send{cursor:progress;color:var(--dsw-alias-label-secondary)}",
			".dsep-root[data-send-busy=\"true\"] .dsep-send{color:var(--dsw-alias-state-business-primary)}",
			".dsep-root[data-busy=\"true\"] .dsep-icon[data-mode=\"standard\"]{animation:dsep-icon-spin .8s linear infinite}",
			".dsep-root[data-busy=\"true\"] .dsep-glyph-ink{stroke-dasharray:1;animation:dsep-ink-draw " + PEN_WRITE + "}",
			".dsep-root[data-busy=\"true\"] .dsep-glyph-pen{animation:dsep-pen-write " + PEN_WRITE + "}",
			".dsep-root[data-busy=\"true\"] .dsep-icon[data-mode=\"light\"]{animation:dsep-bolt-strike .9s ease-out infinite}",
			".dsep-sidebar-activity{display:inline-flex;flex:none;color:var(--dsw-alias-label-secondary,currentColor)}",
			".dsep-sidebar-activity>svg{display:block;width:12px;height:12px}",
			".dsep-sidebar-sparkle{animation:dsep-icon-spin .8s linear infinite}",
			".dsep-sidebar-activity[data-activity=\"waiting\"]{color:var(--dsw-alias-state-warn-primary)}",
			".dsep-sidebar-activity[data-activity=\"unread\"]{color:var(--dsw-alias-state-success-primary)}",
			".dsep-divider{width:1px;align-self:stretch;margin:7px 0;background:var(--dsw-alias-border-l2);pointer-events:none}",
			".dsep-bar{position:absolute;left:0;right:0;bottom:var(--dsh-composer-stack-gap,6px);width:fit-content;margin:0 auto;display:flex;align-items:center;gap:8px;",
			"max-width:100%;box-sizing:border-box;padding:5px 10px;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));",
			"font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);box-shadow:" + BUBBLE_SHADOW + "}",
			".dsep-bar[data-state=\"entering\"]{animation:dsep-bar-in 200ms cubic-bezier(.2,.8,.2,1) both}",
			".dsep-bar[data-state=\"leaving\"]{animation:dsep-bar-out 160ms ease-in both;pointer-events:none}",
			".dsep-bar[data-kind=\"error\"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 50%,transparent);color:var(--dsw-alias-label-primary)}",
			".dsep-bar-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
			".dsep-sep{opacity:.4}",
			".dsep-bar-retry{display:inline-flex;align-items:center;gap:4px;flex:none;height:22px;padding:0 8px;box-sizing:border-box;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);",
			"font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;outline:none;transition:background-color .15s,color .15s}",
			".dsep-bar-retry:hover{background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-bar-retry:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-settings{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;width:100%;box-sizing:border-box}",
			".dsep-set-section{min-width:0;box-sizing:border-box;padding:14px 16px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-base)}",
			".dsep-set-section-head{padding:0 0 9px;border-bottom:.5px solid var(--dsw-alias-border-l2)}",
			".dsep-set-section-title{margin:0;font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}",
			".dsep-set-section-hint{margin:2px 0 0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-section-body{display:grid;gap:0;min-width:0}",
			".dsep-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;min-width:0;padding:12px 0}",
			".dsep-set-row+.dsep-set-row{border-top:.5px solid var(--dsw-alias-border-l2)}",
			".dsep-set-text{flex:1;min-width:0}",
			".dsep-set-label{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary)}",
			".dsep-set-hint{margin:2px 0 0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-control{flex:none;max-width:60%}",
			".dsep-set-dedicated{display:grid;gap:10px;padding:12px 0 12px 4px;border-top:.5px solid var(--dsw-alias-border-l2)}",
			".dsep-set-field{display:grid;gap:4px;min-width:0}",
			".dsep-set-select,.dsep-set-number{height:32px;padding:0 8px;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);",
			"background:var(--dsw-alias-bg-base);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md)}",
			".dsep-set-select{width:100%;max-width:420px;box-sizing:border-box}",
			".dsep-set-number{width:72px;box-sizing:border-box}",
			".dsep-set-number[aria-invalid=\"true\"]{border-color:var(--dsw-alias-state-error-primary)}",
			".dsep-set-error{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary)}",
			".dsep-set-link{padding:0;border:0;background:0 0;font:inherit;color:var(--dsw-alias-state-business-primary);cursor:pointer}",
			".dsep-set-tip{margin-top:4px}",
			".dsep-set-subgroup+.dsep-set-subgroup{margin-top:12px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2)}",
			".dsep-set-subgroup-head{padding:0 0 2px}",
			".dsep-set-subgroup-title{margin:0;font-size:12px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-secondary)}",
			".dsep-set-subgroup-body{min-width:0}",
			".dsep-set-shortcut{position:relative;display:grid;grid-template-columns:minmax(8rem,1fr) minmax(0,1fr) auto;align-items:center;gap:12px;min-width:0;padding:9px 10px;",
			"border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-base)}",
			".dsep-set-shortcut+.dsep-set-shortcut{margin-top:6px}",
			".dsep-set-shortcut[data-disabled=\"true\"]{background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base))}",
			".dsep-set-shortcut-label{min-width:0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary)}",
			".dsep-set-shortcut-keycaps{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;overflow:visible}",
			".dsep-set-key-group{display:inline-flex;align-items:center;gap:5px;flex:none}",
			".dsep-set-shortcut-keycaps kbd{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 7px;box-sizing:border-box;",
			"border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-sm,4px);background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));",
			"color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;white-space:nowrap}",
			".dsep-set-key-plus{font-size:11px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-shortcut-unset{font-size:12px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-shortcut-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-width:0}",
			".dsep-set-shortcut-capture{font-size:16px;line-height:1;color:var(--dsw-alias-state-business-primary)}",
			".dsep-set-shortcut-button,.dsep-set-shortcut-more{min-height:28px;padding:4px 9px;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:pointer;",
			"background:var(--dsw-alias-bg-base);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md)}",
			".dsep-set-shortcut-record{min-width:54px}",
			".dsep-set-shortcut-button:hover:not(:disabled),.dsep-set-shortcut-more:hover:not([aria-disabled=\"true\"]){background:" + HOVER_BG + "}",
			".dsep-set-shortcut-button:focus-visible,.dsep-set-shortcut-more:focus-visible{outline:none;box-shadow:" + FOCUS_RING + "}",
			".dsep-set-shortcut-button:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-shortcut[data-disabled=\"true\"] .dsep-set-shortcut-keycaps,.dsep-set-shortcut[data-disabled=\"true\"] .dsep-set-shortcut-unset{opacity:.55}",
			".dsep-set-shortcut-disabled{grid-column:1/-1;margin-top:-6px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-shortcut-status{grid-column:1/-1;min-height:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-shortcut-status:empty{display:none}",
			".dsep-set-shortcut[data-invalid=\"true\"] .dsep-set-shortcut-status{color:var(--dsw-alias-state-error-primary)}",
			".dsep-set-shortcut-menu{position:relative;flex:none}",
			".dsep-set-shortcut-more{display:grid;place-items:center;width:30px;height:28px;padding:0;font-size:18px;line-height:1;list-style:none}",
			".dsep-set-shortcut-more::-webkit-details-marker{display:none}",
			".dsep-set-shortcut-more[aria-disabled=\"true\"]{cursor:default;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-shortcut-menu-items{position:absolute;z-index:5;top:calc(100% + 4px);right:0;display:grid;gap:2px;min-width:140px;padding:4px;",
			"border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));",
			"box-shadow:" + BUBBLE_SHADOW + "}",
			".dsep-set-shortcut-menu-item{min-height:30px;padding:5px 8px;border:0;border-radius:var(--dsw-radius-sm,4px);background:transparent;",
			"color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:start;cursor:pointer}",
			".dsep-set-shortcut-menu-item:hover:not(:disabled){background:" + HOVER_BG + "}",
			".dsep-set-shortcut-menu-item:focus-visible{outline:none;box-shadow:" + FOCUS_RING + "}",
			".dsep-set-shortcut-menu-item:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}",
			".dsep-set-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}",
			"@media (max-width:560px){",
			".dsep-set-section{padding:12px}",
			".dsep-set-row{align-items:flex-start;flex-direction:column;gap:8px}",
			".dsep-set-control{max-width:100%;align-self:stretch}",
			".dsep-set-control select{max-width:100%}",
			".dsep-set-shortcut{grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:8px}",
			".dsep-set-shortcut-label{grid-column:1/-1}",
			".dsep-set-shortcut-keycaps{grid-column:1}",
			".dsep-set-shortcut-actions{grid-column:2;gap:4px}",
			"}",
			".dsep-onboard{position:absolute;right:8px;bottom:var(--dsh-composer-stack-gap,6px);z-index:1;width:300px;",
			"max-width:calc(100% - 2 * 8px);box-sizing:border-box;padding:12px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;",
			"background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));box-shadow:" + BUBBLE_SHADOW + ";",
			"color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;animation:dsep-bar-in 200ms cubic-bezier(.2,.8,.2,1) both}",
			".dsep-onboard *{box-sizing:border-box}",
			".dsep-onboard-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}",
			".dsep-onboard-title{margin:0;font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary)}",
			".dsep-onboard-close{flex:none;display:grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:999px;outline:none;",
			"background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}",
			".dsep-onboard-close:hover{background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-onboard-close-icon{display:block}",
			".dsep-onboard-text{margin:6px 0 0}",
			".dsep-onboard-note{color:var(--dsw-alias-label-tertiary)}",
			".dsep-onboard-modes{margin:6px 0 0;padding:0;list-style:none;display:grid;gap:2px}",
			".dsep-onboard-mode{display:flex;align-items:flex-start;gap:8px;padding:4px 6px;border-radius:var(--dsw-radius-md,6px)}",
			".dsep-onboard-mode[data-active=\"true\"]{background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-onboard-icon{flex:none;display:block;width:16px;height:16px;margin-top:1px;color:var(--dsw-alias-label-primary)}",
			".dsep-onboard-desc{flex:1;min-width:0}",
			".dsep-onboard-tag{display:inline-block;margin-left:6px;padding:0 6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;",
			"font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}",
			".dsep-onboard-foot{display:flex;justify-content:flex-end;margin-top:10px}",
			".dsep-onboard-ok{height:26px;padding:0 12px;border:0;border-radius:999px;outline:none;background:" + PRIMARY_FILL + ";color:" + PRIMARY_LABEL + ";",
			"font:inherit;font-size:12px;font-weight:500;line-height:1;cursor:pointer}",
			".dsep-onboard-ok:hover{background:var(--dsw-alias-button-primary-hover," + PRIMARY_FILL + ")}",
			".dsep-onboard-close:focus-visible,.dsep-onboard-ok:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-drafts{position:relative;flex:none;box-sizing:border-box;align-self:center;width:calc(100% - 2 * var(--dsh-composer-side-clearance,16px));",
			"max-width:var(--dsh-composer-card-max-width,100%);margin:0 auto 4px;padding:0 8px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}",
			".dsep-drafts-head{display:flex;align-items:center;min-height:20px;padding:0 4px 2px}",
			".dsep-drafts-title{color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:500}",
			".dsep-drafts-list{display:flex;flex-direction:column;gap:2px;max-height:142px;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none}",
			".dsep-draft-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;min-width:0;padding:3px 4px;border-left:2px solid transparent;border-radius:var(--dsw-radius-sm,4px)}",
			".dsep-draft-row[data-active=\"true\"]{border-left-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-l1,var(--dsw-alias-bg-base))}",
			".dsep-draft-preview{display:flex;align-items:center;gap:7px;min-width:0}",
			".dsep-draft-index{flex:none;width:14px;color:var(--dsw-alias-label-tertiary);font-size:11px;text-align:center}",
			".dsep-draft-text{min-width:0;max-height:36px;overflow:hidden;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}",
			".dsep-draft-row[data-empty=\"true\"] .dsep-draft-text{color:var(--dsw-alias-label-tertiary);font-style:italic}",
			".dsep-draft-active{flex:none;color:var(--dsw-alias-state-business-primary);font-size:10px;white-space:nowrap}",
			".dsep-draft-actions{display:flex;align-items:center;justify-content:flex-end;gap:2px}",
			".dsep-draft-action{flex:none;min-height:26px;padding:3px 5px;border:0;border-radius:var(--dsw-radius-sm,4px);outline:none;background:transparent;",
			"color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;white-space:nowrap;cursor:pointer}",
			".dsep-draft-action:hover:not(:disabled){background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-draft-action:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-draft-action:disabled{color:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-tertiary));cursor:default}",
			"@media (max-width:560px){.dsep-drafts{padding:0 4px}.dsep-draft-row{grid-template-columns:minmax(0,1fr);gap:2px}.dsep-draft-actions{justify-content:flex-end}.dsep-draft-action{min-height:24px}}",
			".dsep-inspiration{position:relative;flex:none;box-sizing:border-box;align-self:center;",
			"width:calc(100% - 2 * var(--dsh-composer-side-clearance,16px) - 2 * " + INSPIRATION_DOCK_INSET + ");",
			"max-width:calc(var(--dsh-composer-card-max-width,100%) - 2 * " + INSPIRATION_DOCK_INSET + ");",
			"margin:0 auto calc(0px - var(--dsh-composer-stack-gap,6px) - 3px);",
			"max-height:min(40vh,360px);display:flex;flex-direction:column;padding:10px 10px calc(10px + 3px);",
			"border:.5px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));border-bottom:none;border-radius:" + INSPIRATION_RADIUS + " " + INSPIRATION_RADIUS + " 0 0;",
			"background:var(--dsw-specific-menu,var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base)));",
			"color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;animation:dsep-bar-in 200ms cubic-bezier(.2,.8,.2,1) both}",
			".dsep-inspiration *{box-sizing:border-box}",
			".dsep-inspiration-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 8px 4px}",
			".dsep-inspiration-title{margin:0;font-size:12px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-inspiration-list{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none;",
			"display:grid;grid-template-columns:repeat(" + String(2) + ",minmax(0,1fr));gap:8px}",
			"@container (max-width:420px){.dsep-inspiration-list{grid-template-columns:minmax(0,1fr)}}",
			".dsep-inspiration{container-type:inline-size}",
			".dsep-inspiration-item{display:flex;align-items:flex-start;width:100%;height:100%;min-height:64px;padding:10px 12px;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);outline:none;background:var(--dsw-alias-bg-base);",
			"color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;text-align:left;overflow-wrap:anywhere;cursor:pointer;",
			"transition:background-color .12s,border-color .12s}",
			".dsep-inspiration-item:hover{background:" + HOVER_BG + ";border-color:var(--dsw-alias-border-l4,var(--dsw-alias-border-l2))}",
			".dsep-inspiration-item:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-inspiration-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0 0 4px}",
			".dsep-inspiration-note{margin:0;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-inspiration-note[data-kind=\"error\"]{color:var(--dsw-alias-state-error-primary)}",
			".dsep-inspiration-item[data-loading=\"true\"]{cursor:progress;background:" + HOVER_BG + ";border-style:dashed;animation:dsep-inspiration-pulse 1.2s ease-in-out infinite}",
			"@keyframes dsep-inspiration-pulse{0%,100%{opacity:.55}50%{opacity:1}}",
			".dsep-ask{display:flex;justify-content:center;padding:6px calc(var(--dsh-composer-side-clearance,16px) + 16px) 10px}",
			".dsep-ask-card{width:100%;max-width:var(--dsh-chat-content-width,100%);max-height:min(60vh,520px);display:flex;flex-direction:column;",
			"box-sizing:border-box;overflow:hidden;outline:none;border-radius:var(--dsw-radius-xl,16px);background:var(--dsw-specific-input-major,var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base)));box-shadow:var(--dsw-elevation-panel,var(--dsw-shadow-lv3,0 4px 14px rgba(0,0,0,.18)));",
			"color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px}",
			".dsep-ask-card *{box-sizing:border-box}",
			".dsep-ask-head{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:16px 16px 8px 20px}",
			".dsep-ask-title{margin:0;font-size:15px;font-weight:500;line-height:22px}",
			".dsep-ask-close{flex:none;display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:999px;outline:none;",
			"background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}",
			".dsep-ask-close:hover{background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-ask-close-icon{display:block}",
			".dsep-ask-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px;padding:0 20px 4px}",
			".dsep-ask-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-ask-original{flex:none;max-height:110px;overflow-y:auto;margin-top:-8px;padding:8px 12px;white-space:pre-wrap;overflow-wrap:anywhere;",
			"font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);",
			"border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);outline:none}",
			".dsep-ask-q{flex:none;display:flex;flex-direction:column;gap:6px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2)}",
			".dsep-ask-q-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
			".dsep-ask-q-text{margin:0;flex:1;min-width:0;font-weight:500;overflow-wrap:anywhere}",
			".dsep-candidate-answers{display:flex;flex-direction:column;gap:1px}",
			".dsep-candidate-answer{display:flex;align-items:flex-start;gap:8px;padding:6px 8px;border-radius:var(--dsw-radius-md);cursor:pointer;transition:background-color .12s}",
			".dsep-candidate-answer:hover{background:" + HOVER_BG + "}",
			".dsep-candidate-answer-check{flex:none;width:14px;height:14px;margin:4px 0 0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}",
			".dsep-candidate-answer-text{flex:1;min-width:0;overflow-wrap:anywhere}",
			".dsep-candidate-answer-source{flex:none;padding:0 6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;",
			"font-size:11px;line-height:18px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}",
			".dsep-ask-error{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}",
			".dsep-ask-error[data-kind=\"error\"]{color:var(--dsw-alias-state-error-primary)}",
			".dsep-ask-own{display:block;width:100%;min-height:44px;resize:vertical;padding:8px 12px;font:inherit;font-size:14px;line-height:22px;",
			"color:var(--dsw-alias-label-primary);caret-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-base);",
			"border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);outline:none}",
			".dsep-ask-own::placeholder{color:var(--dsw-alias-label-tertiary)}",
			".dsep-ask-own:focus{border-color:var(--dsw-alias-state-business-primary)}",
			".dsep-ask-foot{flex:none;display:flex;justify-content:flex-end;gap:8px;padding:10px 16px 14px}",
			".dsep-ask-btn{height:30px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;outline:none;",
			"background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:1;cursor:pointer;transition:background-color .15s,color .15s}",
			".dsep-ask-skip:hover{background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-ask-submit{border-color:transparent;background:" + PRIMARY_FILL + ";color:" + PRIMARY_LABEL + ";font-weight:500}",
			".dsep-ask-submit:hover{background:var(--dsw-alias-button-primary-hover," + PRIMARY_FILL + ")}",
			".dsep-ask-close:focus-visible,.dsep-ask-btn:focus-visible,.dsep-completion:focus-visible,.dsep-inspiration-more:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-ask-original:focus-visible,.dsep-candidate-answer-check:focus-visible,.dsep-ask-card:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}",
			".dsep-ask-card:focus-visible{outline-offset:-2px}",
			".dsep-completion,.dsep-inspiration-more{flex:none;display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 10px 0 8px;box-sizing:border-box;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:999px;outline:none;background:transparent;",
			"color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;transition:background-color .15s}",
			".dsep-completion:hover:not(:disabled),.dsep-inspiration-more:hover:not(:disabled){background:" + HOVER_BG + "}",
			".dsep-completion:disabled,.dsep-inspiration-more:disabled{cursor:progress}",
			".dsep-sparkle-glyph{width:16px;height:16px;flex:none;display:block;overflow:visible}",
			".dsep-sparkle-star,.dsep-sparkle-rays{transform-origin:8px 8px}",
			".dsep-sparkle-glyph[data-pop=\"true\"] .dsep-sparkle-star{animation:dsep-sparkle-pop " + SPARKLE_POP + "}",
			".dsep-sparkle-glyph[data-pop=\"true\"] .dsep-sparkle-rays{animation:dsep-sparkle-burst " + SPARKLE_POP + "}",
			".dsep-completion[data-busy=\"true\"] .dsep-sparkle-glyph,.dsep-inspiration-more[data-busy=\"true\"] .dsep-sparkle-glyph{animation:dsep-icon-spin .8s linear infinite}",
			"@keyframes dsep-icon-spin{to{transform:rotate(360deg)}}",
			"@keyframes dsep-pen-write{0%{transform:translate(-4.5px,.6px)}18%{transform:translate(-3.5px,0)}36%{transform:translate(-2.3px,.6px)}",
			"54%{transform:translate(-1.2px,.1px)}72%,86%{transform:translate(0,0)}100%{transform:translate(-4.5px,.6px)}}",
			"@keyframes dsep-ink-draw{0%{stroke-dashoffset:1;opacity:1}72%{stroke-dashoffset:0;opacity:1}86%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}",
			"@keyframes dsep-bolt-strike{0%{opacity:.35;transform:scale(.9)}6%{opacity:1;transform:scale(1.18)}",
			"12%{opacity:.3;transform:scale(1)}18%{opacity:1;transform:scale(1.1)}40%{opacity:1;transform:scale(1)}100%{opacity:.35;transform:scale(.9)}}",
			"@keyframes dsep-slide-in{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}",
			"@keyframes dsep-bar-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}",
			"@keyframes dsep-bar-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(6px)}}",
			"@keyframes dsep-sparkle-pop{0%{transform:scale(.6)}45%{transform:scale(1.3)}100%{transform:scale(1)}}",
			"@keyframes dsep-sparkle-burst{0%{opacity:0;transform:scale(.4)}45%{opacity:1;transform:scale(1.35)}100%{opacity:1;transform:scale(1)}}",
			"@media (prefers-reduced-motion: reduce){",
			".dsep-icon,.dsep-slide,.dsep-slide-thumb,.dsep-slide-seg,.dsep-btn,.dsep-send,.dsep-revert,.dsep-retry,.dsep-iterate,.dsep-apply,.dsep-bar,.dsep-bar-retry,.dsep-candidate-answer,.dsep-ask-btn,.dsep-completion,.dsep-inspiration-more,.dsep-onboard,",
			".dsep-root,.dsep-rays,.dsep-ray,.dsep-inspiration,.dsep-inspiration-item,.dsep-inspiration-item[data-loading=\"true\"],",
			".dsep-sidebar-sparkle,.dsep-sparkle-glyph,.dsep-sparkle-star,.dsep-sparkle-rays,.dsep-glyph-pen,.dsep-glyph-ink{animation:none!important;transition-duration:.01ms!important}",
			"}"
		].join("\n");
		//#endregion
		//#region src/client/use-session-state.ts
		/** Force a re-render whenever this session's store entry changes. */
		function useSessionState(sessionId) {
			const [version, setVersion] = react.default.useState(0);
			react.default.useLayoutEffect(() => {
				if (sessionId === void 0) return void 0;
				return subscribe$2(sessionId, () => {
					setVersion((v) => v + 1);
				});
			}, [sessionId]);
			return version;
		}
		//#endregion
		//#region src/client/composer-button.ts
		/** The composer toolbar star and its draft/refinement actions. */
		/** Read the live draft, preferring the injected hook and falling back to a snapshot prop. */
		function readDraft(props) {
			if (typeof props.useInput === "function") {
				const value = props.useInput((state) => {
					const s = state;
					return s !== null && s !== void 0 && typeof s.draft === "string" ? s.draft : "";
				});
				if (typeof value === "string") return value;
			}
			const fallback = props.input !== void 0 ? props.input.draft : void 0;
			return typeof fallback === "string" ? fallback : "";
		}
		/** Stable empty list: a selector must not return a fresh array on every read. */
		const NO_ATTACHMENTS = Object.freeze([]);
		/** Read the composer's ordered attachment ids (empty on hosts whose input state has none). */
		function readAttachmentIds(props) {
			if (typeof props.useInput !== "function") return NO_ATTACHMENTS;
			const value = props.useInput((state) => {
				const ids = state?.attachmentIds;
				return Array.isArray(ids) ? ids : NO_ATTACHMENTS;
			});
			return Array.isArray(value) ? value : NO_ATTACHMENTS;
		}
		/**
		* The Inspiration rays the star wears on an empty composer, one arm per corner (styles.ts shows a short
		* dash of each as a ray, or a long one as an arm of the X while the prompts are open).
		*/
		function InspirationRays() {
			const { centre, tips, strokeWidth } = INSPIRATION_RAYS;
			return react.default.createElement("svg", {
				className: "dsep-rays",
				viewBox: "0 0 16 16",
				"aria-hidden": "true",
				focusable: "false"
			}, ...tips.map(([x, y], index) => react.default.createElement("path", {
				key: index,
				className: "dsep-ray",
				d: "M" + String(centre) + " " + String(centre) + "L" + String(x) + " " + String(y),
				fill: "none",
				stroke: "currentColor",
				strokeWidth: String(strokeWidth),
				strokeLinecap: "round"
			})));
		}
		/** Without the lifecycle hook nothing is known, and the host decides (it refuses an empty session). */
		const ACTIVITY_UNKNOWN = Object.freeze({
			running: false,
			blank: false
		});
		/** Placement of a pending submission that becomes the next turn (not one queued behind or steering a running turn). */
		const SUBMISSION_IN_TRANSCRIPT = "transcript";
		/**
		* A sent message the host accepted but whose turn has not been observed yet. The composer clears on
		* acceptance while `running` arrives later on a separate status stream; without this the star would
		* show the empty-composer (inspiration) state for that gap after every send (user bug report).
		*/
		function hasSubmissionInFlight(state) {
			const pending = state?.pendingSubmissions;
			return Array.isArray(pending) && pending.some((item) => item?.placement === SUBMISSION_IN_TRANSCRIPT);
		}
		/** Read the agent's activity from the injected session hook (primitive selectors, so no new object per read). */
		function readActivity(props) {
			if (typeof props.useSession !== "function") return ACTIVITY_UNKNOWN;
			const running = props.useSession((state) => state?.running === true);
			const sending = props.useSession(hasSubmissionInFlight);
			const blank = props.useSession((state) => state?.blank === true);
			return {
				running: running === true || sending === true,
				blank: blank === true
			};
		}
		/**
		* Composer actions: the star rewrites, the plane rewrites and submits an ordinary message,
		* and either cancels while busy. While the composer
		* still holds the refined text it renders as the Revert | Retry capsule instead.
		*
		* On an empty composer a click opens the inspiration prompts instead (inspiration.ts), and a click
		* while they are open closes them. The mode glyph then wears the Inspiration rays, and while the
		* prompts are open it fades out and the rays close into an X (user decision). If the agent
		* has not finished a reply, the star opens an explanation instead of asking for prompts.
		*/
		function ImproveButton(props) {
			const t = props.t;
			const sessionId = props.sessionId;
			useSessionState(sessionId);
			const modeState = useModeState();
			const slide = useModeSlide();
			const draft = readDraft(props);
			const attachmentIds = readAttachmentIds(props);
			const rawRevision = props.useInput?.((input) => input?.draftRev);
			const revision = typeof rawRevision === "number" ? rawRevision : void 0;
			const inputPhase = props.useInput?.((input) => input?.phase) ?? props.input?.phase;
			const hasNoReferences = props.useInput?.((input) => {
				const occurrences = input?.occurrences;
				return Array.isArray(occurrences) && occurrences.length === 0;
			}) === true;
			const frozen = inputPhase === "adjudicating" || inputPhase === "submitting" || inputPhase === "sending";
			const split = splitCommand(draft);
			const commandOnly = split.command !== "" && split.body === "";
			const blocked = split.body === "";
			const state = sessionId !== void 0 ? storeFor(sessionId) : null;
			const busy = state !== null && state.phase === "busy";
			const activity = readActivity(props);
			const inspirationMode = !busy && draft.trim() === "";
			const actions = props.inputActions ?? null;
			const pending = state?.phase === "pending";
			const conflict = pending && !draftMatches(state.baseline, draft, revision, attachmentIds, actions);
			react.default.useLayoutEffect(() => {
				if (state === null) return void 0;
				state.actions = actions;
				state.attachmentIds = attachmentIds;
				state.serialize = props.serializeAttachments ?? null;
				return () => {
					if (state.actions !== actions) return;
					state.actions = null;
					state.attachmentIds = NO_ATTACHMENTS;
					state.serialize = null;
				};
			}, [
				state,
				actions,
				attachmentIds,
				props.serializeAttachments
			]);
			const written = react.default.useRef(null);
			const canSend = modeState.refineAndSend && inputPhase === "plain" && hasNoReferences && isPlainMessage(draft) && revision !== void 0 && typeof actions?.captureInsertion === "function" && typeof actions.submit === "function";
			react.default.useLayoutEffect(() => () => {
				written.current = null;
				if (state?.sendIntent != null && state.baseline?.owner?.deref() === actions && state.ask === null && shouldRevokeSendIntentOnUnmount(sessionId)) state.sendIntent.eligible = false;
			}, [
				state,
				actions,
				sessionId
			]);
			react.default.useLayoutEffect(() => {
				if (state === null || sessionId === void 0 || actions === null) return;
				const navigationRevision = refineNavigationRevision(sessionId);
				const applied = written.current;
				written.current = null;
				if (applied !== null && applied.navigationRevision === navigationRevision && canSend && state.phase === "done" && state.actions === actions && applied.draft.owner?.deref() === actions && draftMatches(applied.draft, draft, revision, attachmentIds, actions) && actions.captureInsertion?.().draftRev === revision) actions.submit?.();
				const intent = state.sendIntent;
				if (intent !== null && (!canSend || state.baseline?.owner?.deref() !== actions || !draftMatches(state.baseline, draft, revision, attachmentIds, actions))) intent.eligible = false;
				if (!pending || conflict || frozen) return;
				const enhanced = state.enhanced;
				const shouldSend = intent?.eligible === true && isPlainMessage(enhanced);
				if (applyRefine(sessionId, draft, revision, actions) && shouldSend && navigationRevision !== void 0) {
					const writtenRevision = actions.captureInsertion?.().draftRev;
					if (writtenRevision !== void 0) written.current = {
						draft: draftBaseline(enhanced, writtenRevision, attachmentIds, actions),
						navigationRevision
					};
				}
			}, [
				state,
				sessionId,
				actions,
				pending,
				conflict,
				frozen,
				draft,
				revision,
				attachmentIds,
				canSend
			]);
			const noReplyYet = activity.blank || activity.running;
			const isDisabled = pending || !busy && (actions === null || !inspirationMode && blocked);
			const sendDisabled = !modeState.refineAndSend || !busy && (pending || !canSend);
			const onSend = () => {
				if (sendDisabled || sessionId === void 0 || state === null || actions === null || revision === void 0) return;
				if (state.phase === "busy") {
					cancelRefine(sessionId, t);
					return;
				}
				if (busy || actions?.captureInsertion?.().draftRev !== revision) return;
				dismissOnboarding();
				const baseline = draftBaseline(draft, revision, attachmentIds, actions);
				runImprove(sessionId, draft, baseline, t, { sendIntent: { eligible: true } });
			};
			const onClick = react.default.useCallback((event) => {
				if (event !== void 0 && slide.endsSlide(event)) return;
				if (isDisabled) return;
				dismissOnboarding();
				if (sessionId === void 0 || actions === null) return;
				if (storeFor(sessionId).phase === "busy") {
					cancelRefine(sessionId, t);
					return;
				}
				if (busy) return;
				if (draft.trim() === "") {
					clickInspiration(sessionId, t, noReplyYet);
					return;
				}
				runImprove(sessionId, draft, draftBaseline(draft, revision, attachmentIds, actions), t);
			}, [
				sessionId,
				actions,
				draft,
				revision,
				attachmentIds,
				t,
				slide.endsSlide,
				isDisabled,
				busy,
				noReplyYet
			]);
			const inspirationOpen = state !== null && state.inspiration.open;
			react.default.useEffect(() => {
				if (sessionId !== void 0) closeOnEdit(sessionId, draft);
			}, [
				sessionId,
				draft,
				inspirationOpen
			]);
			react.default.useEffect(() => {
				if (sessionId !== void 0) doubtInspiration(sessionId);
			}, [sessionId]);
			react.default.useEffect(() => {
				if (sessionId !== void 0 && !noReplyYet && storeFor(sessionId).inspiration.waitingForReply) dismissInspiration(sessionId);
			}, [sessionId, noReplyYet]);
			const draftNow = react.default.useRef(draft);
			draftNow.current = draft;
			const auto = modeState.autoInspiration && !activity.blank;
			react.default.useEffect(() => {
				if (sessionId === void 0 || !auto || activity.running) return;
				autoInspiration(sessionId, () => draftNow.current, t);
			}, [
				sessionId,
				auto,
				activity.running,
				t
			]);
			react.default.useEffect(() => {
				if (sessionId !== void 0 && activity.running) retireInspiration(sessionId);
			}, [sessionId, activity.running]);
			const action = busy ? t("buttonTitleBusy") : inspirationMode ? inspirationOpen ? t("inspirationCloseTitle") : noReplyYet ? t("inspirationWaitTitle") : t("inspirationTitle") : commandOnly ? t("commandOnlyTitle") : split.command !== "" ? t("buttonTitleCommand") : t("buttonTitle");
			const title = modeState.switchable ? action + "\n" + t("starDragHint") : action;
			const refined = state !== null && !busy && (state.phase === "done" && state.enhanced !== "" && draft === state.enhanced || sessionId !== void 0 && failedIterate(sessionId) && draft === state.backup);
			const starSwitchable = modeState.switchable && !refined && !pending;
			react.default.useEffect(() => {
				if (starSwitchable) claimOnboarding();
			}, [starSwitchable]);
			const onRevert = react.default.useCallback(() => {
				if (sessionId === void 0) return;
				revertRefine(sessionId, actions);
			}, [sessionId, actions]);
			const onRetry = react.default.useCallback(() => {
				if (sessionId === void 0 || actions === null) return;
				retryRefine(sessionId, t, draftBaseline(draft, revision, attachmentIds, actions));
			}, [
				sessionId,
				actions,
				draft,
				revision,
				attachmentIds,
				t
			]);
			const onIterate = react.default.useCallback(() => {
				if (sessionId === void 0 || actions === null) return;
				iterateRefine(sessionId, draftBaseline(draft, revision, attachmentIds, actions), t);
			}, [
				sessionId,
				actions,
				draft,
				revision,
				attachmentIds,
				t
			]);
			const rootRef = react.default.useRef(null);
			const { refineShortcut, refineAndSendShortcut, revertShortcut, retryShortcut, iterateShortcut } = modeState;
			useComposerShortcut(onClick, refineShortcut, !refined && !isDisabled, rootRef);
			useComposerShortcut(onSend, refineAndSendShortcut, !refined && !sendDisabled && refineAndSendShortcut !== refineShortcut, rootRef);
			const resultActionsVisible = refined && !conflict;
			useComposerShortcut(onRevert, revertShortcut, resultActionsVisible, rootRef);
			useComposerShortcut(onRetry, retryShortcut, resultActionsVisible && retryShortcut !== revertShortcut, rootRef);
			useComposerShortcut(onIterate, iterateShortcut, resultActionsVisible && iterateShortcut !== revertShortcut && iterateShortcut !== retryShortcut, rootRef);
			if (conflict && sessionId !== void 0) return react.default.createElement("div", {
				className: "dsep-root",
				role: "group",
				"aria-label": t("pendingResult")
			}, capsuleButton("dsep-apply", "apply", t("applyResultHint"), t("applyResult"), () => {
				if (actions !== null && !frozen) applyRefine(sessionId, draft, revision, actions, true);
			}, actions === null || frozen), react.default.createElement("span", {
				className: "dsep-divider",
				"aria-hidden": "true"
			}), capsuleButton("dsep-revert", "close", t("discardResultHint"), t("discardResult"), () => {
				if (storeFor(sessionId).phase === "pending") clear(sessionId);
			}));
			if (refined) return react.default.createElement("div", {
				ref: rootRef,
				className: "dsep-root",
				"data-refined": "true",
				role: "group"
			}, capsuleButton("dsep-revert", "revert", t("revertTitle"), t("revert"), onRevert), react.default.createElement("span", {
				className: "dsep-divider",
				"aria-hidden": "true"
			}), capsuleButton("dsep-retry", "retry", t("retryTitle"), t("retry"), onRetry), react.default.createElement("span", {
				className: "dsep-divider",
				"aria-hidden": "true"
			}), capsuleButton("dsep-iterate", "iterate", t("iterateTitle"), t("iterate"), onIterate));
			return react.default.createElement("div", {
				ref: rootRef,
				className: "dsep-root",
				"data-busy": busy ? "true" : "false",
				"data-mode": modeState.mode,
				"data-split": modeState.refineAndSend ? "true" : void 0,
				"data-send-busy": busy && state?.sendIntent?.eligible === true ? "true" : void 0,
				"data-inspiration": inspirationMode && !isDisabled ? inspirationOpen ? "open" : noReplyYet ? void 0 : "ready" : void 0,
				"data-armed": !inspirationMode && !isDisabled ? "true" : void 0,
				...slide.handlers,
				onPointerDown: (event) => {
					const target = event.target;
					if (!busy && !target?.closest?.(".dsep-send")) slide.handlers.onPointerDown(event);
				}
			}, react.default.createElement("button", {
				type: "button",
				className: "dsep-btn",
				onMouseDown: keepComposerFocus,
				disabled: isDisabled,
				"aria-label": busy ? t("buttonTitleBusy") : inspirationMode ? t("inspirationAria") : t("buttonAria"),
				"aria-expanded": inspirationMode ? inspirationOpen : void 0,
				"data-mode": modeState.mode,
				title,
				onClick
			}, ModeIcon("dsep-icon", modeState.mode), InspirationRays()), modeState.refineAndSend ? react.default.createElement("button", {
				type: "button",
				className: "dsep-send",
				onMouseDown: keepComposerFocus,
				disabled: sendDisabled,
				"aria-label": t(busy ? "buttonTitleBusy" : "buttonSend"),
				title: t("buttonSend"),
				onClick: onSend
			}, SendIcon()) : null, slide.bar !== null ? SlideBar({
				view: slide.bar,
				t
			}) : null);
		}
		//#endregion
		//#region src/client/status-views.ts
		/** Passive session indicators: the sidebar row and the composer's result bubble. */
		/** Read-only activity for one sidebar row, even when its composer is not mounted. */
		function SidebarRefineActivity({ sessionId, t }) {
			const listen = react.default.useCallback((listener) => subscribe$2(sessionId, listener), [sessionId]);
			const snapshot = react.default.useCallback(() => refineActivity(sessionId), [sessionId]);
			const activity = react.default.useSyncExternalStore(listen, snapshot, snapshot);
			if (activity === null) return null;
			if (activity === "unread") return react.default.createElement("span", {
				className: "dsep-sidebar-activity",
				"data-activity": activity
			}, ModeIcon("dsep-sidebar-unread", "standard"));
			const running = activity === "running";
			const label = t(running ? "sidebarRefineRunning" : "sidebarRefineWaiting");
			const glyph = ModeIcon(running ? "dsep-sidebar-sparkle" : "dsep-sidebar-waiting", "standard");
			return react.default.createElement("span", {
				className: "dsep-sidebar-activity",
				"data-activity": activity,
				role: "img",
				"aria-label": label,
				title: label
			}, glyph);
		}
		/** Token use as `input(cached) - output`, e.g. `1200(3400) - 560`, in plain integers. */
		function tokenReport(usage) {
			return String(usage.input) + "(" + String(usage.cached) + ") - " + String(usage.output);
		}
		const EFFORT_FALLBACK_COPY = {
			"unsupported-override": "effortUnsupported",
			"unsupported-session": "effortSessionUnsupported",
			"capabilities-unavailable": "effortCapabilitiesUnavailable"
		};
		function reasoningText(report, t) {
			if (report === void 0) return "";
			const requested = effortLabel(report.requested, t);
			const effective = effortLabel(report.effective, t);
			const value = report.requested === report.effective ? effective : requested + " → " + effective;
			const reason = report.fallback !== void 0 ? " (" + t(EFFORT_FALLBACK_COPY[report.fallback]) + ")" : "";
			return " · " + t("settingsEffort") + " " + value + reason;
		}
		/** Human-readable certificate: "保真 12/12 · 1.4x · 2.1s · tokens 1200(3400) - 560". */
		function certificate(meta, t) {
			const parts = [];
			if (meta.anchors.total > 0) parts.push(t("fidelity") + " " + String(meta.anchors.kept) + "/" + String(meta.anchors.total));
			parts.push(meta.ratioLabel);
			parts.push((Math.round(meta.elapsedMs / 100) / 10).toFixed(1) + "s");
			if (meta.contextUsed !== "none") parts.push(t("contextTag"));
			if (meta.questions !== void 0 && meta.questions.answered > 0) parts.push(t("answeredTag") + " " + String(meta.questions.answered) + "/" + String(meta.questions.asked));
			if (meta.usage !== void 0) parts.push(t("tokens") + " " + tokenReport(meta.usage));
			return parts.join(" · ");
		}
		/** Exit duration of the status bubble; must match `dsep-bar-out` in styles.ts. */
		const BUBBLE_EXIT_MS = 160;
		/** How long a success bubble stays before it hides. */
		const BUBBLE_DONE_MS = 8e3;
		/** How long a failure bubble stays before the session returns to idle. */
		const BUBBLE_ERROR_MS = 12e3;
		function sameBubble(a, b) {
			return a === b || a !== null && b !== null && a.kind === b.kind && a.text === b.text;
		}
		function bubbleFor(state, phase, hidden, t) {
			if (state === null || hidden) return null;
			if (phase === "pending") return {
				kind: "pending",
				text: t("pendingStatus") + reasoningText(state.meta?.reasoning, t)
			};
			if (phase !== "done" && phase !== "error") return null;
			if (phase === "error") return {
				kind: "error",
				text: state.error !== null ? state.error : t("err_UNKNOWN")
			};
			const meta = state.meta;
			const note = meta !== null && meta.note !== "" ? t("preserved") + " " + meta.note : "";
			return {
				kind: "done",
				text: t("done") + (meta !== null ? reasoningText(meta.reasoning, t) + " · " + certificate(meta, t) : "") + (note !== "" ? " · " + note : "")
			};
		}
		/**
		* Status bar, rendered above the composer card. Reads the store directly,
		* so it needs no slot props beyond the session id.
		*/
		function StatusBar(props) {
			const { sessionId, t } = props;
			useSessionState(sessionId);
			const state = sessionId !== void 0 ? storeFor(sessionId) : null;
			const phase = state !== null ? state.phase : "idle";
			const token = state !== null ? [
				state.enhanced.length,
				state.error ?? "",
				state.meta !== null ? state.meta.elapsedMs : 0
			].join(":") : "";
			const [hiddenToken, setHiddenToken] = react.default.useState(null);
			react.default.useEffect(() => {
				if (sessionId === void 0) return void 0;
				if (phase !== "done" && phase !== "error") return void 0;
				const ms = phase === "done" ? BUBBLE_DONE_MS : BUBBLE_ERROR_MS;
				const timer = window.setTimeout(() => {
					if (phase === "done") setHiddenToken(token);
					else expireFailure(sessionId);
				}, ms);
				return () => {
					window.clearTimeout(timer);
				};
			}, [
				sessionId,
				phase,
				token
			]);
			const claim = react.default.useRef({
				sessionId,
				token: {}
			});
			if (claim.current.sessionId !== sessionId) claim.current = {
				sessionId,
				token: {}
			};
			const self = claim.current.token;
			const claimable = state !== null && phase === "done" && state.doneBubbleOwner === null;
			react.default.useEffect(() => {
				if (claimable && state !== null) state.doneBubbleOwner = self;
			}, [
				claimable,
				state,
				self
			]);
			const doneHidden = hiddenToken === token || state !== null && state.doneBubbleOwner !== null && state.doneBubbleOwner !== self;
			const bubble = bubbleFor(state, phase, phase === "done" && doneHidden, t);
			const [shown, setShown] = react.default.useState(null);
			const [leaving, setLeaving] = react.default.useState(null);
			if (!sameBubble(bubble, shown)) {
				setLeaving(bubble === null ? shown : null);
				setShown(bubble);
			}
			react.default.useEffect(() => {
				if (leaving === null) return void 0;
				const timer = window.setTimeout(() => {
					setLeaving(null);
				}, BUBBLE_EXIT_MS);
				return () => {
					window.clearTimeout(timer);
				};
			}, [leaving]);
			const onRetry = react.default.useCallback((event) => {
				event.stopPropagation();
				if (sessionId === void 0) return;
				const current = storeFor(sessionId);
				if (current.phase !== "error" || current.actions === null) return;
				retryRefine(sessionId, t);
			}, [sessionId, t]);
			const visible = bubble ?? leaving;
			if (visible === null) return null;
			const canRetry = visible.kind === "error" && state !== null && splitCommand(state.backup).body !== "";
			return react.default.createElement("div", {
				className: "dsep-bar",
				"data-kind": visible.kind,
				"data-state": bubble === null ? "leaving" : "entering"
			}, react.default.createElement("span", {
				className: "dsep-bar-text",
				title: visible.kind !== "error" ? visible.text : void 0,
				role: visible.kind === "pending" ? "status" : void 0
			}, visible.text), canRetry ? capsuleButton("dsep-bar-retry", "retry", t("retryFailedTitle"), t("retry"), onRetry) : null);
		}
		//#endregion
		//#region src/client/inspiration-panel.ts
		/** Inspiration prompts in the conversation dock. */
		/**
		* The More inspiration button at the foot of the prompts panel: the only control that asks for more
		* (user decision). Its glyph pops on every click and turns while the new row is on its way.
		*/
		function MoreInspirationButton(props) {
			const { busy, t } = props;
			const [pops, setPops] = react.default.useState(0);
			return react.default.createElement("button", {
				type: "button",
				className: "dsep-inspiration-more",
				"aria-label": t("inspirationMoreTitle"),
				title: t("inspirationMoreTitle"),
				"data-busy": busy ? "true" : "false",
				disabled: busy,
				onMouseDown: keepComposerFocus,
				onClick: () => {
					setPops((count) => count + 1);
					props.onClick();
				}
			}, SparkleGlyph(pops), react.default.createElement("span", { className: "dsep-sparkle-label" }, t("inspirationMore")));
		}
		/**
		* The inspiration prompts panel, in the composer above its card (the dock slot), spanning its
		* width, so it pushes the transcript up rather than covering it. Prompts appear as cards, two per
		* row; the More inspiration button at its foot adds another row below. A card writes its sentence into the
		* composer and closes the panel. Closing keeps the prompts.
		*/
		function InspirationPopover(props) {
			const { sessionId, t } = props;
			useSessionState(sessionId);
			const titleId = react.default.useId();
			if (sessionId === void 0) return null;
			const state = storeFor(sessionId);
			const inspiration = state.inspiration;
			if (!inspiration.open) return null;
			const loading = inspiration.generating;
			const note = inspiration.error !== null && !inspiration.waitingForReply ? react.default.createElement("p", {
				className: "dsep-inspiration-note",
				"data-kind": "error",
				role: "alert"
			}, inspiration.error) : react.default.createElement("p", {
				className: "dsep-inspiration-note",
				role: "status"
			}, t(inspiration.waitingForReply ? "inspirationWaitTitle" : loading ? "inspirationLoading" : "inspirationMoreHint"));
			const footer = react.default.createElement("div", { className: "dsep-inspiration-foot" }, note, inspiration.waitingForReply ? null : react.default.createElement(MoreInspirationButton, {
				busy: inspiration.controller !== null,
				t,
				onClick: () => {
					requestMoreInspiration(sessionId, t);
				}
			}));
			return react.default.createElement("div", {
				className: "dsep-inspiration",
				role: "dialog",
				"aria-labelledby": titleId,
				"aria-busy": loading,
				onClick: keepInOverlay
			}, react.default.createElement("div", { className: "dsep-inspiration-head" }, react.default.createElement("p", {
				id: titleId,
				className: "dsep-inspiration-title"
			}, t("inspirationTitleHead")), react.default.createElement("button", {
				type: "button",
				className: "dsep-onboard-close",
				"aria-label": t("inspirationClose"),
				title: t("inspirationClose"),
				onMouseDown: keepComposerFocus,
				onClick: () => {
					dismissInspiration(sessionId);
				}
			}, StrokeIcon("dsep-onboard-close-icon", "close"))), react.default.createElement("ul", { className: "dsep-inspiration-list" }, ...(inspiration.current && !inspiration.waitingForReply ? inspiration.prompts : []).map((text) => react.default.createElement("li", { key: text }, react.default.createElement("button", {
				type: "button",
				className: "dsep-inspiration-item",
				onMouseDown: keepComposerFocus,
				onClick: () => {
					pickInspiration(sessionId, text, state.actions);
				}
			}, text))), ...loading ? Array.from({ length: 2 }, (_unused, index) => react.default.createElement("li", {
				key: "loading-" + String(index),
				"aria-hidden": "true"
			}, react.default.createElement("div", {
				className: "dsep-inspiration-item",
				"data-loading": "true"
			}))) : []), footer);
		}
		//#endregion
		//#region src/client/drafts.ts
		const STORAGE_PREFIX = "dsh-easy-prompt.drafts.v1:";
		const states = /* @__PURE__ */ new Map();
		const listeners = /* @__PURE__ */ new Map();
		let nextId = 0;
		function newId() {
			nextId += 1;
			return Date.now().toString(36) + "-" + nextId.toString(36);
		}
		function blankItem() {
			return {
				id: newId(),
				snapshot: {
					text: "",
					references: []
				}
			};
		}
		function copySnapshot(snapshot) {
			return {
				text: snapshot.text,
				references: snapshot.references.map((reference) => ({ ...reference })),
				...snapshot.command === void 0 ? {} : { command: { token: snapshot.command.token } }
			};
		}
		function validSnapshot(value) {
			if (value === null || typeof value !== "object") return void 0;
			const record = value;
			if (typeof record.text !== "string" || !Array.isArray(record.references)) return void 0;
			const references = [];
			for (const item of record.references) {
				if (item === null || typeof item !== "object") return void 0;
				const reference = item;
				if (typeof reference.source !== "string" || typeof reference.ref !== "string" || typeof reference.offset !== "number" || !Number.isInteger(reference.offset) || reference.offset < 0 || typeof reference.length !== "number" || !Number.isInteger(reference.length) || reference.length <= 0 || typeof reference.label !== "string" || typeof reference.clipboardText !== "string" || reference.length !== reference.clipboardText.length || record.text.slice(reference.offset, reference.offset + reference.length) !== reference.clipboardText) return void 0;
				if (reference.appearance !== void 0 && reference.appearance !== "session" && reference.appearance !== "file" && reference.appearance !== "folder") return void 0;
				if (reference.invalid !== void 0 && typeof reference.invalid !== "boolean") return void 0;
				references.push({
					source: reference.source,
					ref: reference.ref,
					offset: reference.offset,
					length: reference.length,
					label: reference.label,
					clipboardText: reference.clipboardText,
					...reference.appearance === void 0 ? {} : { appearance: reference.appearance },
					...reference.invalid === void 0 ? {} : { invalid: reference.invalid }
				});
			}
			references.sort((a, b) => a.offset - b.offset);
			let previousEnd = 0;
			for (const reference of references) {
				if (reference.offset < previousEnd) return void 0;
				previousEnd = reference.offset + reference.length;
			}
			const rawCommand = record.command;
			if (rawCommand === void 0) return {
				text: record.text,
				references
			};
			if (rawCommand === null || typeof rawCommand !== "object") return void 0;
			const token = rawCommand.token;
			const spelling = typeof token === "string" ? token.trimEnd() : "";
			if (!/^\/\S/u.test(spelling) || !record.text.startsWith(spelling) || references.some((reference) => reference.offset < spelling.length)) return void 0;
			return {
				text: record.text,
				references,
				command: { token }
			};
		}
		function isBlank(item) {
			return item.snapshot.text === "" && item.snapshot.references.length === 0 && item.snapshot.command === void 0;
		}
		function normalize(state) {
			const items = [...state.items];
			while (items.length < 2) items.push(blankItem());
			if (!isBlank(items[items.length - 1])) items.push(blankItem());
			return {
				items,
				activeId: items.some((item) => item.id === state.activeId) ? state.activeId : items[0].id,
				pendingSend: state.pendingSend
			};
		}
		function parseState(value) {
			if (value === null || typeof value !== "object") return void 0;
			const record = value;
			if (!Array.isArray(record.items) || typeof record.activeId !== "string") return void 0;
			const ids = /* @__PURE__ */ new Set();
			const items = [];
			for (const candidate of record.items) {
				if (candidate === null || typeof candidate !== "object") return void 0;
				const item = candidate;
				if (typeof item.id !== "string" || item.id === "" || ids.has(item.id)) return void 0;
				const snapshot = validSnapshot(item.snapshot);
				if (snapshot === void 0) return void 0;
				ids.add(item.id);
				items.push({
					id: item.id,
					snapshot
				});
			}
			if (!ids.has(record.activeId)) return void 0;
			return normalize({
				items,
				activeId: record.activeId,
				pendingSend: null
			});
		}
		function readStored(sessionId) {
			try {
				if (typeof window === "undefined") return void 0;
				const value = window.localStorage.getItem(STORAGE_PREFIX + encodeURIComponent(sessionId));
				return value === null ? void 0 : parseState(JSON.parse(value));
			} catch {
				return;
			}
		}
		function persist(sessionId, state) {
			try {
				if (typeof window === "undefined") return;
				window.localStorage.setItem(STORAGE_PREFIX + encodeURIComponent(sessionId), JSON.stringify({
					items: state.items,
					activeId: state.activeId
				}));
			} catch {}
		}
		function publish(sessionId, state) {
			const normalized = normalize(state);
			states.set(sessionId, normalized);
			persist(sessionId, normalized);
			for (const listener of listeners.get(sessionId) ?? []) try {
				listener();
			} catch {}
		}
		function draftListFor(sessionId) {
			let state = states.get(sessionId);
			if (state === void 0) {
				state = readStored(sessionId) ?? normalize({
					items: [blankItem(), blankItem()],
					activeId: "",
					pendingSend: null
				});
				state = {
					...state,
					activeId: state.items.some((item) => item.id === state.activeId) ? state.activeId : state.items[0].id
				};
				states.set(sessionId, state);
			}
			return state;
		}
		function subscribeDraftList(sessionId, listener) {
			let set = listeners.get(sessionId);
			if (set === void 0) {
				set = /* @__PURE__ */ new Set();
				listeners.set(sessionId, set);
			}
			set.add(listener);
			return () => {
				if (set.delete(listener) && set.size === 0) listeners.delete(sessionId);
			};
		}
		function saveActiveDraft(sessionId, snapshot) {
			const state = draftListFor(sessionId);
			const active = state.items.find((item) => item.id === state.activeId);
			if (active !== void 0 && JSON.stringify(active.snapshot) === JSON.stringify(snapshot)) return;
			const items = state.items.map((item) => item.id === state.activeId ? {
				...item,
				snapshot: copySnapshot(snapshot)
			} : item);
			publish(sessionId, {
				...state,
				items
			});
		}
		function prepareDraftSelection(sessionId, id, current) {
			saveActiveDraft(sessionId, current);
			const state = draftListFor(sessionId);
			const selected = state.items.find((item) => item.id === id);
			if (selected === void 0 || id === state.activeId) return void 0;
			return copySnapshot(selected.snapshot);
		}
		function activateDraft(sessionId, id) {
			const state = draftListFor(sessionId);
			if (!state.items.some((item) => item.id === id)) return false;
			if (state.activeId !== id) publish(sessionId, {
				...state,
				activeId: id
			});
			return true;
		}
		function insertDraftSnapshot(sessionId, id) {
			const item = draftListFor(sessionId).items.find((candidate) => candidate.id === id);
			if (item === void 0 || item.snapshot.text === "") return void 0;
			return copySnapshot(item.snapshot);
		}
		function prepareDraftRemoval(sessionId, id) {
			const state = draftListFor(sessionId);
			if (state.pendingSend?.draftId === id) return void 0;
			const index = state.items.findIndex((item) => item.id === id);
			if (index < 0) return void 0;
			const removedActive = state.activeId === id;
			let items = state.items.filter((item) => item.id !== id);
			if (items.length < 2) items = [...items, blankItem()];
			if (!items.some(isBlank)) items.push(blankItem());
			const activeId = removedActive ? items[Math.min(index, items.length - 1)]?.id ?? items[0].id : state.activeId;
			const next = items.find((item) => item.id === activeId);
			return {
				source: state,
				next: {
					...state,
					items,
					activeId,
					pendingSend: null
				},
				...removedActive ? { nextSnapshot: copySnapshot(next.snapshot) } : {}
			};
		}
		function commitDraftRemoval(sessionId, plan) {
			if (draftListFor(sessionId) !== plan.source) return false;
			publish(sessionId, plan.next);
			return true;
		}
		function prepareDraftSend(sessionId, id, current) {
			if (draftListFor(sessionId).pendingSend !== null) return void 0;
			saveActiveDraft(sessionId, current);
			const item = draftListFor(sessionId).items.find((candidate) => candidate.id === id);
			if (item === void 0 || item.snapshot.text.trim() === "") return void 0;
			return copySnapshot(item.snapshot);
		}
		function beginDraftSend(sessionId, id, expected) {
			const state = draftListFor(sessionId);
			if (state.pendingSend !== null) return false;
			const item = state.items.find((candidate) => candidate.id === id);
			if (item === void 0 || item.snapshot.text.trim() === "" || JSON.stringify(item.snapshot) !== JSON.stringify(expected)) return false;
			publish(sessionId, {
				...state,
				activeId: id,
				pendingSend: {
					draftId: id,
					sawBusy: false
				}
			});
			return true;
		}
		function cancelDraftSend(sessionId, id) {
			const state = draftListFor(sessionId);
			if (state.pendingSend?.draftId === id) publish(sessionId, {
				...state,
				pendingSend: null
			});
		}
		function markDraftSendBusy(sessionId, id) {
			const state = draftListFor(sessionId);
			const pending = state.pendingSend;
			if (pending?.draftId === id && !pending.sawBusy) publish(sessionId, {
				...state,
				pendingSend: {
					...pending,
					sawBusy: true
				}
			});
		}
		function observeDraftSend(sessionId, phase, draft) {
			const state = draftListFor(sessionId);
			const pending = state.pendingSend;
			if (pending === null) return void 0;
			if (phase === "adjudicating" || phase === "submitting" || phase === "sending") {
				if (!pending.sawBusy) publish(sessionId, {
					...state,
					pendingSend: {
						...pending,
						sawBusy: true
					}
				});
				return;
			}
			if (phase !== "plain" && phase !== "claimed") return void 0;
			if (!pending.sawBusy) return void 0;
			if (!(draft === "")) {
				publish(sessionId, {
					...state,
					pendingSend: null
				});
				return { accepted: false };
			}
			let items = state.items.filter((item) => item.id !== pending.draftId);
			if (items.length < 2) items = [...items, blankItem()];
			if (!items.some(isBlank)) items.push(blankItem());
			const activeId = state.activeId === pending.draftId ? items.find((item) => item.snapshot.text.trim() !== "")?.id ?? items[0].id : state.activeId;
			const next = items.find((item) => item.id === activeId);
			publish(sessionId, {
				...state,
				items,
				activeId,
				pendingSend: null
			});
			return {
				accepted: true,
				nextSnapshot: copySnapshot(next.snapshot)
			};
		}
		//#endregion
		//#region src/client/draft-list.ts
		/** Multiple per-session prompt previews with one DSH-native editor. */
		const EMPTY_ARRAY = Object.freeze([]);
		const EMPTY_LIST = Object.freeze({
			items: [],
			activeId: "",
			pendingSend: null
		});
		function readOccurrence(value) {
			if (value === null || typeof value !== "object") return void 0;
			const item = value;
			if (typeof item.source !== "string" || typeof item.ref !== "string" || typeof item.offset !== "number" || typeof item.length !== "number" || typeof item.label !== "string" || typeof item.clipboardText !== "string") return void 0;
			const appearance = item.appearance;
			if (appearance !== void 0 && appearance !== "session" && appearance !== "file" && appearance !== "folder") return void 0;
			return {
				source: item.source,
				ref: item.ref,
				offset: item.offset,
				length: item.length,
				label: item.label,
				clipboardText: item.clipboardText,
				...appearance === void 0 ? {} : { appearance },
				...item.invalid === true ? { invalid: true } : {}
			};
		}
		function snapshotOf(draft, occurrences, claim) {
			const references = Array.isArray(occurrences) ? occurrences.map(readOccurrence).filter((reference) => reference !== void 0).sort((a, b) => a.offset - b.offset) : [];
			const token = claim?.token;
			const snapshot = {
				text: draft,
				references,
				...typeof token === "string" && token !== "" ? { command: { token } } : {}
			};
			return planReferenceInsertion(draft, references) === void 0 ? {
				...snapshot,
				references: []
			} : snapshot;
		}
		function planReferenceInsertion(text, source) {
			const references = [...source].sort((a, b) => a.offset - b.offset);
			let previousEnd = 0;
			for (const reference of references) {
				if (!Number.isInteger(reference.offset) || !Number.isInteger(reference.length) || reference.offset < previousEnd || reference.length <= 0 || reference.offset + reference.length > text.length || reference.length !== reference.clipboardText.length || text.slice(reference.offset, reference.offset + reference.length) !== reference.clipboardText) return void 0;
				previousEnd = reference.offset + reference.length;
			}
			const paddingOffsets = references.filter((reference) => text.slice(reference.offset + reference.length, reference.offset + reference.length + 1) !== " ").map((reference) => reference.offset + reference.length);
			let seedText = text;
			for (const offset of [...paddingOffsets].sort((a, b) => b - a)) seedText = seedText.slice(0, offset) + " " + seedText.slice(offset);
			return {
				references,
				seedText,
				paddingOffsets,
				seedOffset: (reference) => reference.offset + paddingOffsets.filter((offset) => offset <= reference.offset).length,
				needsPadding: (reference) => paddingOffsets.includes(reference.offset + reference.length)
			};
		}
		function canRestoreSnapshot(snapshot, actions, input, triggers, restoreCommand, requireDraftWriter = true) {
			if (requireDraftWriter && input === void 0 && typeof actions?.setDraft !== "function") return false;
			if (snapshot.references.length > 0 && input === void 0) return false;
			if (restoreCommand && snapshot.command !== void 0 && (input === void 0 || triggers === void 0)) return false;
			const plan = planReferenceInsertion(snapshot.text, snapshot.references);
			return plan !== void 0 && (plan.paddingOffsets.length === 0 || typeof actions?.insertText === "function");
		}
		function useDraftListVersion(sessionId) {
			const [, setVersion] = react.default.useState(0);
			react.default.useLayoutEffect(() => {
				if (sessionId === void 0) return void 0;
				return subscribeDraftList(sessionId, () => {
					setVersion((version) => version + 1);
				});
			}, [sessionId]);
		}
		function setNativeDraft(actions, input, text) {
			if (input !== void 0) input.setDraft(text);
			else actions?.setDraft?.(text);
		}
		/** Restore structured references through the public session input verbs. */
		function restoreSnapshot(sessionId, activeId, snapshot, actions, input, triggers, t, abortPrevious, restoreCommand, notifyFailure = true) {
			if (!canRestoreSnapshot(snapshot, actions, input, triggers, restoreCommand)) return false;
			const plan = planReferenceInsertion(snapshot.text, snapshot.references);
			setNativeDraft(actions, input, plan.seedText);
			if (input !== void 0) for (const reference of [...plan.references].reverse()) {
				const start = plan.seedOffset(reference);
				const current = input.state.getSnapshot();
				if (!input.insertReference(reference, {
					start,
					end: start + reference.length,
					draftRev: current.draftRev
				})) {
					input.setDraft(snapshot.text);
					if (notifyFailure) input.notify("error", t("draftRestoreFailed"));
					return false;
				}
				if (plan.needsPadding(reference)) {
					const afterInsert = input.state.getSnapshot();
					if (actions?.insertText?.("", {
						start: start + 1,
						end: start + 2,
						draftRev: afterInsert.draftRev
					}) !== true) {
						input.setDraft(snapshot.text);
						if (notifyFailure) input.notify("error", t("draftRestoreFailed"));
						return false;
					}
				}
			}
			if (restoreCommand && snapshot.command !== void 0 && input !== void 0) {
				if (triggers === void 0) return false;
				const token = snapshot.command.token.trimEnd();
				const expectedRevision = input.state.getSnapshot().draftRev;
				const controller = abortPrevious();
				triggers.resolveClaim(token, controller.signal).then((claim) => {
					if (controller.signal.aborted || draftListFor(sessionId).activeId !== activeId) return;
					const current = input.state.getSnapshot();
					if (claim === void 0 || current.draftRev !== expectedRevision || current.phase !== "plain" || !input.beginCommand(claim, {
						start: 0,
						end: token.length,
						draftRev: expectedRevision
					})) input.notify("error", t("draftRestoreFailed"));
				}).catch(() => {
					if (!controller.signal.aborted) input.notify("error", t("draftRestoreFailed"));
				});
			}
			input?.focus();
			return true;
		}
		function actionButton(label, title, disabled, onClick) {
			return react.default.createElement("button", {
				type: "button",
				className: "dsep-draft-action",
				disabled,
				title,
				"aria-label": label,
				onMouseDown: (event) => {
					event.preventDefault();
				},
				onClick
			}, label);
		}
		function DraftListPanel(props) {
			const { multiDraftsEnabled } = useModeState();
			return multiDraftsEnabled ? react.default.createElement(EnabledDraftListPanel, props) : null;
		}
		function EnabledDraftListPanel(props) {
			const { sessionId, useInput, inputActions, sessionInput, inputTriggers, t } = props;
			const liveDraft = typeof useInput === "function" ? useInput((state) => typeof state?.draft === "string" ? state.draft : "") : "";
			const phase = typeof useInput === "function" ? useInput((state) => state?.phase) : void 0;
			const attachments = typeof useInput === "function" ? useInput((state) => {
				const ids = state?.attachmentIds;
				return Array.isArray(ids) ? ids : EMPTY_ARRAY;
			}) : EMPTY_ARRAY;
			const occurrences = typeof useInput === "function" ? useInput((state) => {
				const values = state?.occurrences;
				return Array.isArray(values) ? values : EMPTY_ARRAY;
			}) : EMPTY_ARRAY;
			const claim = typeof useInput === "function" ? useInput((state) => state?.claim) : void 0;
			useDraftListVersion(sessionId);
			const restoreController = react.default.useRef(null);
			const abortPrevious = react.default.useCallback(() => {
				restoreController.current?.abort();
				const controller = new AbortController();
				restoreController.current = controller;
				return controller;
			}, []);
			react.default.useLayoutEffect(() => () => {
				restoreController.current?.abort();
			}, [sessionId]);
			const state = sessionId === void 0 ? EMPTY_LIST : draftListFor(sessionId);
			const hasPendingSend = state.pendingSend !== null;
			const pendingSnapshot = hasPendingSend ? state.items.find((item) => item.id === state.pendingSend?.draftId)?.snapshot : void 0;
			const draft = hasPendingSend ? pendingSnapshot?.text ?? "" : liveDraft;
			const liveSnapshot = snapshotOf(draft, occurrences, claim);
			const storedActive = state.items.find((item) => item.id === state.activeId)?.snapshot;
			const retainedCommand = !hasPendingSend && liveSnapshot.command === void 0 && storedActive?.command !== void 0 && draft.startsWith(storedActive.command.token) ? storedActive.command : void 0;
			const retainedReferences = !hasPendingSend && liveSnapshot.references.length === 0 && storedActive !== void 0 && storedActive.references.length > 0 && draft === storedActive.text ? storedActive.references : void 0;
			const current = hasPendingSend && pendingSnapshot !== void 0 ? pendingSnapshot : {
				...liveSnapshot,
				references: retainedReferences ?? liveSnapshot.references,
				...retainedCommand === void 0 ? {} : { command: retainedCommand }
			};
			const attachmentsPresent = attachments.length > 0;
			const phaseCanReplace = phase === "plain" || phase === "claimed";
			const restoreTransition = (target, prior, restoreCommand, targetActiveId = state.activeId) => {
				if (!canRestoreSnapshot(target, inputActions, sessionInput, inputTriggers, restoreCommand)) {
					sessionInput?.notify("error", t("draftRestoreFailed"));
					return false;
				}
				if (restoreSnapshot(sessionId, targetActiveId, target, inputActions, sessionInput, inputTriggers, t, abortPrevious, restoreCommand)) return true;
				restoreSnapshot(sessionId, state.activeId, prior, inputActions, sessionInput, inputTriggers, t, abortPrevious, true, false);
				return false;
			};
			react.default.useLayoutEffect(() => {
				if (sessionId === void 0 || typeof useInput !== "function") return;
				const settlement = observeDraftSend(sessionId, phase ?? "", liveDraft);
				if (settlement?.accepted === true && settlement.nextSnapshot !== void 0) {
					const activeId = draftListFor(sessionId).activeId;
					const canRestore = canRestoreSnapshot(settlement.nextSnapshot, inputActions, sessionInput, inputTriggers, true);
					if (!(canRestore && restoreSnapshot(sessionId, activeId, settlement.nextSnapshot, inputActions, sessionInput, inputTriggers, t, abortPrevious, true))) {
						if (!canRestore) sessionInput?.notify("error", t("draftRestoreFailed"));
						setNativeDraft(inputActions, sessionInput, settlement.nextSnapshot.text);
					}
					return;
				}
				if (draftListFor(sessionId).pendingSend !== null) return;
				saveActiveDraft(sessionId, current);
			}, [
				sessionId,
				useInput,
				phase,
				draft,
				liveDraft,
				occurrences,
				claim,
				inputActions,
				sessionInput,
				inputTriggers,
				t,
				abortPrevious
			]);
			if (sessionId === void 0 || typeof useInput !== "function") return null;
			const load = (id) => {
				if (!phaseCanReplace || attachmentsPresent || id === state.activeId) return;
				const target = state.items.find((item) => item.id === id);
				if (target === void 0 || !canRestoreSnapshot(target.snapshot, inputActions, sessionInput, inputTriggers, true)) return;
				const snapshot = prepareDraftSelection(sessionId, id, current);
				if (snapshot === void 0 || !restoreTransition(snapshot, current, true, id)) return;
				if (!activateDraft(sessionId, id)) restoreSnapshot(sessionId, state.activeId, current, inputActions, sessionInput, inputTriggers, t, abortPrevious, true, false);
			};
			const insert = (id) => {
				if (phase !== "plain" || typeof inputActions?.captureInsertion !== "function" || typeof inputActions.insertText !== "function") return;
				const snapshot = insertDraftSnapshot(sessionId, id);
				if (snapshot === void 0 || !canRestoreSnapshot(snapshot, inputActions, sessionInput, void 0, false, false)) return;
				const plan = planReferenceInsertion(snapshot.text, snapshot.references);
				const span = inputActions.captureInsertion();
				if (!inputActions.insertText(plan.seedText, span)) return;
				if (plan.references.length === 0 || sessionInput === void 0) return;
				for (const reference of [...plan.references].reverse()) {
					const start = span.start + plan.seedOffset(reference);
					const now = sessionInput.state.getSnapshot();
					if (!sessionInput.insertReference(reference, {
						start,
						end: start + reference.length,
						draftRev: now.draftRev
					})) {
						sessionInput.notify("error", t("draftRestoreFailed"));
						return;
					}
					if (plan.needsPadding(reference)) {
						const afterInsert = sessionInput.state.getSnapshot();
						if (!inputActions.insertText("", {
							start: start + 1,
							end: start + 2,
							draftRev: afterInsert.draftRev
						})) {
							sessionInput.notify("error", t("draftRestoreFailed"));
							return;
						}
					}
				}
			};
			const send = (id) => {
				if (!phaseCanReplace || attachmentsPresent) return;
				const snapshot = prepareDraftSend(sessionId, id, current);
				if (snapshot === void 0) return;
				if (!restoreTransition(snapshot, current, false)) return;
				if (!beginDraftSend(sessionId, id, snapshot)) {
					restoreSnapshot(sessionId, state.activeId, current, inputActions, sessionInput, inputTriggers, t, abortPrevious, true, false);
					return;
				}
				const submit = () => {
					if (sessionInput !== void 0) sessionInput.submit("queue", "click");
					else inputActions?.submit?.();
					const afterSubmit = sessionInput?.state.getSnapshot();
					if (afterSubmit !== void 0) {
						if (afterSubmit.phase === "adjudicating" || afterSubmit.phase === "submitting" || afterSubmit.phase === "sending") markDraftSendBusy(sessionId, id);
						else cancelDraftSend(sessionId, id);
					}
				};
				if (snapshot.command !== void 0) {
					if (sessionInput === void 0 || inputTriggers === void 0) {
						cancelDraftSend(sessionId, id);
						return;
					}
					const controller = abortPrevious();
					const expected = sessionInput.state.getSnapshot();
					const token = snapshot.command.token.trimEnd();
					if (expected.phase === "claimed" && expected.claim?.token.trimEnd() === token) {
						submit();
						return;
					}
					if (expected.phase !== "plain") {
						cancelDraftSend(sessionId, id);
						return;
					}
					inputTriggers.resolveClaim(token, controller.signal).then((resolved) => {
						const latest = sessionInput.state.getSnapshot();
						const pending = draftListFor(sessionId).pendingSend;
						if (controller.signal.aborted) {
							cancelDraftSend(sessionId, id);
							return;
						}
						if (pending?.draftId !== id || draftListFor(sessionId).activeId !== id || latest.draft !== snapshot.text || latest.draftRev !== expected.draftRev || latest.phase !== "plain") {
							cancelDraftSend(sessionId, id);
							return;
						}
						if (resolved === void 0 || !sessionInput.beginCommand(resolved, {
							start: 0,
							end: token.length,
							draftRev: expected.draftRev
						})) {
							cancelDraftSend(sessionId, id);
							sessionInput.notify("error", t("draftRestoreFailed"));
							return;
						}
						submit();
					}).catch(() => {
						cancelDraftSend(sessionId, id);
						if (!controller.signal.aborted) sessionInput.notify("error", t("draftRestoreFailed"));
					});
					return;
				}
				submit();
			};
			const remove = (id) => {
				if (!phaseCanReplace || attachmentsPresent && id === state.activeId) return;
				const plan = prepareDraftRemoval(sessionId, id);
				if (plan === void 0) return;
				if (plan.nextSnapshot !== void 0 && !restoreTransition(plan.nextSnapshot, current, true, plan.next.activeId)) return;
				if (!commitDraftRemoval(sessionId, plan) && plan.nextSnapshot !== void 0) restoreSnapshot(sessionId, state.activeId, current, inputActions, sessionInput, inputTriggers, t, abortPrevious, true, false);
			};
			return react.default.createElement("section", {
				className: "dsep-drafts",
				"aria-label": t("draftListTitle")
			}, react.default.createElement("div", { className: "dsep-drafts-head" }, react.default.createElement("span", { className: "dsep-drafts-title" }, t("draftListTitle"))), react.default.createElement("ul", { className: "dsep-drafts-list" }, ...state.items.map((item, index) => {
				const active = item.id === state.activeId;
				const empty = item.snapshot.text.trim() === "";
				const title = empty ? t("draftEmpty") : item.snapshot.text;
				const busy = !phaseCanReplace || state.pendingSend !== null;
				const canLoad = !active && !busy && !attachmentsPresent && canRestoreSnapshot(item.snapshot, inputActions, sessionInput, inputTriggers, true);
				const canInsert = !empty && phase === "plain" && state.pendingSend === null && typeof inputActions?.captureInsertion === "function" && typeof inputActions.insertText === "function" && (item.snapshot.references.length === 0 || sessionInput !== void 0);
				const canSend = !empty && !busy && !attachmentsPresent && (item.snapshot.command === void 0 || sessionInput !== void 0 && inputTriggers !== void 0) && canRestoreSnapshot(item.snapshot, inputActions, sessionInput, inputTriggers, false) && (typeof sessionInput?.submit === "function" || typeof inputActions?.submit === "function");
				const activeIndex = active ? index : -1;
				const replacement = active ? state.items[activeIndex + 1] ?? state.items[activeIndex - 1] : void 0;
				const canDelete = !busy && !(attachmentsPresent && active) && state.items.length > 1 && (!active || replacement !== void 0 && canRestoreSnapshot(replacement.snapshot, inputActions, sessionInput, inputTriggers, true));
				return react.default.createElement("li", {
					key: item.id,
					className: "dsep-draft-row",
					"data-active": active ? "true" : "false",
					"data-empty": empty ? "true" : "false"
				}, react.default.createElement("div", { className: "dsep-draft-preview" }, react.default.createElement("span", { className: "dsep-draft-index" }, String(index + 1)), react.default.createElement("span", {
					className: "dsep-draft-text",
					title
				}, title), active ? react.default.createElement("span", { className: "dsep-draft-active" }, t("draftActive")) : null), react.default.createElement("div", { className: "dsep-draft-actions" }, actionButton(t("draftLoad"), t("draftLoad"), !canLoad, () => {
					load(item.id);
				}), actionButton(t("draftInsert"), t("draftInsert"), !canInsert, () => {
					insert(item.id);
				}), actionButton(t("draftSend"), t("draftSend"), !canSend, () => {
					send(item.id);
				}), actionButton(t("draftDelete"), t("draftDelete"), !canDelete, () => {
					remove(item.id);
				})));
			})));
		}
		//#endregion
		//#region src/client/follow-up.ts
		/**
		* The follow-up panel: while a refine waits for answers it takes the composer seat (a
		* `conversation.composer` chain entry), shows the draft being refined, and lets the user
		* answer each question with Completion candidate answers, their own words, or both.
		*
		* Everything it shows lives in the session store (see `AskRun`); the panel only renders it
		* and forwards the user's actions to the refine flow.
		*
		* @module dsh-easy-prompt/client/follow-up
		*/
		/** Locale key of each candidate answer source's tag; an answer from an unknown source shows no tag. */
		const SOURCE_TAG_KEY = Object.freeze({
			web: "sourceWeb",
			conversation: "sourceConversation",
			proposal: "sourceProposal"
		});
		/** The Completion button of one question; busy (and disabled) while its request runs. */
		function CompletionButton(props) {
			const { busy, t } = props;
			const [pops, setPops] = react.default.useState(0);
			const onClick = () => {
				setPops((count) => count + 1);
				props.onClick();
			};
			return react.default.createElement("button", {
				type: "button",
				className: "dsep-completion",
				"aria-label": t("completionAria"),
				title: t("completionAria"),
				"data-busy": busy ? "true" : "false",
				disabled: busy,
				onClick
			}, SparkleGlyph(pops), react.default.createElement("span", { className: "dsep-sparkle-label" }, t("completion")));
		}
		/** One candidate answer as a checkbox; ticking it adds its text to the question's answer. */
		function CandidateAnswerOption(sessionId, question, candidateAnswer, t) {
			const tagKey = Object.hasOwn(SOURCE_TAG_KEY, candidateAnswer.source) ? SOURCE_TAG_KEY[candidateAnswer.source] : void 0;
			return react.default.createElement("label", {
				key: candidateAnswer.id,
				className: "dsep-candidate-answer"
			}, react.default.createElement("input", {
				type: "checkbox",
				className: "dsep-candidate-answer-check",
				checked: question.selected.has(candidateAnswer.id),
				onChange: () => {
					toggleCandidateAnswer(sessionId, question, candidateAnswer.id);
				}
			}), react.default.createElement("span", { className: "dsep-candidate-answer-text" }, candidateAnswer.text), tagKey !== void 0 ? react.default.createElement("span", {
				className: "dsep-candidate-answer-source",
				"data-source": candidateAnswer.source
			}, t(tagKey)) : null);
		}
		/** One question: its text, Completion button, candidate answers, last Completion note, and own words. */
		function QuestionBlock(props) {
			const { sessionId, question, t } = props;
			const textId = react.default.useId();
			const notice = question.notice;
			return react.default.createElement("div", {
				className: "dsep-ask-q",
				role: "group",
				"aria-labelledby": textId
			}, react.default.createElement("div", { className: "dsep-ask-q-head" }, react.default.createElement("p", {
				className: "dsep-ask-q-text",
				id: textId
			}, question.question), react.default.createElement(CompletionButton, {
				busy: question.pending,
				t,
				onClick: () => {
					requestCandidateAnswers(sessionId, question, t);
				}
			})), question.candidateAnswers.length > 0 ? react.default.createElement("div", { className: "dsep-candidate-answers" }, question.candidateAnswers.map((candidateAnswer) => CandidateAnswerOption(sessionId, question, candidateAnswer, t))) : null, notice !== null ? react.default.createElement("p", {
				className: "dsep-ask-error",
				"data-kind": notice.kind,
				role: notice.kind === "error" ? "alert" : "status"
			}, notice.text) : null, react.default.createElement("textarea", {
				className: "dsep-ask-own",
				rows: 2,
				placeholder: t("askOwnWords"),
				"aria-label": t("askOwnWords"),
				"aria-describedby": textId,
				value: question.custom,
				onChange: (event) => {
					setOwnWords(sessionId, question, event.target.value);
				}
			}));
		}
		/**
		* The composer-chain entry. Renders only for this plugin's interaction and only while the
		* session's open run is the one the interaction names; anything else renders nothing.
		*
		* @param props - the chain's props: `matched` is the interaction the entry's selector returned.
		*/
		function FollowUpPanel(props) {
			const { t } = props;
			const interaction = asFollowUp(props.matched);
			useSessionState(interaction?.sessionId);
			const { refineAndSend } = useModeState();
			const titleId = react.default.useId();
			const originalId = react.default.useId();
			const card = react.default.useRef(null);
			react.default.useEffect(() => {
				const node = card.current;
				if (node === null || typeof document === "undefined") return;
				const active = document.activeElement;
				if (active === null || active === document.body || active.getClientRects().length === 0) node.focus();
			}, [interaction?.key]);
			if (interaction === null) return null;
			const { sessionId } = interaction;
			const state = storeFor(sessionId);
			const run = state.ask;
			if (run === null || run.runId !== interaction.key) return null;
			const sendIntent = state.sendIntent;
			const willSend = refineAndSend && sendIntent?.eligible === true;
			return react.default.createElement("div", { className: "dsep-ask" }, react.default.createElement("section", {
				ref: card,
				className: "dsep-ask-card",
				"aria-labelledby": titleId,
				tabIndex: -1
			}, react.default.createElement("header", { className: "dsep-ask-head" }, react.default.createElement("h2", {
				className: "dsep-ask-title",
				id: titleId
			}, t("askTitle")), react.default.createElement("button", {
				type: "button",
				className: "dsep-ask-close",
				"aria-label": t("askCancel"),
				title: t("askCancel"),
				onClick: () => {
					cancelRefine(sessionId, t);
				}
			}, StrokeIcon("dsep-ask-close-icon", "close"))), react.default.createElement("div", { className: "dsep-ask-body" }, willSend ? react.default.createElement("p", { className: "dsep-ask-label" }, t("askSendHint")) : null, react.default.createElement("div", {
				className: "dsep-ask-label",
				id: originalId
			}, t("askOriginal")), react.default.createElement("div", {
				className: "dsep-ask-original",
				role: "region",
				"aria-labelledby": originalId,
				tabIndex: 0
			}, state.backup), run.questions.map((question) => react.default.createElement(QuestionBlock, {
				key: question.id,
				sessionId,
				question,
				t
			}))), react.default.createElement("footer", { className: "dsep-ask-foot" }, react.default.createElement("button", {
				type: "button",
				className: "dsep-ask-btn dsep-ask-skip",
				onClick: () => {
					skipAsk(sessionId, t);
				}
			}, t(willSend ? "askSkipSend" : "askSkip")), react.default.createElement("button", {
				type: "button",
				className: "dsep-ask-btn dsep-ask-submit",
				onClick: () => {
					submitAsk(sessionId, t);
				}
			}, t(willSend ? "askSubmitSend" : "askSubmit")))));
		}
		//#endregion
		//#region src/client/locales.ts
		const zh = {
			buttonAria: "把草稿改写为更清晰、更贴 Agent 执行的提示词",
			buttonTitle: "一键增强提示词（直接替换，可撤回）",
			buttonTitleBusy: "正在增强…点击取消",
			buttonSend: "补全并发送",
			sidebarRefineRunning: "正在增强提示词",
			sidebarRefineWaiting: "提示词增强：等待回答追问",
			buttonTitleCommand: "一键增强提示词（保留斜杠命令前缀，只改写正文）",
			commandOnlyTitle: "斜杠命令后还没有正文，无可改写内容",
			modeLight: "轻",
			modeStandard: "标准",
			modeDetailed: "详细模式",
			slideDetailed: "详细",
			slideStandard: "标准",
			slideLight: "轻量",
			modeLightHint: "轻档：只去废话、消歧义，几乎不改结构",
			modeStandardHint: "标准档：结构化重述，让 Agent 能直接执行",
			modeDetailedHint: "详细模式：写清下一步、执行注意事项和每个细节的标准，让 Agent 无需再猜",
			starDragHint: "按住或左右滑动星标，选择改写方式：详细模式 ← 标准 → 轻",
			onboardingTitle: "按住星标，滑动切换改写方式",
			onboardingDrag: "按住输入框旁的星标（或直接左右滑动），上方会弹出模式条；滑到想要的方式后松手即可，按 Esc 取消。从左到右：",
			onboardingDefault: "默认",
			onboardingSettings: "星标图标显示当前方式；也可在「插件」页的 dsh-easy-prompt 设置中切换，两处同步。可在插件配置中录制增强快捷键。",
			onboardingDismiss: "知道了",
			onboardingClose: "关闭使用提示",
			settingsModeDragHint: "提示：在输入框中按住星标并左右滑动也能选择改写方式（向左：详细模式，向右：轻），与这里的设置同步。",
			revert: "撤回",
			revertTitle: "退回上一个版本（迭代前的增强结果，或原文）",
			retry: "重试",
			retryTitle: "基于上一个版本重新生成这次增强",
			iterate: "迭代",
			iterateTitle: "按同一方式再增强一次当前结果",
			retryFailedTitle: "重新发送这次请求（沿用已回答的追问）",
			settingsMode: "改写方式",
			settingsModel: "改写所用模型",
			settingsModelConversation: "会话中的模型",
			settingsModelDedicated: "指定模型",
			settingsModelConversationHint: "使用当前会话选择的模型；会话未选时用默认模型",
			settingsModelDedicatedHint: "始终使用下面选择的模型，与会话无关",
			settingsPickModel: "模型",
			settingsChooseModel: "选择一个模型",
			settingsLoadingModels: "正在加载模型…",
			settingsUnavailableModel: "当前不可用",
			settingsPickModelRequired: "请选择一个模型后再保存",
			settingsEffort: "思考强度",
			settingsEffortDefault: "模型默认",
			settingsConversationEffort: "会话模型思考强度",
			settingsConversationEffortHint: "只影响使用会话模型的提示词增强。模型不支持固定档位时，本次会跟随会话档位或使用模型默认。",
			effort_follow: "跟随会话",
			effort_low: "低",
			effort_medium: "中",
			effort_high: "高",
			effort_xhigh: "极高",
			effort_max: "最高",
			effortUnsupported: "模型不支持所选档位",
			effortSessionUnsupported: "模型不支持会话档位",
			effortCapabilitiesUnavailable: "无法确认模型支持的档位",
			settingsCatalogError: "模型列表加载失败。",
			settingsRetry: "重试",
			settingsUnavailable: "当前环境不提供本插件的设置",
			settingsReadOnly: "设置为只读，无法在此修改",
			settingsSaveFailed: "保存未成功",
			settingsSave: "保存",
			settingsSaving: "正在保存…",
			settingsMaxQuestions: "追问数量上限",
			settingsMaxQuestionsHint: "信息不足时，最多向你追问几个问题",
			settingsLookupRounds: "会话检索轮数",
			settingsLookupRoundsHint: "改写时信息不足，最多检索和读取会话记录几轮（0–10）；0 表示关闭",
			settingsCompletionCandidateAnswers: "每次补全候选答案数",
			settingsCompletionCandidateAnswersHint: "每次点击补全，最多生成几个候选答案（1–8）",
			settingsCompletionRounds: "补全检索轮数",
			settingsCompletionRoundsHint: "每次补全最多检索几轮（0–10）；0 表示不检索，直接给出候选答案",
			settingsCompletionWeb: "补全联网搜索",
			settingsCompletionWebHint: "允许补全使用 DSH 的网络搜索生成候选答案；需要检索轮数大于 0，且 DSH 已配置网络搜索",
			settingsAutoInspiration: "自动生成灵感",
			settingsAutoInspirationHint: "Agent 每回复一次就生成 2 条灵感；回到会话且输入框为空时自动显示。每次回复多一次模型调用",
			settingsMultiDrafts: "启用多草稿",
			settingsMultiDraftsHint: "在输入框上方显示多草稿列表；关闭后列表和草稿操作会隐藏，已保存的草稿会保留。",
			settingsSidebarRefineStatus: "显示会话栏改写状态",
			settingsRefineAndSend: "启用补全并发送",
			settingsRefineAndSendHint: "关闭后，输入区只显示星标，并停用「补全并发送」快捷键。",
			settingsGroupImprove: "补全与模型",
			settingsGroupImproveHint: "选择默认补全方式与模型，并配置提交操作。",
			settingsGroupFollowup: "追问与检索",
			settingsGroupFollowupHint: "调整需要补充的信息和检索范围。",
			settingsGroupQuestions: "追问设置",
			settingsGroupCandidateAnswers: "补全设置",
			settingsGroupCandidateAnswersHint: "设置候选答案数量和检索方式。",
			settingsGroupDisplay: "灵感与显示",
			settingsGroupDisplayHint: "控制自动灵感和侧栏提示。",
			settingsShortcutConflict: "快捷键有重复。请更改或清除重复的绑定后再保存。",
			settingsShortcutRefine: "补全",
			settingsShortcutHint: "输入操作只在输入区或插件按钮聚焦时生效；请选用未被 DSH 或系统占用的组合键。",
			settingsShortcutInputGroup: "输入操作",
			settingsShortcutResultGroup: "改写结果",
			settingsShortcutResultHint: "撤回、重试和迭代只在对应结果按钮显示时生效。",
			settingsShortcutRecord: "录制",
			settingsShortcutChange: "更改",
			settingsShortcutMore: "快捷键操作",
			settingsShortcutCancel: "取消录制",
			settingsShortcutClear: "清除",
			settingsShortcutDisabled: "补全并发送已关闭",
			settingsShortcutUnset: "未设置",
			settingsShortcutWaiting: "按下组合键，按 Esc 取消。",
			settingsShortcutInvalid: "请使用 Ctrl、Alt 或 Command 加字母或数字，可同时按 Shift。",
			settingsShortcutBothShift: "左 Shift + 右 Shift",
			settingsShortcutRestore: "恢复默认",
			inspirationAria: "灵感：根据对话生成 2 条可以接着发送的提示词",
			inspirationTitle: "灵感（输入框为空时）",
			inspirationMoreTitle: "再生成 2 条灵感",
			inspirationMore: "再来 2 条灵感",
			inspirationCloseTitle: "收起灵感（内容会保留）",
			inspirationWaitTitle: "等 Agent 回复后才能生成灵感",
			inspirationTitleHead: "灵感",
			inspirationClose: "收起灵感（内容会保留）",
			inspirationLoading: "正在生成灵感…",
			inspirationMoreHint: "点一条放进输入框。",
			draftListTitle: "草稿",
			draftEmpty: "空白草稿",
			draftActive: "正在编辑",
			draftLoad: "载入",
			draftInsert: "插入",
			draftSend: "发送",
			draftDelete: "删除",
			draftRestoreFailed: "无法完整恢复草稿结构，草稿文本已保留。",
			answeredTag: "已补充",
			done: "已增强",
			pendingStatus: "增强结果待应用",
			pendingResult: "草稿或附件已变化，增强结果待应用",
			applyResult: "应用增强结果",
			applyResultHint: "用增强结果替换当前草稿",
			discardResult: "丢弃",
			discardResultHint: "丢弃增强结果并保留当前草稿",
			canceled: "已取消，原文未改动",
			fidelity: "保真",
			contextTag: "已参考会话",
			preserved: "已回灌",
			tokens: "Token",
			askTitle: "补充几个信息，让提示词更准确",
			askOriginal: "你的原文",
			askOwnWords: "用自己的话回答（可选）",
			askSkip: "跳过",
			askSubmit: "提交",
			askSkipSend: "跳过并发送",
			askSubmitSend: "提交并发送",
			askSendHint: "补全完成后将发送到当前会话。",
			askCancel: "取消这次增强",
			completion: "补全",
			completionAria: "补全：为这个问题生成几个候选答案",
			completionNoMore: "没有新的候选答案，可以再试一次",
			sourceWeb: "网络",
			sourceConversation: "会话",
			sourceProposal: "建议",
			err_EMPTY: "输入框为空",
			err_COMMAND: "斜杠命令后没有可改写的正文",
			err_TOO_LONG: "草稿过长",
			err_ATTACHMENTS: "附件还没准备好（文件可能仍在上传），请稍后再试",
			err_BAD_BODY: "请求格式错误",
			err_NO_ROUTE: "未找到可用模型：请先在设置里选默认模型",
			err_TIMEOUT: "增强超时，原文未改动",
			err_ABORTED: "已取消，原文未改动",
			err_EMPTY_OUTPUT: "模型没有返回内容，原文未改动",
			err_TOOL_CALL: "模型返回了工具调用而非提示词，原文未改动",
			err_LENGTH_EXCEEDED: "增强结果超出长度上限，已保留原文（可切「轻」档或调高上限）",
			err_UPSTREAM: "模型调用失败，原文未改动",
			err_NO_RUN: "这次改写已结束，请重新点击增强",
			err_NO_CONTEXT: "对话里还没有完整的回复，暂时无法生成灵感",
			err_UNKNOWN: "增强失败，原文未改动"
		};
		const en = {
			buttonAria: "Rewrite the draft into a sharper, agent-ready prompt",
			buttonTitle: "Improve prompt (replaces in place, undoable)",
			buttonTitleBusy: "Improving… click to cancel",
			buttonSend: "Improve and send",
			sidebarRefineRunning: "Improving prompt",
			sidebarRefineWaiting: "Prompt improvement is waiting for an answer",
			buttonTitleCommand: "Improve prompt (keeps the slash-command prefix, rewrites only the body)",
			commandOnlyTitle: "Nothing to rewrite yet — this is only a slash command",
			modeLight: "Light",
			modeStandard: "Standard",
			modeDetailed: "Detailed",
			slideDetailed: "Detailed",
			slideStandard: "Standard",
			slideLight: "Light",
			modeLightHint: "Light: remove filler and ambiguity, keep the structure",
			modeStandardHint: "Standard: restructure so an agent can execute it directly",
			modeDetailedHint: "Detailed: spell out the next steps, cautions and the standard for every detail so the agent never has to guess",
			starDragHint: "Hold or slide the star to pick the improvement method: Detailed ← Standard → Light",
			onboardingTitle: "Hold the star to switch modes",
			onboardingDrag: "Hold the star (or slide it sideways) to open the mode bar, slide to the method you want and let go. Esc cancels. Left to right:",
			onboardingDefault: "default",
			onboardingSettings: "The star's icon shows the active method. You can also change it in dsh-easy-prompt settings on the Plugins page. Record an improvement shortcut in the plugin settings.",
			onboardingDismiss: "Got it",
			onboardingClose: "Close this tip",
			settingsModeDragHint: "Tip: you can also hold the star in the composer and slide left or right to pick the method (left: Detailed, right: Light). It stays in sync with this setting.",
			revert: "Revert",
			revertTitle: "Go back one version: the improved prompt before the last Iterate, or your original draft",
			retry: "Retry",
			retryTitle: "Regenerate this improvement from the version before it",
			iterate: "Iterate",
			iterateTitle: "Improve this prompt again, with the method that made it",
			retryFailedTitle: "Send this request again (keeps your answers to the follow-up questions)",
			settingsMode: "Improvement method",
			settingsModel: "Model used to improve prompts",
			settingsModelConversation: "Conversation model",
			settingsModelDedicated: "Dedicated model",
			settingsModelConversationHint: "Uses the model selected in the conversation, or the default model if none is selected",
			settingsModelDedicatedHint: "Always uses the model chosen below, whatever the conversation uses",
			settingsPickModel: "Model",
			settingsChooseModel: "Choose a model",
			settingsLoadingModels: "Loading models…",
			settingsUnavailableModel: "unavailable",
			settingsPickModelRequired: "Choose a model before saving",
			settingsEffort: "Reasoning effort",
			settingsEffortDefault: "Model default",
			settingsConversationEffort: "Conversation model reasoning effort",
			settingsConversationEffortHint: "Applies to prompt improvements using the conversation model. If a fixed effort is unsupported, the improvement uses the session effort or the model default.",
			effort_follow: "Follow session",
			effort_low: "Low",
			effort_medium: "Medium",
			effort_high: "High",
			effort_xhigh: "Extra high",
			effort_max: "Max",
			effortUnsupported: "model does not support the selected effort",
			effortSessionUnsupported: "model does not support the session effort",
			effortCapabilitiesUnavailable: "model capabilities unavailable",
			settingsCatalogError: "Couldn't load the model list.",
			settingsRetry: "Retry",
			settingsUnavailable: "Settings for this plugin are not available here",
			settingsReadOnly: "Settings are read-only here",
			settingsSaveFailed: "Couldn't save",
			settingsSave: "Save",
			settingsSaving: "Saving…",
			settingsMaxQuestions: "Follow-up questions",
			settingsMaxQuestionsHint: "Most questions to ask you when the draft is missing information",
			settingsLookupRounds: "Session lookup rounds",
			settingsLookupRoundsHint: "Most rounds of searching and reading this session while rewriting a draft that is missing information (0–10); 0 turns it off",
			settingsCompletionCandidateAnswers: "Candidate answers per completion",
			settingsCompletionCandidateAnswersHint: "Most candidate answers generated per click (1–8)",
			settingsCompletionRounds: "Completion search rounds",
			settingsCompletionRoundsHint: "Most lookup rounds per completion (0–10); 0 generates candidate answers without searching",
			settingsCompletionWeb: "Completion web search",
			settingsCompletionWebHint: "Lets completion use DSH web search to generate candidate answers; requires search rounds above 0 and a configured DSH web search provider",
			settingsAutoInspiration: "Generate inspiration automatically",
			settingsAutoInspirationHint: "Generates 2 inspiration prompts after every agent reply and shows them when you return to a session with an empty composer. One extra model call per reply",
			settingsMultiDrafts: "Enable multiple drafts",
			settingsMultiDraftsHint: "Show the multi-draft list above the composer. Turning it off hides the list and its actions but keeps saved drafts.",
			settingsSidebarRefineStatus: "Show rewrite status in sidebar",
			settingsRefineAndSend: "Enable improve and send",
			settingsRefineAndSendHint: "Turn off to show only the star and disable the Improve and send shortcut.",
			settingsShortcut: "Keyboard shortcuts",
			settingsShortcutRefine: "Improve",
			settingsShortcutHint: "Input shortcuts work while the composer or a plugin button has focus. Choose combinations not already used by DSH or your system.",
			settingsShortcutInputGroup: "Input actions",
			settingsShortcutResultGroup: "Rewrite results",
			settingsShortcutResultHint: "Revert, Retry, and Iterate work only while their result buttons are visible.",
			settingsShortcutConflict: "These actions share a shortcut. Change or clear one binding before saving.",
			settingsShortcutRecord: "Record",
			settingsShortcutChange: "Change",
			settingsShortcutMore: "Shortcut actions",
			settingsShortcutCancel: "Cancel recording",
			settingsShortcutClear: "Clear",
			settingsShortcutDisabled: "Improve and send is turned off",
			settingsShortcutUnset: "Not set",
			settingsGroupImprove: "Improve and model",
			settingsGroupImproveHint: "Choose the default improvement style and model, and set the send action.",
			settingsGroupFollowup: "Follow-up and search",
			settingsGroupFollowupHint: "Adjust how missing information and session search are handled.",
			settingsGroupQuestions: "Follow-up questions",
			settingsGroupCandidateAnswers: "Completion settings",
			settingsGroupCandidateAnswersHint: "Set the number of candidate answers and how they are searched for.",
			settingsGroupDisplay: "Inspiration and display",
			settingsGroupDisplayHint: "Control automatic inspiration and sidebar status.",
			settingsShortcutWaiting: "Press a key combination. Esc cancels.",
			settingsShortcutInvalid: "Use Ctrl, Alt, or Command plus a letter or digit. Shift is optional.",
			settingsShortcutBothShift: "Left Shift + Right Shift",
			settingsShortcutRestore: "Restore default",
			inspirationAria: "Inspiration: generate 2 prompts to continue the conversation",
			inspirationTitle: "Inspiration (empty composer)",
			inspirationMoreTitle: "Generate 2 more inspiration prompts",
			inspirationMore: "2 more prompts",
			inspirationCloseTitle: "Hide inspiration (kept for later)",
			inspirationWaitTitle: "Inspiration is available after the agent replies",
			inspirationTitleHead: "Inspiration",
			inspirationClose: "Hide inspiration (kept for later)",
			inspirationLoading: "Generating inspiration…",
			inspirationMoreHint: "Pick one to put it in the composer.",
			draftListTitle: "Drafts",
			draftEmpty: "Blank draft",
			draftActive: "Editing",
			draftLoad: "Load",
			draftInsert: "Insert",
			draftSend: "Send",
			draftDelete: "Delete",
			draftRestoreFailed: "The draft text was kept, but its native structure could not be fully restored.",
			answeredTag: "answered",
			done: "Improved",
			pendingStatus: "Improved prompt ready to apply",
			pendingResult: "Your draft or its attachments changed. The improved prompt is ready to apply.",
			applyResult: "Apply improved prompt",
			applyResultHint: "Replace the current draft with the improved prompt",
			discardResult: "Discard",
			discardResultHint: "Discard the improved prompt and keep the current draft",
			canceled: "Cancelled — draft untouched",
			fidelity: "fidelity",
			contextTag: "context used",
			preserved: "re-appended",
			tokens: "tokens",
			askTitle: "A few details would make this prompt sharper",
			askOriginal: "Your draft",
			askOwnWords: "Answer in your own words (optional)",
			askSkip: "Skip",
			askSubmit: "Submit",
			askSkipSend: "Skip and send",
			askSubmitSend: "Submit and send",
			askSendHint: "The improved prompt will be sent to this conversation when it is ready.",
			askCancel: "Cancel this improvement",
			completion: "Complete",
			completionAria: "Complete: generate candidate answers to this question",
			completionNoMore: "No new candidate answers this time — try again",
			sourceWeb: "web",
			sourceConversation: "conversation",
			sourceProposal: "proposal",
			err_EMPTY: "The composer is empty",
			err_COMMAND: "A slash command with no body has nothing to rewrite",
			err_TOO_LONG: "Draft is too long",
			err_ATTACHMENTS: "The attachments are not ready yet (a file may still be uploading); try again shortly",
			err_BAD_BODY: "Malformed request",
			err_NO_ROUTE: "No model available — pick a default model in settings first",
			err_TIMEOUT: "Enhancement timed out — draft untouched",
			err_ABORTED: "Cancelled — draft untouched",
			err_EMPTY_OUTPUT: "The model returned nothing — draft untouched",
			err_TOOL_CALL: "The model returned a tool call instead of a prompt — draft untouched",
			err_LENGTH_EXCEEDED: "Result exceeded the length ceiling — draft kept (try Light mode or raise the ceiling)",
			err_UPSTREAM: "Model call failed — draft untouched",
			err_NO_RUN: "This refinement has ended — click improve again",
			err_NO_CONTEXT: "There is no finished reply to generate inspiration from yet",
			err_UNKNOWN: "Enhancement failed — draft untouched"
		};
		//#endregion
		//#region src/client/sidebar-navigation.ts
		/** Translate optional DSH navigation services to the session actually visible in the main area. */
		/** A selected session can stay bound behind a global panel; listen to both sources. */
		function mountSidebarNavigation(owner, session) {
			const current = session?.adapter?.current;
			if (typeof current?.getSnapshot !== "function" || typeof current.subscribe !== "function") return;
			const panel = (owner.get?.("layout"))?.panelInfo;
			if (typeof panel?.getSnapshot !== "function" || typeof panel.subscribe !== "function") return;
			owner.effect(() => {
				const sync = () => setVisibleRefineSession(panel.getSnapshot().activePanelId === null ? current.getSnapshot().key ?? null : null);
				const stopCurrent = current.subscribe(sync);
				const stopPanel = panel.subscribe(sync);
				sync();
				return () => {
					stopCurrent();
					stopPanel();
					setVisibleRefineSession(void 0);
				};
			}, "dsh-easy-prompt: sidebar unread navigation");
		}
		//#endregion
		//#region src/client/index.ts
		/**
		* dsh-easy-prompt — client half.
		*
		* Slot entries:
		* - `conversation.input.right` — the sparkle button in the composer tool row.
		* - `conversation.input.dock` — the inspiration prompts panel (empty composer), in the composer
		*   itself above its card, like the host's message queue: it takes layout space, so the transcript
		*   is pushed up rather than covered.
		* - `conversation.input.overlay` — the floating "improved · certificate" bubble, and the
		*   first-use window that explains the star's mode slide. The host pins this slot's anchor at
		*   zero height to the top edge of the composer card, so neither takes layout space (the
		*   `conversation.input.dock` row the bubble used to sit in did).
		* - `conversation.composer` (chain) — the follow-up panel, which takes the composer seat while
		*   a refine waits for answers. Only on hosts with the `uiSession` pending-interaction registry.
		* - `sidebar.session.row.trailing` — the owning session's refine activity, on hosts with a row
		*   slot.
		* - `plugins.bundle.config` — the settings section, on hosts that serve settings forms.
		*
		* Slot contract verified against @deepseek-ai/dsh-client-ui-conversation 0.1.5-rc.1:
		* a session-scoped entry receives `useInput` + `inputActions` (the standard session
		* props) plus whatever `inject` adds — here the `sessionId`.
		*
		* @module dsh-easy-prompt/client
		*/
		/** Required client services. */
		const inject = ["slots", "locale"];
		/**
		* Host primitives module the settings section renders with. Loaded through the module
		* loader's `require` at apply time (see tsdown externals), never bundled.
		*/
		const PRIMITIVES_MODULE = "@deepseek-ai/dsh-client-ui-primitives";
		/**
		* The Remote `session` namespace is its own service, `remote.session`, provided once the
		* Host mounts it. Reading `remote.session` through the `remote` service throws unless the
		* plugin injects it, and injecting it would gate the composer button on it.
		*/
		const REMOTE_SESSION_SERVICE = "remote.session";
		/** Host service that serves plugin settings forms (`@deepseek-ai/dsh-client-ui-settings`). */
		const CONFIG_FORMS_SERVICE = "configForms";
		/**
		* Host service holding the composer seat's pending interactions. Never injected: the composer
		* button must not wait for it, so the panel is mounted whenever it appears.
		*/
		const UI_SESSION_SERVICE = "uiSession";
		/** Host slots this plugin fills. */
		const SLOT = Object.freeze({
			button: "conversation.input.right",
			bar: "conversation.input.overlay",
			dock: "conversation.input.dock",
			composer: "conversation.composer",
			sidebarActivity: "sidebar.session.row.trailing",
			settings: "plugins.bundle.config"
		});
		/** Entry id of the follow-up panel in the composer chain. */
		const FOLLOW_UP_ENTRY_ID = "dsh-easy-prompt-follow-up";
		/** Entry id of the inspiration prompts popover in the overlay slot. */
		const INSPIRATION_ENTRY_ID = "dsh-easy-prompt-inspiration";
		/** Entry id of the first-use window in the overlay slot. */
		const ONBOARDING_ENTRY_ID = "dsh-easy-prompt-onboarding";
		/**
		* Precedence of the follow-up panel among a session's pending interactions (larger wins).
		* Equal to the host's ordinary question card (1; its plan review is 2), so neither outranks
		* the other and a plan review still comes first.
		*/
		const FOLLOW_UP_PRECEDENCE = 1;
		/** Order of both composer entries within their slots: just before the host's submit action. */
		const COMPOSER_ORDER = 40;
		/**
		* Register one session-scoped composer entry for the plugin's lifetime. A failed
		* registration is logged and leaves the rest of the plugin running.
		*
		* @param ctx - the plugin context that owns the registration.
		* @param slot - the slot name.
		* @param id - the entry id.
		* @param inject - extra props for the entry, per session.
		* @param render - the entry component.
		* @param label - the effect label.
		* @param logName - how the failure log names the entry.
		*/
		function registerComposerEntry(ctx, slot, id, inject, render, label, logName) {
			registerSlotEntry(ctx, {
				name: slot,
				id,
				order: COMPOSER_ORDER,
				locale: PLUGIN_ID,
				inject
			}, render, label, logName);
		}
		/**
		* Register one slot entry while `ctx` lives. A failed registration is logged and leaves the
		* rest of the plugin running.
		*
		* @param ctx - the context that owns the registration.
		* @param options - the entry's registration options; `name` is the slot.
		* @param render - the entry component.
		* @param label - the effect label.
		* @param logName - how the failure log names the entry.
		*/
		function registerSlotEntry(ctx, options, render, label, logName) {
			ctx.effect(() => {
				try {
					return ctx.slots.inject(options.name, function* () {
						yield ctx.slots.register(options, render);
					});
				} catch (error) {
					console.error("[dsh-easy-prompt] " + logName + " slot registration failed", error);
					return () => {};
				}
			}, "dsh-easy-prompt: " + label);
		}
		/**
		* Make the follow-up panel available while `ctx` lives: register the pending-interaction
		* domain the panel is published through, and the composer-chain entry that renders it.
		* Without the registry (older hosts) nothing happens, and refines ask no questions.
		*
		* @param ctx - context that owns the registrations (disposed with the `uiSession` service).
		* @param uiSession - the host's Session UI service, if provided.
		* @param t - localized copy lookup.
		*/
		function mountFollowUp(ctx, uiSession, t) {
			if (typeof uiSession?.registerPendingInteraction !== "function") return;
			let publish;
			try {
				publish = uiSession.registerPendingInteraction(() => FOLLOW_UP_PRECEDENCE);
			} catch (error) {
				console.error("[dsh-easy-prompt] follow-up registration failed; refines ask no questions", error);
				return;
			}
			ctx.effect(() => providePublisher(publish), "dsh-easy-prompt: follow-up questions");
			registerSlotEntry(ctx, {
				name: SLOT.composer,
				id: FOLLOW_UP_ENTRY_ID,
				locale: PLUGIN_ID,
				select: ({ pendingInteraction }) => asFollowUp(pendingInteraction)
			}, (slotProps) => react.default.createElement(FollowUpPanel, Object.assign({}, slotProps, { t })), "follow-up panel", "follow-up panel");
		}
		function loadPrimitives() {
			const mod = hostModule(PRIMITIVES_MODULE);
			return mod !== void 0 && typeof mod.SettingsFormModel === "function" && typeof mod.SettingsForm === "function" && typeof mod.SegmentedControl === "function" && typeof mod.Switch === "function" && typeof mod.settingsTextField === "function" && typeof mod.settingsNumberField === "function" ? mod : void 0;
		}
		/** Resolve session services through the scope the composer already owns. */
		function inputBridge(ctx, sessionId) {
			const scoped = (ctx.get?.("sessions"))?.scope(sessionId);
			if (scoped === void 0) return {};
			const sessionInput = (ctx.get?.("conversation"))?.input?.for(scoped);
			const inputTriggers = (ctx.get?.("inputTriggers"))?.sessionOf(scoped);
			return {
				...sessionInput === void 0 ? {} : { sessionInput },
				...inputTriggers === void 0 ? {} : { inputTriggers }
			};
		}
		/**
		* Attach the client half.
		*
		* @param ctx - client context carrying `slots` and `locale`.
		*/
		function apply(ctx) {
			let t = (key) => en[key] !== void 0 ? en[key] : key;
			ctx.effect(() => {
				if (typeof document === "undefined") return void 0;
				document.querySelectorAll("style[data-plugin=\"" + PLUGIN_ID + "\"]").forEach((node) => {
					node.remove();
				});
				const style = document.createElement("style");
				style.dataset.plugin = PLUGIN_ID;
				style.textContent = css;
				document.head.appendChild(style);
				return () => {
					style.remove();
				};
			}, "dsh-easy-prompt: styles");
			if (ctx.locale !== void 0) {
				ctx.effect(() => ctx.locale.register(PLUGIN_ID, {
					zh,
					en
				}), "dsh-easy-prompt: locale");
				try {
					t = ctx.locale.bind(PLUGIN_ID);
				} catch (error) {
					console.error("[dsh-easy-prompt] locale bind failed; using the built-in English copy", error);
				}
			} else console.error("[dsh-easy-prompt] no locale service; using the built-in English copy");
			if (ctx.slots === void 0) {
				console.error("[dsh-easy-prompt] no slots service; composer entries not registered");
				return;
			}
			const serializeAttachments = async (ids) => {
				const conversation = ctx.get?.("conversation");
				if (typeof conversation?.serializeDraftAttachments !== "function") return [];
				return (await conversation.serializeDraftAttachments(ids)).attachments ?? [];
			};
			registerComposerEntry(ctx, SLOT.button, "dsh-easy-prompt-button", (sessionId) => ({
				sessionId,
				serializeAttachments
			}), (slotProps) => react.default.createElement(ImproveButton, Object.assign({}, slotProps, { t })), "composer button", "button");
			registerComposerEntry(ctx, SLOT.bar, "dsh-easy-prompt-bar", (sessionId) => ({ sessionId }), (slotProps) => {
				const sessionId = typeof slotProps?.sessionId === "string" ? slotProps.sessionId : void 0;
				return react.default.createElement(StatusBar, {
					key: sessionId,
					sessionId,
					t
				});
			}, "status bar", "status bar");
			registerSlotEntry(ctx, {
				name: SLOT.dock,
				id: "dsh-easy-prompt-drafts",
				order: 35,
				locale: PLUGIN_ID,
				inject: (sessionId) => ({
					sessionId,
					...inputBridge(ctx, sessionId)
				})
			}, (slotProps) => react.default.createElement(DraftListPanel, Object.assign({}, slotProps, { t })), "draft list", "draft list");
			registerComposerEntry(ctx, SLOT.dock, INSPIRATION_ENTRY_ID, (sessionId) => ({ sessionId }), (slotProps) => react.default.createElement(InspirationPopover, {
				sessionId: slotProps !== void 0 && typeof slotProps.sessionId === "string" ? slotProps.sessionId : void 0,
				t
			}), "inspiration prompts", "inspiration prompts");
			registerSlotEntry(ctx, {
				name: SLOT.sidebarActivity,
				id: "dsh-easy-prompt-sidebar-activity",
				locale: PLUGIN_ID
			}, ({ sessionId }) => typeof sessionId === "string" && sessionId !== "" ? react.default.createElement(SidebarRefineActivity, {
				sessionId,
				t
			}) : null, "sidebar refine activity", "sidebar refine activity");
			const uiSession = (owner) => owner.get?.(UI_SESSION_SERVICE);
			if (typeof ctx.inject === "function") {
				ctx.inject([UI_SESSION_SERVICE], (owner) => mountFollowUp(owner, uiSession(owner), t));
				ctx.inject([UI_SESSION_SERVICE, "layout"], (owner) => mountSidebarNavigation(owner, uiSession(owner)));
			} else {
				const session = uiSession(ctx);
				mountFollowUp(ctx, session, t);
				mountSidebarNavigation(ctx, session);
			}
			const primitives = loadPrimitives();
			const Section = primitives !== void 0 ? SettingsSection(primitives) : void 0;
			const loadCatalog = async () => {
				const response = await (ctx.get?.(REMOTE_SESSION_SERVICE))?.modelCatalog?.();
				return response?.ok === true ? response.value?.groups ?? [] : void 0;
			};
			const mount = (owner) => {
				const configForms = owner.get?.(CONFIG_FORMS_SERVICE);
				mountModeSwitch(owner, configForms, t);
				if (primitives !== void 0 && Section !== void 0) mountSettings(owner, configForms, primitives, Section, loadCatalog, t);
			};
			if (typeof ctx.inject === "function") ctx.inject([CONFIG_FORMS_SERVICE], mount);
			else mount(ctx);
		}
		/**
		* Let the composer star switch the improvement mode while the host serves settings forms: hand
		* the switch this plugin's entry form (the one the settings section edits, so both share one
		* stored mode), and register the first-use window that explains the slide.
		*
		* @param ctx - context that owns both (disposed with the `configForms` service).
		* @param configForms - the host settings-forms service; nothing happens without it.
		* @param t - localized copy lookup.
		*/
		function mountModeSwitch(ctx, configForms, t) {
			if (configForms === void 0) return;
			ctx.effect(() => {
				try {
					return provideModeForm(configForms.get(PLUGIN_ID));
				} catch (error) {
					console.error("[dsh-easy-prompt] mode switch unavailable; the star keeps the default mode", error);
					return () => {};
				}
			}, "dsh-easy-prompt: mode switch");
			registerComposerEntry(ctx, SLOT.bar, ONBOARDING_ENTRY_ID, () => ({}), () => react.default.createElement(OnboardingWindow, { t }), "first-use window", "first-use window");
		}
		/**
		* Register the settings section on the Plugins page while the host serves its entry.
		*
		* @param ctx - context that owns the registration (disposed with it).
		* @param configForms - the host settings-forms service; nothing is registered without it.
		*/
		function mountSettings(ctx, configForms, primitives, Section, loadCatalog, t) {
			if (configForms === void 0) return;
			const remote = ctx.get?.("remote");
			ctx.effect(() => {
				try {
					const section = settingsSection(primitives, configForms.get(PLUGIN_ID), loadCatalog);
					const stopServing = configForms.whileServed([PLUGIN_ID], () => ctx.slots.inject(SLOT.settings, () => ctx.slots.register({
						name: SLOT.settings,
						key: PLUGIN_ID,
						locale: PLUGIN_ID,
						inject: () => ({
							hooks: { [SETTINGS_STATE_SOURCE]: section.store },
							...section.actions
						})
					}, (props) => react.default.createElement(Section, Object.assign({}, props, { t })))));
					const offAdapters = remote?.$on?.("llm/adapters-updated", section.actions.refreshCatalog);
					return () => {
						stopServing();
						offAdapters?.();
						section.dispose();
					};
				} catch (error) {
					console.error("[dsh-easy-prompt] settings section registration failed", error);
					return () => {};
				}
			}, "dsh-easy-prompt: settings section");
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map