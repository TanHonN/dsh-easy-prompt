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
		//#region src/api-routes.ts
		/** Wire paths shared by the Host and the browser, without runtime-specific dependencies. */
		const PLUGIN_ID = "dsh-easy-prompt";
		const API_PREFIX = `/${PLUGIN_ID}/api`;
		/** Identifies our composer-replacing questions in the host's pending interaction snapshot. */
		const NATIVE_QUESTION_ID_PREFIX = `${PLUGIN_ID}-native-`;
		const POST = Object.freeze({
			improve: "improve",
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
		/** Settings-page mode choices, in display order. */
		const MODE_VALUES = [
			"standard",
			"plan",
			"argument"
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
		/** The existing profile field for these modes. */
		const MODE_FIELD = "newMode";
		function savedMode(value) {
			return isOneOf(value, MODE_VALUES) ? value : DEFAULT_MODE;
		}
		/** Model source used when none is saved. */
		const DEFAULT_MODEL_SOURCE = "conversation";
		const SHOW_SIDEBAR_REFINE_STATUS_FIELD = "showSidebarRefineStatus";
		const SHORTCUT_DEFAULTS = {
			refineShortcut: "Ctrl+P",
			refineAndSendShortcut: "Ctrl+Shift+P",
			nextDraftShortcut: "Ctrl+["
		};
		/** Empty disables the binding; ordinary keys require Ctrl, Alt or Meta. */
		const REFINE_SHORTCUT_PATTERN = /^(?:|ShiftLeft\+ShiftRight|(?=(?:Ctrl|Alt|Meta)\+)(?:Ctrl\+)?(?:Alt\+)?(?:Meta\+)?(?:Shift\+)?(?:[A-Z0-9]|\[))$/u;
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
		//#region src/client/shortcut.ts
		/**
		* Keyboard bindings for the focused composer. The legacy left + right Shift chord observes
		* the two physical Shift keys without consuming their events.
		*
		* The editor carries `data-composer-input` and
		* the star is mounted inside that editor's `data-composer-card`. The draft list sits beside the
		* card in `data-composer-seat`. These boundaries keep commands in their owning composer.
		*
		* @module dsh-easy-prompt/client/shortcut
		*/
		/** `KeyboardEvent.code` of the two physical Shift keys. */
		const LEFT_SHIFT = "ShiftLeft";
		const RIGHT_SHIFT = "ShiftRight";
		/** The host's composer markers (InputBar); see {@link isComposerEvent}. */
		const COMPOSER_INPUT = "[data-composer-input=\"true\"]";
		const COMPOSER_CARD = "[data-composer-card]";
		const COMPOSER_SEAT = "[data-composer-seat]";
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
			if (card !== null) return card.contains(editor);
			const seat = star.closest(COMPOSER_SEAT);
			return seat === null || editor.closest(COMPOSER_SEAT) === seat;
		}
		/** A draft-list command is valid in that list or its corresponding composer editor only. */
		function isDraftListOrComposerEvent(target, list) {
			const element = asElement(target);
			if (element === null || list === null || list.isConnected === false || element.closest("[inert]") !== null) return false;
			if (list.contains(element)) return true;
			const seat = list.closest(COMPOSER_SEAT);
			const editor = element.closest("[data-composer-input][contenteditable=\"true\"]");
			return seat !== null && editor?.closest(COMPOSER_SEAT) === seat;
		}
		/** Leave composition and platform text-entry gestures alone, including AltGr. */
		function isShortcutComposition(event) {
			return event.isComposing || event.keyCode === 229 || event.key === "Process" || event.key === "Dead" || event.getModifierState?.("AltGraph") === true;
		}
		/** The same recorded string is used for settings and key matching. */
		function shortcutFromKey(event) {
			if (isShortcutComposition(event) || !(event.ctrlKey || event.altKey || event.metaKey)) return void 0;
			const alphanumeric = /^(?:Key([A-Z])|Digit([0-9]))$/u.exec(event.code);
			const key = event.code === "BracketLeft" ? "[" : alphanumeric?.[1] ?? alphanumeric?.[2];
			if (key === void 0) return void 0;
			return [
				event.ctrlKey && "Ctrl",
				event.altKey && "Alt",
				event.metaKey && "Meta",
				event.shiftKey && "Shift",
				key
			].filter(Boolean).join("+");
		}
		/** Install a binding for one visible, enabled composer action. */
		function useComposerShortcut(run, shortcut, enabled, rootRef, accepts) {
			const latest = react.default.useRef(run);
			react.default.useEffect(() => {
				latest.current = run;
			}, [run]);
			react.default.useEffect(() => {
				if (!enabled || shortcut === "" || typeof window === "undefined" || typeof window.addEventListener !== "function") return void 0;
				if (shortcut === "ShiftLeft+ShiftRight") return listenForBothShifts(rootRef, () => latest.current(), accepts);
				const onKeyDown = (event) => {
					const root = rootRef.current;
					if (event.defaultPrevented || root === null || root.isConnected === false || shortcutFromKey(event) !== shortcut) return;
					const target = asElement(event.target);
					if (target === null || target.closest("[inert]") !== null) return;
					if (accepts !== void 0) {
						if (!accepts(target, root)) return;
					} else if (!root.contains(target)) {
						const editor = target.closest(COMPOSER_INPUT);
						const card = root.closest(COMPOSER_CARD);
						const seat = card === null ? root.closest(COMPOSER_SEAT) : null;
						if (card !== null ? editor?.closest(COMPOSER_CARD) !== card : seat === null || editor?.closest(COMPOSER_SEAT) !== seat) return;
					}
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
				rootRef,
				accepts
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
		* @param accepts - focus boundary for a draft list or the default composer star.
		*/
		function listenForBothShifts(star, run, accepts = isComposerEvent) {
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
				if (isShortcutComposition(event)) {
					reset();
					return;
				}
				if (!accepts(event.target, star.current)) {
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
				if (!accepts(event.target, star.current)) reset();
			};
			const onFocusOut = (event) => {
				if (accepts(event.target, star.current) && !accepts(event.relatedTarget, star.current)) reset();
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
		//#region src/client/ui-controls.ts
		/** Controls shared by multiple composer views. */
		/**
		* Keep a press on the chip from taking focus out of the composer.
		*
		* The host's Lexical setDraft() puts the caret at the end of the new text, but Lexical
		* only applies a selection to the DOM while its contenteditable has focus. A plain
		* button press moves focus onto the chip, away from the input. The host's own toolbar
		* buttons use the same mousedown preventDefault
		* (keepDraftFocus in dsh-client-ui-conversation); click and keyboard activation still work.
		*/
		const keepComposerFocus = (event) => {
			event.preventDefault();
		};
		/**
		* Stroke paths (12x12 grid) for the small line glyphs used by status and conflict actions.
		*/
		const STROKE_ICON_PATH = {
			retry: "M10.2 6A4.2 4.2 0 1 1 8.6 2.7M8.9 0.9L9.2 3.2L6.9 3.6",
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
		* One labelled capsule button that keeps the composer's focus on press.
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
		const SIDEBAR_STROKE_WIDTH = "1.55";
		const SIDEBAR_ROWS = [
			{
				y: "3.3",
				end: "7.5"
			},
			{
				y: "7.5",
				end: "6.5"
			},
			{
				y: "11.7",
				end: "5.5"
			}
		];
		const SIDEBAR_ARROW_SHAFT = "M11.5 2V10.5";
		const SIDEBAR_ARROW_HEAD = "M9.6 8.5L11.5 10.5L13.4 8.5";
		function sidebarStroke(className, d, extra = {}) {
			return react.default.createElement("path", {
				className,
				d,
				fill: "none",
				stroke: "currentColor",
				strokeWidth: SIDEBAR_STROKE_WIDTH,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				...extra
			});
		}
		function sidebarRunningGlyph() {
			return [
				...SIDEBAR_ROWS.flatMap(({ y, end }, index) => [sidebarStroke("dsep-sidebar-track", `M1.2 ${y}H${end}`, { opacity: ".28" }), sidebarStroke(`dsep-sidebar-run-line-${index + 1}`, `M1.2 ${y}H${end}`, {
					pathLength: "100",
					strokeDasharray: "100",
					strokeDashoffset: "100",
					opacity: "0"
				})]),
				sidebarStroke("dsep-sidebar-track", SIDEBAR_ARROW_SHAFT, { opacity: ".28" }),
				sidebarStroke("dsep-sidebar-track", SIDEBAR_ARROW_HEAD, { opacity: ".28" }),
				sidebarStroke("dsep-sidebar-run-arrow-shaft", SIDEBAR_ARROW_SHAFT, {
					pathLength: "100",
					strokeDasharray: "100",
					strokeDashoffset: "100",
					opacity: "0"
				}),
				sidebarStroke("dsep-sidebar-run-arrow-head", SIDEBAR_ARROW_HEAD, {
					pathLength: "100",
					strokeDasharray: "100",
					strokeDashoffset: "100",
					opacity: "0"
				})
			];
		}
		function sidebarStaticGlyph(activity) {
			const lines = SIDEBAR_ROWS.flatMap(({ y, end }, index) => {
				const className = `dsep-sidebar-static-line-${index + 1}`;
				if (activity === "waiting" && index === 2) return [
					sidebarStroke(className, `M1.2 ${y}H3.6`),
					react.default.createElement("circle", {
						key: "waiting-dot-1",
						cx: "4.2",
						cy: y,
						r: ".18",
						fill: "currentColor"
					}),
					react.default.createElement("circle", {
						key: "waiting-dot-2",
						cx: "4.9",
						cy: y,
						r: ".18",
						fill: "currentColor"
					}),
					react.default.createElement("circle", {
						key: "waiting-dot-3",
						cx: "5.6",
						cy: y,
						r: ".18",
						fill: "currentColor"
					})
				];
				if (activity === "error" && index === 2) return [sidebarStroke(className, `M1.2 ${y}H3.1`), sidebarStroke(className, `M4.2 ${y}H4.8`)];
				return [sidebarStroke(className, `M1.2 ${y}H${end}`)];
			});
			const mark = activity === "waiting" ? [sidebarStroke("dsep-sidebar-mark-question", "M10.5 12.6c.15-.7.7-1.05 1.3-1.05.8 0 1.25.5 1.25 1.2 0 .6-.3.85-.85 1.25-.5.35-.7.6-.7 1.1v.1"), react.default.createElement("circle", {
				className: "dsep-sidebar-mark-question-dot",
				cx: "11.5",
				cy: "15.25",
				r: ".22",
				fill: "currentColor"
			})] : activity === "unread" ? [sidebarStroke("dsep-sidebar-mark-check", "M10.1 13.6l1.3 1.2 2.5-2.7")] : [sidebarStroke("dsep-sidebar-mark-error", "M10.35 12.9l2.3 2.3"), sidebarStroke("dsep-sidebar-mark-error", "M12.65 12.9l-2.3 2.3")];
			return [
				...lines,
				sidebarStroke("dsep-sidebar-static-arrow-shaft", SIDEBAR_ARROW_SHAFT),
				sidebarStroke("dsep-sidebar-static-arrow-head", SIDEBAR_ARROW_HEAD),
				...mark
			];
		}
		/** Same text-and-down-arrow motif for all sidebar statuses; only a running refine animates. */
		function SidebarRefineIcon(activity) {
			const className = `dsep-sidebar-icon dsep-sidebar-${activity}`;
			return react.default.createElement("svg", {
				className,
				viewBox: "0 0 16 16",
				"data-activity-glyph": activity,
				"aria-hidden": "true",
				focusable: "false"
			}, ...activity === "running" ? sidebarRunningGlyph() : sidebarStaticGlyph(activity));
		}
		/** Short burst rays (16x16 grid) on the diagonals between the sparkle's four points. */
		const SPARKLE_RAYS_PATH = "M12.2 3.8L13.6 2.4M3.8 3.8L2.4 2.4M12.2 12.2L13.6 13.6M3.8 12.2L2.4 13.6";
		/** Shrinks the sparkle about its centre so the rays fit around it. */
		const SPARKLE_STAR_TRANSFORM = "translate(8 8) scale(.68) translate(-8 -8)";
		/**
		* A four-point sparkle with burst rays. `pops` counts clicks: a new count remounts the svg,
		* which replays the pop/burst animation in styles.ts once per click.
		* Used by the More inspiration button.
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
		/** Stroke width of the outlined glyphs (16x16 grid). */
		const GLYPH_STROKE_WIDTH = "1.2";
		/** The empty composer's standalone bulb, replaced by a close mark while its panel is open. */
		function InspirationIcon(open) {
			return react.default.createElement("svg", {
				className: "dsep-icon",
				viewBox: "0 0 16 16",
				"aria-hidden": "true",
				focusable: "false"
			}, react.default.createElement("path", {
				d: open ? "m4.5 4.5 7 7m0-7-7 7" : "M6 11.2v-.7c0-.8-.4-1.4-1-2a4.2 4.2 0 1 1 6 0c-.6.6-1 1.2-1 2v.7H6ZM6.6 13.6h2.8",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: open ? "1.4" : GLYPH_STROKE_WIDTH,
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}));
		}
		const modePath = (className, d, extra = {}) => react.default.createElement("path", {
			className,
			d,
			fill: "none",
			stroke: "currentColor",
			strokeWidth: GLYPH_STROKE_WIDTH,
			strokeLinecap: "round",
			strokeLinejoin: "round",
			...extra
		});
		/**
		* Mode glyph parts stay still when idle. Their classes are deliberately semantic so the busy
		* animation can write the document, complete a plan in two phases, or converge an argument.
		*/
		function modeGlyph(mode) {
			if (mode === "standard") return [
				modePath("dsep-mode-standard-page", "M3.2 1.5h8v13h-8z"),
				...[
					["1", "M5.3 4.5h4"],
					["2", "M5.3 7h4"],
					["3", "M5.3 9.5h2.8"]
				].map(([row, d]) => modePath("dsep-mode-standard-line-" + row, d, { strokeDasharray: row === "3" ? "2.8" : "4" })),
				react.default.createElement("g", { className: "dsep-mode-standard-pen" }, modePath("dsep-mode-standard-pen-body", "M7.8 10.5l4-4 1.5 1.5-4 4-1.8.3z"), react.default.createElement("path", {
					className: "dsep-mode-standard-pen-tip",
					d: "M7.8 10.5l1.8-.3-.3 1.8z",
					fill: "currentColor",
					stroke: "none"
				}))
			];
			if (mode === "plan") return [
				{
					row: "1",
					line: "M7.2 4.8h6.3",
					check: "M2 4.3l1.3 1.4 2.2-2.5"
				},
				{
					row: "2",
					line: "M7.2 8.5h6.3",
					check: "M2 8l1.3 1.4L5.5 7"
				},
				{
					row: "3",
					line: "M7.2 12.2h6.3",
					check: "M2 11.7l1.3 1.4 2.2-2.5"
				}
			].flatMap(({ row, line, check }) => [modePath("dsep-mode-plan-line-" + row, line, { strokeDasharray: "6.3" }), modePath("dsep-mode-plan-check-" + row, check, {
				strokeWidth: "1.45",
				strokeDasharray: "5.2"
			})]);
			const junction = "10.7 8";
			const top = `M4 3.2h2.5L${junction}`;
			const bottom = `M4 12.8h2.5L${junction}`;
			const link = `M${junction}H12`;
			const pulse = (part, d, dash) => react.default.createElement("path", {
				className: `dsep-mode-argument-pulse-${part}`,
				d,
				pathLength: "100",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.8",
				strokeDasharray: dash,
				opacity: "0"
			});
			return [
				modePath("dsep-mode-argument-branch-top", top),
				modePath("dsep-mode-argument-branch-bottom", bottom),
				modePath("dsep-mode-argument-link", link),
				react.default.createElement("circle", {
					className: "dsep-mode-argument-source-top",
					cx: "2.5",
					cy: "3.2",
					r: "1.5",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: GLYPH_STROKE_WIDTH
				}),
				react.default.createElement("circle", {
					className: "dsep-mode-argument-source-bottom",
					cx: "2.5",
					cy: "12.8",
					r: "1.5",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: GLYPH_STROKE_WIDTH
				}),
				pulse("top", top, "10 90"),
				pulse("bottom", bottom, "10 90"),
				pulse("link", link, "36 64"),
				react.default.createElement("circle", {
					className: "dsep-mode-argument-result",
					cx: "13.5",
					cy: "8",
					r: "1.5",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: GLYPH_STROKE_WIDTH
				}),
				react.default.createElement("circle", {
					className: "dsep-mode-argument-result-dot",
					cx: "13.5",
					cy: "8",
					r: ".48",
					fill: "currentColor",
					opacity: "0"
				})
			];
		}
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
			}, ...modeGlyph(mode));
		}
		/**
		* Clicks inside the overlay must not reach the composer card around its anchor, whose own click
		* handler (workspace trigger) would also fire.
		*/
		const keepInOverlay = (event) => {
			event.stopPropagation();
		};
		//#endregion
		//#region src/client/feedback-popover.ts
		/** Non-modal feedback attached to the composer that produced the last refinement. */
		/** The overlay anchor is a direct child of the card that owns the star. */
		function feedbackAnchor(root) {
			return root?.closest("[data-composer-card]")?.querySelector(":scope > [data-composer-overlay]") ?? null;
		}
		/** Keep feedback out of the draft and leave the rest of the composer interactive. */
		function FeedbackPopover({ id, t, editor, trigger, close, confirm }) {
			const [feedback, setFeedback] = react.default.useState("");
			const panel = react.default.useRef(null);
			const titleId = react.default.useId();
			const trimmed = feedback.trim();
			const restoreFocus = () => {
				const current = panel.current;
				if (current?.contains(current.ownerDocument.activeElement)) trigger.current?.focus({ preventScroll: true });
			};
			const dismiss = () => {
				restoreFocus();
				close();
			};
			return react.default.createElement("section", {
				ref: panel,
				id,
				className: "dsep-feedback",
				role: "dialog",
				"aria-labelledby": titleId,
				onClick: keepInOverlay,
				onKeyDown: (event) => {
					event.stopPropagation();
					if (event.key !== "Escape" || event.defaultPrevented || isShortcutComposition(event.nativeEvent)) return;
					event.preventDefault();
					dismiss();
				}
			}, react.default.createElement("div", { className: "dsep-feedback-head" }, react.default.createElement("h3", { id: titleId }, t("feedbackTitle")), react.default.createElement("button", {
				type: "button",
				className: "dsep-feedback-close",
				"aria-label": t("feedbackClose"),
				onClick: dismiss
			}, StrokeIcon("dsep-feedback-close-icon", "close"))), react.default.createElement("textarea", {
				ref: editor,
				rows: 2,
				value: feedback,
				"aria-label": t("feedbackLabel"),
				placeholder: t("feedbackPlaceholder"),
				onChange: (event) => setFeedback(event.target.value)
			}), react.default.createElement("div", { className: "dsep-feedback-actions" }, react.default.createElement("button", {
				type: "button",
				"data-primary": "true",
				disabled: trimmed === "",
				onClick: () => {
					if (trimmed !== "") {
						restoreFocus();
						confirm(trimmed);
					}
				}
			}, t("feedbackConfirm"))));
		}
		/** Own the panel's anchor, keyboard handling, and validity across composer renders. */
		function useFeedbackPopover(root, { sessionId, actions, result, draft, blocked }) {
			const trigger = react.default.useRef(null);
			const editor = react.default.useRef(null);
			const id = react.default.useId();
			const [target, setTarget] = react.default.useState(null);
			const open = target !== null && target.sessionId === sessionId && target.actions === actions && target.result === result && target.result.text === draft && !blocked && target.anchor.isConnected;
			const close = react.default.useCallback(() => setTarget(null), []);
			const show = react.default.useCallback((next) => {
				const anchor = feedbackAnchor(root.current);
				const portal = hostModule("react-dom")?.createPortal;
				if (anchor === null || typeof portal !== "function") return false;
				setTarget({
					...next,
					anchor,
					portal
				});
				return true;
			}, [root]);
			react.default.useLayoutEffect(() => {
				if (target !== null && !open) close();
			}, [
				target,
				open,
				close
			]);
			react.default.useEffect(() => {
				if (!open || typeof window === "undefined" || typeof window.addEventListener !== "function") return void 0;
				const dismissFromComposer = (event) => {
					if (event.key !== "Escape" || event.defaultPrevented || isShortcutComposition(event) || root.current === null || !isComposerEvent(event.target, root.current)) return;
					event.preventDefault();
					close();
				};
				window.addEventListener("keydown", dismissFromComposer);
				return () => window.removeEventListener("keydown", dismissFromComposer);
			}, [
				open,
				root,
				close
			]);
			return {
				open,
				show,
				close,
				trigger: {
					ref: trigger,
					"aria-controls": open ? id : void 0,
					"aria-keyshortcuts": open ? "ArrowUp" : void 0,
					onKeyDown: (event) => {
						if (event.key !== "ArrowUp" || event.defaultPrevented || isShortcutComposition(event.nativeEvent) || editor.current === null) return;
						event.preventDefault();
						editor.current.focus({ preventScroll: true });
					}
				},
				render(t, confirm) {
					if (!open) return null;
					return target.portal(react.default.createElement(FeedbackPopover, {
						id,
						t,
						editor,
						trigger,
						close,
						confirm: (feedback) => {
							close();
							if (target.anchor.isConnected && feedbackAnchor(root.current) === target.anchor) confirm(target, feedback);
						}
					}), target.anchor);
				}
			};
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
		//#region src/client/settings.ts
		const SETTINGS_STATE_SOURCE = "settingsState";
		const SETTINGS_STATE_HOOK = "useSettingsState";
		/** Field names, as declared in the host Config. */
		const FIELD = {
			source: "modelSource",
			provider: "provider",
			model: "model",
			effort: "dedicatedReasoningEffort",
			conversationEffort: "conversationReasoningEffort",
			maxQuestions: "maxQuestions",
			lookupRounds: "sessionLookupRounds",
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
			}
		};
		const NEXT_DRAFT_FIELD = "nextDraftShortcut";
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
				field: NEXT_DRAFT_FIELD,
				label: "settingsShortcutNextDraft"
			}
		];
		function shortcutConflict(shortcuts, refineAndSend, multiDraftsEnabled) {
			const bound = SHORTCUT_ROWS.filter((spec) => !("requiresSend" in spec && spec.requiresSend) || refineAndSend).filter((spec) => spec.field !== NEXT_DRAFT_FIELD || multiDraftsEnabled).map(({ field }) => shortcuts[field]).filter(Boolean);
			return new Set(bound).size !== bound.length;
		}
		/** The number fields in display order. */
		const NUMBER_KEYS = Object.keys(NUMBER_FIELDS);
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
		/** Session projections may also carry adapter-specific ids. */
		function effortLabel(value, t) {
			if (value === void 0) return t("settingsEffortDefault");
			return isOneOf(value, CONVERSATION_EFFORT_VALUES) ? t("effort_" + value) : value;
		}
		/** Source and effort take a closed set of values; anything else reads as the default. */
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
				primitives.settingsTextField(MODE_FIELD),
				primitives.settingsTextField(FIELD.source),
				primitives.settingsTextField(FIELD.provider),
				primitives.settingsTextField(FIELD.model),
				primitives.settingsTextField(FIELD.effort),
				primitives.settingsTextField(FIELD.conversationEffort),
				...NUMBER_KEYS.map((key) => primitives.settingsNumberField(NUMBER_FIELDS[key].field)),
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
				const refineAndSend = flagOf(form.field(FIELD.refineAndSend).text, true);
				const multiDraftsEnabled = flagOf(form.field(FIELD.multiDraftsEnabled).text, false);
				const shortcuts = Object.fromEntries(SHORTCUT_ROWS.map(({ field }) => [field, shortcutOf(field, form.field(field).text)]));
				const shell = form.shell();
				return {
					...shell,
					invalid: shell.invalid || source === "dedicated" && (provider === "" || model === "") || NUMBER_KEYS.some((key) => !validNumber(numbers[key], NUMBER_FIELDS[key])) || shortcutConflict(shortcuts, refineAndSend, multiDraftsEnabled),
					mode: savedMode(form.field(MODE_FIELD).text),
					source,
					provider,
					model,
					effort: form.field(FIELD.effort).text,
					conversationEffort: pick(form.field(FIELD.conversationEffort).text, CONVERSATION_EFFORT_VALUES, DEFAULT_CONVERSATION_EFFORT),
					...numbers,
					autoInspiration: flagOf(form.field(FIELD.autoInspiration).text, false),
					multiDraftsEnabled,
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
					if (!shortcutConflict(snapshot, snapshot.refineAndSend, snapshot.multiDraftsEnabled)) base.save();
				},
				discard: base.discard,
				setMode: (mode) => {
					if (isOneOf(mode, MODE_VALUES)) base.edit(MODE_FIELD, mode);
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
		//#endregion
		//#region src/client/store.ts
		const states$1 = /* @__PURE__ */ new Map();
		const listeners$3 = /* @__PURE__ */ new Map();
		let visibleRefineSession;
		let navigationRevision = 0;
		let sendAuthorizationRevision = 0;
		let nativeQuestionSessions = /* @__PURE__ */ new Set();
		let canObserveNativeQuestions = false;
		function nativeQuestionsAvailable() {
			return canObserveNativeQuestions;
		}
		function hasNativeQuestion(sessionId) {
			return sessionId !== void 0 && nativeQuestionSessions.has(sessionId);
		}
		/** Track only our native cards, not questions from the conversation's Agent. */
		function setNativeQuestions(sessions, available) {
			const previous = nativeQuestionSessions;
			nativeQuestionSessions = sessions;
			canObserveNativeQuestions = available;
			for (const sessionId of sessions) {
				const state = states$1.get(sessionId);
				if (state?.sendIntent != null) state.sendIntent.waitForMountedComposer = true;
				if (!previous.has(sessionId)) notify(sessionId);
			}
			for (const sessionId of previous) if (!sessions.has(sessionId)) notify(sessionId);
		}
		/** Revoke outstanding one-shot sends on client teardown or when the feature is turned off. */
		function revokeAllSendIntents() {
			sendAuthorizationRevision += 1;
			for (const state of states$1.values()) if (state.sendIntent !== null) state.sendIntent.eligible = false;
		}
		/** Also invalidates an authorization already consumed to write a result, but not yet submitted. */
		function refineSendAuthorizationRevision() {
			return sendAuthorizationRevision;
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
				attempt: null,
				lastApplied: null,
				enhanced: "",
				meta: null,
				error: null,
				controller: null,
				actions: null,
				inputSource: void 0,
				mountedDraft: null,
				serialize: null,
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
			if (state?.phase === "busy") return hasNativeQuestion(sessionId) ? "waiting" : "running";
			if (state?.phase === "error") return "error";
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
		* Reset the current request without forgetting the last applied refinement.
		*
		* @param sessionId - the session to reset.
		*/
		function clear(sessionId) {
			const state = storeFor(sessionId);
			state.phase = "idle";
			state.error = null;
			state.attempt = null;
			state.baseline = null;
			state.sendIntent = null;
			state.enhanced = "";
			state.meta = null;
			state.controller = null;
			notify(sessionId);
		}
		//#endregion
		//#region src/client/mode-state.ts
		/**
		* Profile defaults and session-local state for the composer's improvement mode.
		*
		* The settings-page mode is only the default for sessions not yet seen. Each session captures that
		* default once and stores later choices in browser-local storage, independently of the profile.
		* The pointer / keyboard interaction that selects a mode lives in mode.ts.
		*
		* @module dsh-easy-prompt/client/mode-state
		*/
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
		let state = NO_FORM;
		/** Whether the profile form has supplied a stable default to initialize new session records. */
		let defaultModeReady = false;
		/** Cached per-session mode; undefined means not initialized yet. */
		const sessionModes = /* @__PURE__ */ new Map();
		const sessionSnapshots = /* @__PURE__ */ new Map();
		const listeners$2 = /* @__PURE__ */ new Set();
		const SESSION_MODE_PREFIX = "dsh-easy-prompt.session-mode.v1:";
		const FORM_READY = "ready";
		function publish$1() {
			sessionSnapshots.clear();
			for (const listener of listeners$2) try {
				listener();
			} catch {}
		}
		function persistSessionMode(sessionId, mode) {
			try {
				if (typeof window !== "undefined") window.localStorage.setItem(SESSION_MODE_PREFIX + encodeURIComponent(sessionId), mode);
			} catch {}
		}
		/** A session captures the profile default once; later profile edits affect new sessions only. */
		function sessionMode(sessionId) {
			if (sessionModes.has(sessionId)) {
				const cached = sessionModes.get(sessionId);
				if (cached !== void 0) return cached;
			} else {
				let stored;
				try {
					if (typeof window !== "undefined") stored = window.localStorage.getItem(SESSION_MODE_PREFIX + encodeURIComponent(sessionId));
				} catch {}
				if (typeof stored === "string" && MODE_VALUES.includes(stored)) {
					sessionModes.set(sessionId, stored);
					return stored;
				}
				sessionModes.set(sessionId, void 0);
			}
			return state.mode;
		}
		function initializeSessionMode(sessionId) {
			if (!defaultModeReady || sessionModes.get(sessionId) !== void 0) return;
			const initial = state.mode;
			sessionModes.set(sessionId, initial);
			persistSessionMode(sessionId, initial);
		}
		function modeStateForSession(sessionId) {
			if (sessionId === void 0 || sessionId === "") return state;
			const mode = sessionMode(sessionId);
			const cached = sessionSnapshots.get(sessionId);
			if (cached !== void 0 && cached.base === state && cached.mode === mode) return cached.state;
			const next = {
				...state,
				mode
			};
			sessionSnapshots.set(sessionId, {
				base: state,
				mode,
				state: next
			});
			return next;
		}
		/** Recompute the profile defaults; existing session-specific modes are never overwritten. */
		function refresh() {
			let next = NO_FORM;
			let sidebarEnabled = true;
			let nextDefaultModeReady = false;
			if (form !== null) {
				const snapshot = form.getSnapshot();
				const value = asRecord(snapshot.value);
				nextDefaultModeReady = snapshot.status === FORM_READY;
				const showSidebarStatus = value[SHOW_SIDEBAR_REFINE_STATUS_FIELD];
				if (typeof showSidebarStatus === "boolean") sidebarEnabled = showSidebarStatus;
				const auto = value[FIELD.autoInspiration];
				const multiDraftsEnabled = value[FIELD.multiDraftsEnabled];
				const refineAndSend = value[FIELD.refineAndSend];
				next = {
					mode: savedMode(value[MODE_FIELD]),
					switchable: snapshot.status === FORM_READY && snapshot.writable === true,
					autoInspiration: typeof auto === "boolean" ? auto : false,
					multiDraftsEnabled: typeof multiDraftsEnabled === "boolean" ? multiDraftsEnabled : false,
					refineShortcut: shortcutOf("refineShortcut", value.refineShortcut),
					refineAndSend: typeof refineAndSend === "boolean" ? refineAndSend : true,
					refineAndSendShortcut: shortcutOf("refineAndSendShortcut", value.refineAndSendShortcut),
					nextDraftShortcut: shortcutOf("nextDraftShortcut", value.nextDraftShortcut),
					onboardingSeen: value[FIELD.onboardingSeen] === true
				};
			}
			setSidebarRefineStatusEnabled(sidebarEnabled);
			if (next.mode === state.mode && next.switchable === state.switchable && next.autoInspiration === state.autoInspiration && next.multiDraftsEnabled === state.multiDraftsEnabled && next.refineShortcut === state.refineShortcut && next.refineAndSend === state.refineAndSend && next.refineAndSendShortcut === state.refineAndSendShortcut && next.nextDraftShortcut === state.nextDraftShortcut && next.onboardingSeen === state.onboardingSeen && nextDefaultModeReady === defaultModeReady) return;
			if (next.refineAndSend === false && state.refineAndSend) revokeAllSendIntents();
			state = next;
			defaultModeReady = nextDefaultModeReady;
			publish$1();
		}
		/** Current saved preference, also used when a refine finishes after its composer unmounts. */
		function refineAndSendEnabled() {
			return state.refineAndSend;
		}
		/**
		* Hand the switch this plugin's host entry form.
		*
		* @param candidate - `configForms.get(ENTRY_ID)`; anything without the form's methods is ignored.
		* @returns undoes it: saved session modes remain; uninitialized sessions use the fallback default.
		*/
		function provideModeForm(candidate) {
			if (!isModeForm(candidate)) return () => {};
			const own = candidate;
			form = own;
			const off = own.subscribe(refresh);
			refresh();
			return () => {
				off();
				if (form !== own) return;
				form = null;
				refresh();
			};
		}
		/** Save a mode selected by this session's composer; the profile default is never changed. */
		function selectSessionMode(sessionId, next) {
			if (sessionId === void 0 || sessionId === "" || !state.switchable || next === sessionMode(sessionId)) return;
			sessionModes.set(sessionId, next);
			persistSessionMode(sessionId, next);
			publish$1();
		}
		/** Record in the profile that the first-use window was shown or dismissed. */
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
		/** The session mode and saved profile preferences. Re-renders when either changes. */
		function useModeState(sessionId) {
			const getSnapshot = () => sessionId === void 0 ? state : modeStateForSession(sessionId);
			const snapshot = react.default.useSyncExternalStore(subscribe$1, getSnapshot, getSnapshot);
			react.default.useEffect(() => {
				if (sessionId !== void 0 && sessionId !== "") initializeSessionMode(sessionId);
			}, [sessionId, snapshot]);
			return snapshot;
		}
		//#endregion
		//#region src/client/mode.ts
		/**
		* The composer star's hover / press-and-slide interaction that picks an improvement mode.
		*
		* @module dsh-easy-prompt/client/mode
		*/
		/**
		* The press-and-slide on the star, and the mode bar it opens. The bar's geometry is shared with
		* styles.ts, so where the bar is placed and how far a slide moves the selection match what is drawn.
		*/
		const SLIDE = Object.freeze({
			/** How long a still press on the star takes to open the mode bar, in ms (user decision). */
			holdMs: 300,
			/** Grace period to move from the star to its portaled hover bar before it closes, in ms. */
			hoverCloseMs: 180,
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
		const SLIDE_BAR_WIDTH_PX = MODE_VALUES.length * SLIDE.segmentPx + 2 * SLIDE.insetPx;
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
			const index = Math.min(Math.max(MODE_VALUES.indexOf(start) + steps, 0), MODE_VALUES.length - 1);
			return MODE_VALUES[index] ?? start;
		}
		/**
		* Where the bar floats: just above the star, with the current mode's segment centred under the
		* pointer, and kept inside the window. It is positioned in the window rather than in the composer,
		* so it covers the page without moving anything.
		*
		* @param start - the current mode when the hover or press opened the bar.
		* @param anchorX - the pointer's distance from the window's left edge, in CSS pixels.
		* @param starTop - the star's top edge, from the window's top edge, in CSS pixels.
		*/
		function placeBar(start, anchorX, starTop) {
			const width = typeof window !== "undefined" && typeof window.innerWidth === "number" ? window.innerWidth : 0;
			const height = typeof window !== "undefined" && typeof window.innerHeight === "number" ? window.innerHeight : 0;
			const centred = anchorX - SLIDE.insetPx - (MODE_VALUES.indexOf(start) + .5) * SLIDE.segmentPx;
			const left = Math.max(SLIDE.edgePx, Math.min(centred, width - SLIDE_BAR_WIDTH_PX - SLIDE.edgePx));
			return {
				left,
				bottom: height - starTop + SLIDE.gapPx,
				originX: anchorX - left
			};
		}
		/**
		* A mouse or hovering pen reveals the mode bar; hovering a segment previews it and clicking selects
		* it. A main-button press opens the same bar after {@link SLIDE}.holdMs or {@link SLIDE}.startPx
		* sideways travel; sliding moves the preview one mode per segment and release saves it. Touch has
		* no hover trigger, so it keeps the hold-and-slide path. Escape or a cancelled pointer closes the
		* bar and keeps the mode. A short press without a slide stays an ordinary click.
		*
		* While switching is unavailable nothing opens, so the star behaves exactly as it did before it
		* could switch: no switch UI appears, and a slide on it must not silently swallow the click.
		*/
		function useModeSlide(sessionId) {
			const press = react.default.useRef(null);
			/** Horizontal travel of the press at its latest move: where a hold opens the selection. */
			const travel = react.default.useRef(0);
			const holdTimer = react.default.useRef(null);
			const hoverCloseTimer = react.default.useRef(null);
			/** Mirrors `bar !== null` for the handlers, which are made once and must not read stale state. */
			const opened = react.default.useRef(false);
			const source = react.default.useRef(null);
			const swallow = react.default.useRef(false);
			const [bar, setBar] = react.default.useState(null);
			const fixed = react.default.useMemo(() => {
				const currentState = () => modeStateForSession(sessionId);
				const stopTimers = () => {
					if (holdTimer.current !== null) {
						clearTimeout(holdTimer.current);
						holdTimer.current = null;
					}
					if (hoverCloseTimer.current !== null) {
						clearTimeout(hoverCloseTimer.current);
						hoverCloseTimer.current = null;
					}
				};
				const close = () => {
					stopTimers();
					opened.current = false;
					source.current = null;
					setBar(null);
				};
				const scheduleHoverClose = () => {
					if (source.current !== "hover" || hoverCloseTimer.current !== null) return;
					hoverCloseTimer.current = setTimeout(() => {
						hoverCloseTimer.current = null;
						if (source.current === "hover") close();
					}, SLIDE.hoverCloseMs);
				};
				const capture = (element, pointerId) => {
					try {
						element.setPointerCapture(pointerId);
					} catch {}
				};
				const open = () => {
					stopTimers();
					const current = press.current;
					if (current === null || opened.current || !currentState().switchable) return;
					opened.current = true;
					source.current = "slide";
					capture(current.element, current.pointerId);
					setBar({
						source: "slide",
						mode: current.start,
						selected: slideMode(current.start, travel.current),
						...placeBar(current.start, current.x, current.starTop)
					});
				};
				const openHover = (event) => {
					if (!currentState().switchable || event.pointerType !== "mouse" && event.pointerType !== "pen" || event.buttons !== 0 || opened.current) return;
					const element = event.currentTarget;
					const rect = typeof element.getBoundingClientRect === "function" ? element.getBoundingClientRect() : null;
					const mode = currentState().mode;
					const x = rect === null ? event.clientX : rect.left + rect.width / 2;
					const top = rect === null ? event.clientY : rect.top;
					opened.current = true;
					source.current = "hover";
					setBar({
						source: "hover",
						mode,
						selected: mode,
						...placeBar(mode, x, top)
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
					if (!wasOpen && !(currentState().switchable && isSlide(dx, event.clientY - current.y))) return;
					swallow.current = true;
					const selected = slideMode(current.start, dx);
					if (selected !== current.start) selectSessionMode(sessionId, selected);
				};
				return {
					handlers: {
						onPointerEnter: (event) => {
							if (hoverCloseTimer.current !== null) {
								clearTimeout(hoverCloseTimer.current);
								hoverCloseTimer.current = null;
							}
							openHover(event);
						},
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
								start: currentState().mode,
								starTop: top,
								element
							};
							travel.current = 0;
							if (currentState().switchable) holdTimer.current = setTimeout(open, SLIDE.holdMs);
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
							if (current !== null && currentState().switchable) capture(current.element, current.pointerId);
							else scheduleHoverClose();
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
					hover: {
						onPointerEnter: () => {
							if (hoverCloseTimer.current !== null) {
								clearTimeout(hoverCloseTimer.current);
								hoverCloseTimer.current = null;
							}
						},
						onPointerLeave: scheduleHoverClose,
						preview: (mode, pointerType, buttons) => {
							if (source.current !== "hover" || pointerType !== "mouse" && pointerType !== "pen" && pointerType !== "keyboard" || buttons !== 0) return;
							setBar((view) => view === null || view.source !== "hover" || view.selected === mode ? view : {
								...view,
								selected: mode
							});
						},
						select: (mode) => {
							if (source.current !== "hover" || !currentState().switchable) return;
							selectSessionMode(sessionId, mode);
							close();
						}
					},
					/** Escape: close the bar, keep the mode; the release that follows does nothing. */
					cancel: () => {
						if (press.current !== null) {
							swallow.current = true;
							abandon();
						} else close();
					},
					release,
					/** A pointer cancelled anywhere in the window: the slide ends, the mode stays. */
					cancelPointer: (event) => {
						if (ownPointer(event) !== null) abandon();
					},
					/** The window lost focus mid-slide (switching apps or windows): end it, keep the mode. */
					blur: () => {
						if (press.current !== null) abandon();
						else if (source.current === "hover") close();
					},
					stopTimers
				};
			}, [sessionId]);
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
			react.default.useEffect(() => fixed.stopTimers, [fixed]);
			return {
				handlers: fixed.handlers,
				endsSlide: fixed.endsSlide,
				dismiss: fixed.cancel,
				hover: fixed.hover,
				bar
			};
		}
		//#endregion
		//#region src/client/locales.ts
		const MODE_COPY = {
			standard: {
				label: "modeStandard",
				hint: "modeStandardHint"
			},
			plan: {
				label: "modePlan",
				hint: "modePlanHint"
			},
			argument: {
				label: "modeArgument",
				hint: "modeArgumentHint"
			}
		};
		function modeCopyFor(mode) {
			return MODE_COPY[mode];
		}
		const zh = {
			buttonAria: "把草稿改写为更清晰、更贴 Agent 执行的提示词",
			buttonTitle: "一键增强提示词（直接替换，可撤回）",
			buttonTitleBusy: "正在增强…点击取消",
			buttonSend: "补全并发送",
			sidebarRefineRunning: "正在增强提示词",
			sidebarRefineWaiting: "提示词增强：等待回答追问",
			sidebarRefineUnread: "提示词增强已完成，尚未查看",
			sidebarRefineError: "提示词增强遇到问题",
			buttonTitleCommand: "一键增强提示词（保留斜杠命令前缀，只改写正文）",
			commandOnlyTitle: "斜杠命令后还没有正文，无可改写内容",
			modeStandard: "标准",
			slideStandard: "标准",
			slidePlan: "计划",
			slideArgument: "论证",
			modeBarLabel: "当前会话改写方式",
			modeStandardHint: "标准档：保留核心诉求，理清结构与表达",
			modePlan: "计划",
			modePlanHint: "计划档：按依赖梳理步骤，明确实施范围与完成条件",
			modeArgument: "论证",
			modeArgumentHint: "论证档：整理观点和理由，请智能体独立判断并用依据讨论",
			onboardingTitle: "悬停或按住星标，切换改写方式",
			starDragHintGeneric: "悬停星标后点击档位；触屏可按住或横向滑动，松手切换",
			onboardingDragGeneric: "鼠标悬停星标后，移到模式条并点击档位；触屏可按住或横向滑动，松手切换。按 Esc 取消。",
			onboardingDefault: "默认",
			onboardingSettings: "星标图标显示当前会话方式。此处设置用于新会话；当前会话仍可用星标选择。可在插件配置中录制增强快捷键。",
			onboardingDismiss: "知道了",
			onboardingClose: "关闭使用提示",
			settingsModeDragHintGeneric: "此处设置新会话的默认方式。当前会话可悬停星标后点击档位，触屏可按住并滑动切换；修改默认值不会影响已打开的会话。",
			retry: "重试",
			retryFailedTitle: "重新发送这次请求（沿用已回答的追问）",
			retryDraftChanged: "当前正文或附件与失败时不一致，未重试。请切回原稿，或重新补全当前稿。",
			feedbackTitle: "继续调整",
			feedbackLabel: "修改意见",
			feedbackPlaceholder: "例如：保留验收标准，把步骤压成三条。",
			feedbackClose: "关闭继续调整",
			feedbackConfirm: "开始调整",
			settingsMode: "新会话默认方式",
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
			settingsGroupDisplay: "灵感与显示",
			settingsGroupDisplayHint: "控制自动灵感和侧栏提示。",
			settingsShortcutConflict: "快捷键有重复。请更改或清除重复的绑定后再保存。",
			settingsShortcutRefine: "补全",
			settingsShortcutNextDraft: "下一个草稿",
			settingsShortcutHint: "输入操作只在输入区或插件按钮聚焦时生效；请选用未被 DSH 或系统占用的组合键。",
			settingsShortcutInputGroup: "输入操作",
			settingsShortcutRecord: "录制",
			settingsShortcutChange: "更改",
			settingsShortcutMore: "快捷键操作",
			settingsShortcutCancel: "取消录制",
			settingsShortcutClear: "清除",
			settingsShortcutDisabled: "补全并发送已关闭",
			settingsShortcutUnset: "未设置",
			settingsShortcutWaiting: "按下组合键，按 Esc 取消。",
			settingsShortcutInvalid: "请使用 Ctrl、Alt 或 Command 加字母、数字或 [，可同时按 Shift。",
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
			draftWithAttachments: "含附件的草稿",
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
			err_EMPTY: "输入框为空",
			err_COMMAND: "斜杠命令后没有可改写的正文",
			err_TOO_LONG: "草稿过长",
			err_ATTACHMENTS: "附件还没准备好（文件可能仍在上传），请稍后再试",
			err_INPUT_LOCKED: "当前无法编辑输入框，未启动补全。请等输入框恢复可编辑后重试。",
			err_BAD_BODY: "请求格式错误",
			err_NO_ROUTE: "未找到可用模型：请先在设置里选默认模型",
			err_TIMEOUT: "增强超时，原文未改动",
			err_ABORTED: "已取消，原文未改动",
			err_EMPTY_OUTPUT: "模型没有返回内容，原文未改动",
			err_INCOMPLETE_OUTPUT: "模型未完整返回结果，原文未改动",
			err_TOOL_CALL: "模型返回了工具调用而非提示词，原文未改动",
			err_LENGTH_EXCEEDED: "增强结果超出长度上限，已保留原文（可调高上限）",
			err_UPSTREAM: "模型调用失败，原文未改动",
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
			sidebarRefineUnread: "Prompt improvement completed and is unread",
			sidebarRefineError: "Prompt improvement encountered an error",
			buttonTitleCommand: "Improve prompt (keeps the slash-command prefix, rewrites only the body)",
			commandOnlyTitle: "Nothing to rewrite yet — this is only a slash command",
			modeStandard: "Standard",
			slideStandard: "Standard",
			slidePlan: "Plan",
			slideArgument: "Argument",
			modeBarLabel: "Current session refinement mode",
			modeStandardHint: "Standard: preserve the request and clarify its structure and wording",
			modePlan: "Plan",
			modePlanHint: "Plan: order steps by dependency and make scope and completion clear",
			modeArgument: "Argument",
			modeArgumentHint: "Argument: organize views and reasons and invite independent, evidence-based discussion",
			starDragHintGeneric: "Hover over the star and click a mode; on touch, hold or slide and release to switch",
			onboardingTitle: "Hover over or hold the star to switch modes",
			onboardingDragGeneric: "On a mouse, hover over the star, move to the mode bar and click a mode. On touch, hold or slide and release to switch. Esc cancels.",
			onboardingDefault: "default",
			onboardingSettings: "The star shows this session's method. This setting is the default for new sessions; use the star to switch the current one. Record an improvement shortcut in the plugin settings.",
			onboardingDismiss: "Got it",
			onboardingClose: "Close this tip",
			settingsModeDragHintGeneric: "This setting applies to new sessions. Hover over the star and click a mode; on touch, hold and slide to switch the current session. Changing the default does not affect open sessions.",
			retry: "Retry",
			retryFailedTitle: "Send this request again (keeps your answers to the follow-up questions)",
			retryDraftChanged: "Retry was skipped because the draft text or attachments no longer match. Switch back to the original draft or improve the current one.",
			feedbackTitle: "Continue adjusting",
			feedbackLabel: "What should change?",
			feedbackPlaceholder: "For example: Keep the acceptance criteria and condense the steps to three.",
			feedbackClose: "Close adjustment panel",
			feedbackConfirm: "Adjust draft",
			settingsMode: "Default mode for new sessions",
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
			settingsAutoInspiration: "Generate inspiration automatically",
			settingsAutoInspirationHint: "Generates 2 inspiration prompts after every agent reply and shows them when you return to a session with an empty composer. One extra model call per reply",
			settingsMultiDrafts: "Enable multiple drafts",
			settingsMultiDraftsHint: "Show the multi-draft list above the composer. Turning it off hides the list and its actions but keeps saved drafts.",
			settingsSidebarRefineStatus: "Show rewrite status in sidebar",
			settingsRefineAndSend: "Enable improve and send",
			settingsRefineAndSendHint: "Turn off to show only the star and disable the Improve and send shortcut.",
			settingsShortcut: "Keyboard shortcuts",
			settingsShortcutRefine: "Improve",
			settingsShortcutNextDraft: "Next draft",
			settingsShortcutHint: "Input shortcuts work while the composer or a plugin button has focus. Choose combinations not already used by DSH or your system.",
			settingsShortcutInputGroup: "Input actions",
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
			settingsGroupDisplay: "Inspiration and display",
			settingsGroupDisplayHint: "Control automatic inspiration and sidebar status.",
			settingsShortcutWaiting: "Press a key combination. Esc cancels.",
			settingsShortcutInvalid: "Use Ctrl, Alt, or Command plus a letter, digit, or [. Shift is optional.",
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
			draftWithAttachments: "Draft with attachments",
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
			err_EMPTY: "The composer is empty",
			err_COMMAND: "A slash command with no body has nothing to rewrite",
			err_TOO_LONG: "Draft is too long",
			err_ATTACHMENTS: "The attachments are not ready yet (a file may still be uploading); try again shortly",
			err_INPUT_LOCKED: "The composer is not editable, so refinement did not start. Try again once it is editable.",
			err_BAD_BODY: "Malformed request",
			err_NO_ROUTE: "No model available — pick a default model in settings first",
			err_TIMEOUT: "Enhancement timed out — draft untouched",
			err_ABORTED: "Cancelled — draft untouched",
			err_EMPTY_OUTPUT: "The model returned nothing — draft untouched",
			err_INCOMPLETE_OUTPUT: "The model did not return a complete result — draft untouched",
			err_TOOL_CALL: "The model returned a tool call instead of a prompt — draft untouched",
			err_LENGTH_EXCEEDED: "Result exceeded the length ceiling — draft kept (you can raise the ceiling)",
			err_UPSTREAM: "Model call failed — draft untouched",
			err_NO_CONTEXT: "There is no finished reply to generate inspiration from yet",
			err_UNKNOWN: "Enhancement failed — draft untouched"
		};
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
		//#region src/client/mode-views.ts
		/** Mode selection and its first-use explanation. */
		/**
		* The mode bar's segment names: shorter than the settings page's mode names (user decision), so
		* each fits its segment.
		*/
		const SLIDE_LABEL = Object.freeze({
			standard: "slideStandard",
			plan: "slidePlan",
			argument: "slideArgument"
		});
		/** Host module that draws the mode bar into the page body. */
		const REACT_DOM_MODULE = "react-dom";
		/** ReactDOM's createPortal; null on a host that does not serve it, where the bar is not drawn. */
		function loadCreatePortal() {
			const mod = hostModule(REACT_DOM_MODULE);
			return typeof mod?.createPortal === "function" ? mod.createPortal : null;
		}
		/**
		* The mode bar a press or hover on the star opens: a capsule with one button per mode, icon and
		* name, and a thumb on the selected one. It is drawn into the page body at a fixed position above
		* the star (mode.ts places it), so it covers the page without taking or moving any layout, and the
		* composer's overflow cannot clip it. The host's theme tokens are set on the body, so it still
		* follows the theme. A slide selects on release; a hover previews and selects on click.
		* Without a page body or ReactDOM nothing is drawn; the slide still picks the mode on release.
		*/
		function SlideBar(props) {
			const { view, t, hover } = props;
			const createPortal = loadCreatePortal();
			if (createPortal === null || typeof document === "undefined" || document.body === null || document.body === void 0) return null;
			const index = MODE_VALUES.indexOf(view.selected);
			return createPortal(react.default.createElement("div", {
				className: "dsep-slide",
				role: "group",
				"aria-label": t("modeBarLabel"),
				"data-source": view.source,
				"data-mode": view.mode,
				style: {
					left: view.left,
					bottom: view.bottom,
					transformOrigin: String(view.originX) + "px 100%"
				},
				onPointerEnter: hover.onPointerEnter,
				onPointerLeave: hover.onPointerLeave,
				onBlur: (event) => {
					if (event.relatedTarget === null || !event.currentTarget.contains(event.relatedTarget)) hover.onPointerLeave();
				}
			}, react.default.createElement("span", {
				className: "dsep-slide-thumb",
				"aria-hidden": "true",
				style: { transform: "translateX(" + String(index * SLIDE.segmentPx) + "px)" }
			}), ...MODE_VALUES.map((mode) => react.default.createElement("button", {
				key: mode,
				type: "button",
				className: "dsep-slide-seg",
				"data-mode": mode,
				"data-selected": mode === view.selected ? "true" : "false",
				"aria-pressed": mode === view.mode,
				"aria-disabled": view.source === "slide",
				tabIndex: view.source === "hover" ? 0 : -1,
				onMouseDown: keepComposerFocus,
				onPointerEnter: (event) => hover.preview(mode, event.pointerType, event.buttons),
				onFocus: () => {
					hover.onPointerEnter();
					hover.preview(mode, "keyboard", 0);
				},
				onClick: () => hover.select(mode)
			}, ModeIcon("dsep-slide-icon", mode), react.default.createElement("span", { className: "dsep-slide-label" }, t(SLIDE_LABEL[mode]))))), document.body);
		}
		/**
		* The first-use window: a small card floating above the composer, by the star, that explains the
		* hover-and-click or press-and-slide and what each mode does. Open once per browser (see
		* onboarding.ts); it takes no focus and no composer space, so typing carries on while it shows.
		* The active mode's row is highlighted, so the preview made while reading it shows its effect here
		* too.
		*/
		function OnboardingWindow(props) {
			const { sessionId, t } = props;
			const open = useOnboardingOpen();
			const { mode } = useModeState(sessionId);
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
			}, StrokeIcon("dsep-onboard-close-icon", "close"))), react.default.createElement("p", { className: "dsep-onboard-text" }, t("onboardingDragGeneric")), react.default.createElement("ul", { className: "dsep-onboard-modes" }, ...MODE_VALUES.map((value) => {
				const copy = modeCopyFor(value);
				return react.default.createElement("li", {
					key: value,
					className: "dsep-onboard-mode",
					"data-mode": value,
					"data-active": value === mode ? "true" : "false"
				}, ModeIcon("dsep-onboard-icon", value), react.default.createElement("span", { className: "dsep-onboard-desc" }, t(copy.hint), value === "standard" ? react.default.createElement("span", { className: "dsep-onboard-tag" }, t("onboardingDefault")) : null));
			})), react.default.createElement("p", { className: "dsep-onboard-text dsep-onboard-note" }, t("onboardingSettings")), react.default.createElement("div", { className: "dsep-onboard-foot" }, react.default.createElement("button", {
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
		let refineClientId;
		function postImprove(body, signal) {
			if (refineClientId === void 0 && typeof globalThis.crypto?.getRandomValues === "function") refineClientId = Array.from(globalThis.crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
			return postJson(POST.improve, refineClientId !== void 0 ? {
				...body,
				clientId: refineClientId
			} : body, signal);
		}
		/** Whether a rejected request was aborted through its signal. */
		function isAbort(error) {
			return error instanceof DOMException && error.name === "AbortError";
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
				},
				attachmentIds: []
			};
		}
		function copySnapshot(snapshot) {
			return {
				text: snapshot.text,
				references: snapshot.references.map((reference) => ({ ...reference })),
				...snapshot.command === void 0 ? {} : { command: { token: snapshot.command.token } },
				...snapshot.quotes === void 0 ? {} : { quotes: snapshot.quotes.map(({ summary, ...quote }) => ({
					...quote,
					...summary === void 0 ? {} : { summary: { ...summary } }
				})) }
			};
		}
		function readQuoteSummary(value) {
			if (value === null || typeof value !== "object") return void 0;
			const { label, title, detail, body } = value;
			if (typeof label !== "string" || typeof title !== "string" || typeof body !== "string" || detail !== void 0 && typeof detail !== "string") return void 0;
			return {
				label,
				title,
				...detail === void 0 ? {} : { detail },
				body
			};
		}
		/** Malformed quote metadata must not alter the text or overlap another native node on restore. */
		function readDraftQuotes(value, text, references, commandLength = 0) {
			if (!Array.isArray(value) || value.length === 0) return void 0;
			const quotes = [];
			for (const candidate of value) {
				if (candidate === null || typeof candidate !== "object") return void 0;
				const { offset, length, text: rawText, summary } = candidate;
				if (typeof offset !== "number" || !Number.isInteger(offset) || offset < commandLength || typeof length !== "number" || !Number.isInteger(length) || length <= 0 || typeof rawText !== "string" || rawText.trim() === "") return void 0;
				const markdown = rawText.replace(/\r\n?/gu, "\n").split("\n").map((line) => "> " + line).join("\n");
				if (length !== markdown.length || offset + length > text.length || text.slice(offset, offset + length) !== markdown) return void 0;
				const preview = readQuoteSummary(summary);
				quotes.push({
					offset,
					length,
					text: rawText,
					...preview === void 0 ? {} : { summary: preview }
				});
			}
			const ordered = quotes.sort((a, b) => a.offset - b.offset);
			let previousEnd = commandLength;
			for (const span of [...references, ...ordered].sort((a, b) => a.offset - b.offset)) {
				if (span.offset < previousEnd) return void 0;
				previousEnd = span.offset + span.length;
			}
			return ordered;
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
			let command;
			if (record.command !== void 0) {
				if (record.command === null || typeof record.command !== "object") return void 0;
				const token = record.command.token;
				if (typeof token !== "string") return void 0;
				const spelling = token.trimEnd();
				if (!/^\/\S/u.test(spelling) || !record.text.startsWith(spelling) || references.some((reference) => reference.offset < spelling.length)) return void 0;
				command = { token };
			}
			const quotes = readDraftQuotes(record.quotes, record.text, references, command?.token.trimEnd().length);
			return {
				text: record.text,
				references,
				...command === void 0 ? {} : { command },
				...quotes === void 0 ? {} : { quotes }
			};
		}
		function isBlankDraft(snapshot, attachmentIds = []) {
			return snapshot.text === "" && snapshot.references.length === 0 && snapshot.command === void 0 && attachmentIds.length === 0;
		}
		/** Retain one blank slot, preferring the active one. */
		function normalize(state) {
			const blank = (item) => isBlankDraft(item.snapshot, item.attachmentIds);
			const spare = state.items.find((item) => item.id === state.activeId && blank(item)) ?? state.items.find(blank) ?? blankItem();
			const items = state.items.filter((item) => !blank(item) || item.id === spare.id);
			if (!items.includes(spare)) items.push(spare);
			const activeId = items.some((item) => item.id === state.activeId) ? state.activeId : items[0].id;
			return {
				...state,
				items,
				activeId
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
					snapshot,
					attachmentIds: []
				});
			}
			if (!ids.has(record.activeId)) return void 0;
			return normalize({
				items,
				activeId: record.activeId,
				selectionVersion: 0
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
					items: state.items.map(({ id, snapshot }) => ({
						id,
						snapshot
					})),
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
					items: [],
					activeId: "",
					selectionVersion: 0
				});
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
		function sameIds(left, right) {
			return left.length === right.length && left.every((id, index) => id === right[index]);
		}
		function copyIds(ids) {
			return [...new Set(ids.filter((id) => typeof id === "string" && id !== ""))];
		}
		function saveActiveDraft(sessionId, snapshot, attachmentIds) {
			const state = draftListFor(sessionId);
			const active = state.items.find((item) => item.id === state.activeId);
			const ids = copyIds(attachmentIds);
			if (active !== void 0 && JSON.stringify(active.snapshot) === JSON.stringify(snapshot) && sameIds(active.attachmentIds, ids)) return;
			const items = state.items.map((item) => item.id === state.activeId ? {
				...item,
				snapshot: copySnapshot(snapshot),
				attachmentIds: ids
			} : item);
			publish(sessionId, {
				...state,
				items
			});
		}
		function prepareDraftSelection(sessionId, id, current, currentAttachmentIds) {
			saveActiveDraft(sessionId, current, currentAttachmentIds);
			const state = draftListFor(sessionId);
			const selected = state.items.find((item) => item.id === id);
			if (selected === void 0 || id === state.activeId) return void 0;
			return {
				snapshot: copySnapshot(selected.snapshot),
				attachmentIds: copyIds(selected.attachmentIds)
			};
		}
		function activateDraft(sessionId, id) {
			const state = draftListFor(sessionId);
			if (!state.items.some((item) => item.id === id)) return false;
			if (state.activeId !== id) publish(sessionId, {
				...state,
				activeId: id,
				selectionVersion: state.selectionVersion + 1
			});
			return true;
		}
		/** Read without initializing the draft list on clients that do not use it. */
		function draftSelectionVersion(sessionId) {
			return states.get(sessionId)?.selectionVersion ?? 0;
		}
		/** Release attachments parked on inactive drafts when this client plugin is unloaded. */
		function releaseParkedDraftAttachments(release) {
			for (const [sessionId, state] of states) {
				const activeIds = new Set(state.items.find((item) => item.id === state.activeId)?.attachmentIds ?? []);
				const parkedIds = new Set(state.items.filter((item) => item.id !== state.activeId).flatMap((item) => item.attachmentIds));
				for (const id of parkedIds) if (!activeIds.has(id)) release(id);
				const items = state.items.map((item) => item.id === state.activeId || item.attachmentIds.length === 0 ? item : {
					...item,
					attachmentIds: []
				});
				if (items.some((item, index) => item !== state.items[index])) states.set(sessionId, {
					...state,
					items
				});
			}
		}
		//#endregion
		//#region src/client/draft-editor.ts
		/** Translate saved draft snapshots to and from the DSH-native editor. This module does not select drafts or submit messages. */
		function readNativeSnapshot(input) {
			if (typeof input?.insertQuote !== "function") return void 0;
			try {
				const snapshot = input.draftSnapshot;
				if (typeof snapshot?.text === "string" && Array.isArray(snapshot.references)) return snapshot;
			} catch {}
		}
		/** A parked command can be temporarily literal while its catalog resolves, or after a failed lookup. */
		const restoringCommands = /* @__PURE__ */ new WeakMap();
		function readDraftCommand(claim, input, revision) {
			const token = claim?.token;
			if (typeof token === "string" && token !== "") return { token };
			const restoring = input === void 0 ? void 0 : restoringCommands.get(input);
			return restoring !== void 0 && restoring.revision === revision ? restoring.command : void 0;
		}
		function isStableDraftPhase(phase) {
			return phase === "plain" || phase === "claimed";
		}
		function canSwitchDraftAttachments(input, current, target) {
			return attachmentSwitchIsEmpty(current, target) || supportsAttachmentMoves(input);
		}
		function attachmentSwitchIsEmpty(current, target) {
			return current.length === 0 && target.length === 0;
		}
		function supportsAttachmentMoves(input) {
			return typeof input?.removeAttachment === "function" && typeof input.addAttachments === "function";
		}
		/** Move handles in the native editor, without releasing the files parked on other drafts. */
		function switchDraftAttachments(input, current, target) {
			if (attachmentSwitchIsEmpty(current, target)) return true;
			if (!supportsAttachmentMoves(input)) return false;
			for (const id of current) if (!input.removeAttachment(id)) return false;
			return target.length === 0 || input.addAttachments(target);
		}
		/** A native mutation may fail after changing some IDs; reconcile against the live editor. */
		function restoreDraftAttachments(input, current, target) {
			if (attachmentSwitchIsEmpty(current, target) || !supportsAttachmentMoves(input)) return;
			try {
				const expected = new Set(current);
				for (const id of input.state.getSnapshot().attachmentIds) if (!expected.has(id)) input.removeAttachment(id);
				const present = new Set(input.state.getSnapshot().attachmentIds);
				const missing = current.filter((id) => !present.has(id));
				if (missing.length > 0) input.addAttachments(missing);
			} catch {}
		}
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
		/** Keep stored metadata when the editor cannot expose it for the same text. */
		function snapshotForSave(draft, occurrences, command, stored, native) {
			const currentOccurrences = native?.text === draft ? native.references : occurrences;
			const parsed = Array.isArray(currentOccurrences) ? currentOccurrences.map(readOccurrence).filter((reference) => reference !== void 0).sort((a, b) => a.offset - b.offset) : void 0;
			const references = parsed !== void 0 && planReferenceInsertion(draft, parsed) !== void 0 ? parsed : draft === stored?.text ? stored.references : [];
			const quotes = readDraftQuotes(native?.text === draft ? native.quotes : draft === stored?.text ? stored.quotes : void 0, draft, references, command?.token.trimEnd().length);
			return {
				text: draft,
				references,
				...command === void 0 ? {} : { command },
				...quotes === void 0 ? {} : { quotes }
			};
		}
		/** Seed a separator only where the host would otherwise add one permanently (e.g. "@file,"). */
		function planReferenceInsertion(text, source) {
			const references = [...source].sort((a, b) => a.offset - b.offset);
			const entries = [];
			let previousEnd = 0;
			let seedText = "";
			let padding = 0;
			for (const reference of references) {
				const end = reference.offset + reference.length;
				if (!Number.isInteger(reference.offset) || !Number.isInteger(reference.length) || reference.offset < previousEnd || reference.length <= 0 || end > text.length || reference.length !== reference.clipboardText.length || text.slice(reference.offset, end) !== reference.clipboardText) return void 0;
				const removePadding = text.slice(end, end + 1) !== " ";
				entries.push({
					reference,
					seedOffset: reference.offset + padding,
					removePadding
				});
				seedText += text.slice(previousEnd, end) + (removePadding ? " " : "");
				if (removePadding) padding += 1;
				previousEnd = end;
			}
			return {
				seedText: seedText + text.slice(previousEnd),
				entries
			};
		}
		function loadPlan(snapshot, editor) {
			if (editor.input === void 0 && (snapshot.references.length > 0 || typeof editor.actions?.setDraft !== "function")) return void 0;
			if (snapshot.command !== void 0 && (editor.input === void 0 || editor.triggers === void 0)) return void 0;
			if (snapshot.quotes !== void 0 && typeof editor.input?.setDraft === "function" && readNativeSnapshot(editor.input) !== void 0) return {
				native: editor.input,
				quotes: snapshot.quotes
			};
			const plan = planReferenceInsertion(snapshot.text, snapshot.references);
			if (plan?.entries.some((entry) => entry.removePadding) && typeof editor.actions?.insertText !== "function") return void 0;
			return plan;
		}
		function canLoadDraft(snapshot, editor) {
			return loadPlan(snapshot, editor) !== void 0;
		}
		/** Work right-to-left: each restored chip collapses to one editor position. */
		function restoreReferences(plan, editor) {
			const { input, actions } = editor;
			if (input === void 0) return plan.entries.length === 0;
			for (let i = plan.entries.length - 1; i >= 0; i--) {
				const { reference, seedOffset: start, removePadding } = plan.entries[i];
				const { draftRev } = input.state.getSnapshot();
				if (!input.insertReference(reference, {
					start,
					end: start + reference.length,
					draftRev
				})) return false;
				if (removePadding && actions?.insertText?.("", {
					start: start + 1,
					end: start + 2,
					draftRev: input.state.getSnapshot().draftRev
				}) !== true) return false;
			}
			return true;
		}
		/** Keep resolving the slash command only while this draft and its written revision still own the editor. */
		function restoreClaim(command, input, triggers, owner, notifyFailure) {
			const token = command.token.trimEnd();
			const expectedRevision = input.state.getSnapshot().draftRev;
			const restoring = {
				revision: expectedRevision,
				command
			};
			restoringCommands.set(input, restoring);
			const signal = owner.begin();
			triggers.resolveClaim(token, signal).then((claim) => {
				if (signal.aborted || !owner.isCurrent() || restoringCommands.get(input) !== restoring) return;
				const current = input.state.getSnapshot();
				if (claim === void 0 || current.draftRev !== expectedRevision || current.phase !== "plain" || !input.beginCommand(claim, {
					start: 0,
					end: token.length,
					draftRev: expectedRevision
				})) notifyFailure();
				else if (restoringCommands.get(input) === restoring) restoringCommands.delete(input);
			}).catch(() => {
				if (!signal.aborted) notifyFailure();
			});
		}
		/** Check both native node types before the caller commits the draft switch. */
		function matchesRestoredDocument(restored, expected, quotes) {
			if (restored?.text !== expected.text || restored.references.length !== expected.references.length) return false;
			const references = restored.references.map(readOccurrence).filter((reference) => reference !== void 0).sort((a, b) => a.offset - b.offset);
			if (references.length !== expected.references.length || !references.every((reference, index) => {
				const target = expected.references[index];
				return reference.source === target.source && reference.ref === target.ref && reference.offset === target.offset && reference.length === target.length && reference.clipboardText === target.clipboardText;
			})) return false;
			return JSON.stringify(readDraftQuotes(restored.quotes, restored.text, references)) === JSON.stringify(quotes);
		}
		/** Replace the editor contents; leave selection, focus, and rollback policy to the caller. */
		function loadDraftSnapshot(snapshot, editor, owner, reportReferenceFailure = true) {
			const plan = loadPlan(snapshot, editor);
			if (plan === void 0) return false;
			const { input, actions, triggers, notifyFailure } = editor;
			if (input !== void 0) restoringCommands.delete(input);
			if ("native" in plan) {
				let restored;
				try {
					plan.native.setDraft({
						text: snapshot.text,
						references: snapshot.references,
						quotes: plan.quotes
					});
					restored = readNativeSnapshot(plan.native);
				} catch {}
				if (!matchesRestoredDocument(restored, snapshot, plan.quotes)) {
					if (reportReferenceFailure) notifyFailure();
					return false;
				}
			} else {
				if (input === void 0) actions?.setDraft?.(plan.seedText);
				else input.setDraft(plan.seedText);
				if (!restoreReferences(plan, editor)) {
					input?.setDraft(snapshot.text);
					if (reportReferenceFailure) notifyFailure();
					return false;
				}
				if (snapshot.quotes !== void 0 && reportReferenceFailure) notifyFailure();
			}
			if (snapshot.command !== void 0 && input !== void 0 && triggers !== void 0) restoreClaim(snapshot.command, input, triggers, owner, notifyFailure);
			return true;
		}
		//#endregion
		//#region src/client/refine.ts
		/**
		* The refine flow, as store transitions. A draft goes to the host; the reply either rewrites
		* the composer or fails. While DSH's native card collects answers, the request stays in flight.
		* The composer button and the status bubble both drive refines through these functions.
		*
		* @module dsh-easy-prompt/client/refine
		*/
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
		/** End the refine as failed without changing the draft or discarding the inputs for Retry. */
		function fail(sessionId, message) {
			const latest = storeFor(sessionId);
			latest.phase = "error";
			latest.sendIntent = null;
			latest.error = message;
			latest.controller = null;
			notify(sessionId);
		}
		/** Generated slashes and quoted blocks keep native composer behavior; do not auto-submit them. */
		function isPlainMessage(text) {
			const trimmed = text.trimStart();
			return trimmed !== "" && !trimmed.startsWith("/") && !/^[ \t]*>/mu.test(text);
		}
		/** Inline native quotes need not start a Markdown line; use the editor's semantic document. */
		function hasNoNativeQuotes(source, actions, text) {
			const native = readNativeSnapshot(source);
			if (native !== void 0) return native.text === text && (native.quotes === void 0 || Array.isArray(native.quotes) && native.quotes.length === 0);
			return typeof source?.insertQuote !== "function" && typeof actions?.insertQuote !== "function";
		}
		/** Finish a single write, whether the original composer is mounted or detached. */
		function writeResult(sessionId, state, actions) {
			const text = state.enhanced;
			const report = state.meta?.mode;
			const mode = isOneOf(report, MODE_VALUES) ? report : state.attempt?.mode ?? null;
			state.phase = "done";
			state.baseline = null;
			state.sendIntent = null;
			state.error = null;
			actions.setDraft(text);
			state.lastApplied = {
				text,
				mode
			};
			notify(sessionId);
		}
		/**
		* Read the original native Session input, never the selected Session or the last UI render.
		* If its snapshot is unavailable, keep the result pending for the mounted composer.
		*/
		function submitDetachedResult(sessionId) {
			const state = storeFor(sessionId);
			const intent = state.sendIntent;
			const baseline = state.baseline;
			if (state.phase !== "pending" || state.actions !== null || intent === null || !intent.eligible || intent.waitForMountedComposer === true) return;
			if (!refineAndSendEnabled()) {
				intent.eligible = false;
				return;
			}
			if (!isPlainMessage(state.enhanced)) {
				intent.eligible = false;
				return;
			}
			const actions = baseline?.owner?.deref();
			const source = intent.source?.deref();
			if (baseline === null || actions === void 0 || source === void 0 || !matchesLiveSendDraft(sessionId, baseline, source, actions)) {
				intent.eligible = false;
				return;
			}
			const enhanced = state.enhanced;
			const authorization = refineSendAuthorizationRevision();
			intent.eligible = false;
			writeResult(sessionId, state, actions);
			const revision = actions.captureInsertion?.().draftRev;
			if (revision !== void 0 && matchesLiveSendDraft(sessionId, {
				...baseline,
				text: enhanced,
				revision
			}, source, actions) && authorization === refineSendAuthorizationRevision()) actions.submit?.();
		}
		/** Store the result of `/improve` or report its failure. */
		function settle(sessionId, data, t) {
			if (data.ok === true && typeof data.text === "string" && data.text !== "") {
				const latest = storeFor(sessionId);
				latest.enhanced = data.text;
				latest.meta = data.meta !== void 0 ? data.meta : null;
				if (data.meta?.nativeQuestionShown === true && latest.sendIntent !== null) latest.sendIntent.waitForMountedComposer = true;
				latest.phase = "pending";
				latest.controller = null;
				recordRefineSuccess(sessionId);
				notify(sessionId);
				submitDetachedResult(sessionId);
				return;
			}
			fail(sessionId, failureText(data, t));
		}
		/** Settle only the current request, including when a transport replies after cancellation. */
		async function send$1(sessionId, controller, body, t) {
			try {
				const data = await postImprove(body, controller.signal);
				if (storeFor(sessionId).controller !== controller) return;
				if (controller.signal.aborted) fail(sessionId, t("err_ABORTED"));
				else settle(sessionId, data, t);
			} catch (error) {
				if (storeFor(sessionId).controller === controller) fail(sessionId, transportFailureText(error, t));
			}
		}
		/** Save a comparison point without keeping a detached composer's actions alive. */
		function draftBaseline(sessionId, text, revision, attachmentIds, actions) {
			return {
				text,
				revision,
				attachmentIds: [...attachmentIds],
				selectionVersion: draftSelectionVersion(sessionId),
				owner: revision !== void 0 && actions !== null ? new WeakRef(actions) : void 0
			};
		}
		function sameDraftContent(expected, actual) {
			return expected.text === actual.text && expected.attachmentIds.length === actual.attachmentIds.length && expected.attachmentIds.every((id, index) => id === actual.attachmentIds[index]);
		}
		function nativeDraft(source) {
			try {
				const input = source?.state.getSnapshot();
				if (input !== void 0 && typeof input.draft === "string" && Array.isArray(input.attachmentIds)) return {
					text: input.draft,
					revision: input.draftRev,
					attachmentIds: input.attachmentIds,
					phase: input.phase,
					noReferences: Array.isArray(input.occurrences) && input.occurrences.length === 0
				};
			} catch {}
		}
		/** DSH freezes the editor during native submission, not while the agent is replying. */
		function isRefineInputLocked(phase) {
			return phase === "adjudicating" || phase === "submitting" || phase === "sending";
		}
		/** Prefer the live input over a rendered phase; use the latter only on hosts without the service. */
		function canRefineInput(source, frozen = false) {
			if (source === void 0) return !frozen;
			try {
				const phase = source.state.getSnapshot().phase;
				return typeof phase === "string" && !isRefineInputLocked(phase);
			} catch {
				return false;
			}
		}
		/** Auto-send requires the same selection, a fresh plain draft with no native nodes, and the same shell revision. */
		function matchesLiveSendDraft(sessionId, expected, source, actions) {
			const live = nativeDraft(source);
			return live?.phase === "plain" && live.noReferences && expected.revision !== void 0 && live.revision === expected.revision && expected.selectionVersion === draftSelectionVersion(sessionId) && sameDraftContent(expected, live) && actions.captureInsertion?.().draftRev === expected.revision && hasNoNativeQuotes(source, actions, live.text);
		}
		/** A recreated shell has a new revision counter, so compare its restored text. */
		function draftMatches(sessionId, baseline, text, revision, attachmentIds, actions) {
			return baseline !== null && baseline.selectionVersion === draftSelectionVersion(sessionId) && sameDraftContent(baseline, {
				text,
				revision,
				attachmentIds
			}) && (baseline.owner?.deref() !== actions || baseline.revision === revision);
		}
		/** Apply through the committed composer only. A click explicitly permits replacing an edited draft. */
		function applyRefine(sessionId, text, revision, actions, explicit = false) {
			const state = storeFor(sessionId);
			if (state.phase !== "pending" || state.actions !== actions) return false;
			if (!canRefineInput(state.inputSource, state.mountedDraft?.frozen)) return false;
			const liveRevision = actions.captureInsertion?.().draftRev;
			if (revision !== void 0 && liveRevision !== void 0 && revision !== liveRevision) return false;
			if (!explicit) {
				const live = state.inputSource === void 0 ? state.mountedDraft : nativeDraft(state.inputSource);
				if (live == null || live.text !== text || live.revision !== revision || !draftMatches(sessionId, state.baseline, live.text, live.revision, live.attachmentIds, actions)) return false;
			}
			writeResult(sessionId, state, actions);
			return true;
		}
		/**
		* Send one draft to the host and hold the result for the mounted composer.
		*
		* Shared by the composer buttons, guided edits and failure Retry, so all follow the same state
		* transitions: busy -> pending (result ready to apply) or busy -> error (draft untouched).
		* A slash-command draft with no body is ignored.
		*
		* @param sessionId - the session whose composer is rewritten.
		* @param text - the draft to enhance, kept if the request needs a retry.
		* @param baseline - composer draft that may be replaced automatically.
		* @param t - localized copy lookup for failure messages.
		* @param options - the mode, optional feedback, or explicit send intent.
		*/
		function runImprove(sessionId, text, baseline, t, options = {}) {
			if (splitCommand(text).body === "") return;
			const mode = options.mode ?? null;
			const feedback = options.feedback?.trim() ?? "";
			const current = storeFor(sessionId);
			if (!canRefineInput(current.inputSource, current.mountedDraft?.frozen)) return;
			const origin = current.inputSource === void 0 ? void 0 : new WeakRef(current.inputSource);
			const serialize = current.serialize;
			const controller = new AbortController();
			current.controller = controller;
			current.phase = "busy";
			current.error = null;
			current.attempt = {
				text,
				feedback,
				mode,
				doneBubbleOwner: null
			};
			current.baseline = baseline;
			current.sendIntent = feedback === "" ? options.sendIntent ?? null : null;
			current.meta = null;
			current.enhanced = "";
			notify(sessionId);
			const attachmentIds = baseline.attachmentIds;
			(async () => {
				let attachments = [];
				try {
					if (attachmentIds.length > 0 && serialize !== null) attachments = await serialize(attachmentIds);
				} catch {
					if (current.controller === controller) fail(sessionId, controller.signal.aborted ? t("err_ABORTED") : t("err_ATTACHMENTS"));
					return;
				}
				if (current.controller !== controller || controller.signal.aborted) return;
				const source = current.inputSource ?? origin?.deref();
				if (origin !== void 0 && source === void 0 || !canRefineInput(source, current.mountedDraft?.frozen)) {
					fail(sessionId, t("err_INPUT_LOCKED"));
					return;
				}
				if (options.retryStillMatches?.() === false) {
					fail(sessionId, t("retryDraftChanged"));
					return;
				}
				await send$1(sessionId, controller, {
					sessionId,
					text,
					...feedback !== "" ? { feedback } : {},
					...mode !== null ? { mode } : {},
					...attachments.length > 0 ? { attachments } : {},
					...nativeQuestionsAvailable() ? {
						nativeQuestions: true,
						...current.sendIntent?.eligible === true ? { sendAfterRefine: true } : {}
					} : {}
				}, t);
			})();
		}
		function mountedRetryDraft(current) {
			if (current.actions === null) return void 0;
			if (current.inputSource !== void 0) return nativeDraft(current.inputSource);
			const committed = current.mountedDraft;
			const revision = current.actions.captureInsertion?.().draftRev;
			if (committed === null || revision !== void 0 && revision !== committed.revision) return void 0;
			return committed;
		}
		/** Retry the original inputs only after checking the current draft; never inherit auto-send. */
		function retryRefine(sessionId, t) {
			const current = storeFor(sessionId);
			const attempt = current.attempt;
			const original = current.baseline;
			if (current.phase !== "error" || attempt === null || original === null || current.actions === null) return;
			if (!canRefineInput(current.inputSource, current.mountedDraft?.frozen)) return;
			const live = mountedRetryDraft(current);
			if (live === void 0 || live.text !== attempt.text || !sameDraftContent(original, live)) {
				fail(sessionId, t("retryDraftChanged"));
				return;
			}
			const baseline = draftBaseline(sessionId, live.text, live.revision, live.attachmentIds, current.actions);
			const originalSource = current.inputSource;
			runImprove(sessionId, attempt.text, baseline, t, {
				mode: attempt.mode,
				feedback: attempt.feedback,
				retryStillMatches: () => {
					const latest = current.actions === null ? nativeDraft(originalSource) : mountedRetryDraft(current);
					return latest !== void 0 && sameDraftContent(baseline, latest);
				}
			});
		}
		/** Abort the session's running request and show the cancelled failure bubble. */
		function cancelRefine(sessionId, t) {
			const current = storeFor(sessionId);
			if (current.controller !== null) {
				current.controller.abort();
				fail(sessionId, t("err_ABORTED"));
			}
		}
		//#endregion
		//#region src/client/mounted-refine-result.ts
		/** Apply pending results only through the mounted composer that produced their baseline. */
		/** Bridge the mounted composer to sibling slots and apply pending refinements in it. */
		function useMountedRefineResult({ state, sessionId, actions, inputSource, serializeAttachments, draft, revision, attachmentIds, frozen, canSend }) {
			const pending = state?.phase === "pending";
			const conflict = pending && sessionId !== void 0 && !draftMatches(sessionId, state.baseline, draft, revision, attachmentIds, actions);
			react.default.useLayoutEffect(() => {
				if (state === null) return void 0;
				state.actions = actions;
				state.inputSource = inputSource;
				state.mountedDraft = {
					text: draft,
					revision,
					attachmentIds,
					frozen
				};
				state.serialize = serializeAttachments ?? null;
				return () => {
					if (state.actions !== actions) return;
					state.actions = null;
					state.inputSource = void 0;
					state.mountedDraft = null;
					state.serialize = null;
				};
			}, [
				state,
				actions,
				inputSource,
				draft,
				revision,
				attachmentIds,
				frozen,
				serializeAttachments
			]);
			const writtenResult = react.default.useRef(null);
			react.default.useLayoutEffect(() => () => {
				writtenResult.current = null;
				if (state?.sendIntent != null && state.baseline?.owner?.deref() === actions && !hasNativeQuestion(sessionId) && shouldRevokeSendIntentOnUnmount(sessionId)) state.sendIntent.eligible = false;
			}, [
				state,
				actions,
				sessionId
			]);
			react.default.useLayoutEffect(() => {
				if (state === null || sessionId === void 0 || actions === null) return;
				const navigationRevision = refineNavigationRevision(sessionId);
				const written = writtenResult.current;
				writtenResult.current = null;
				if (written !== null && written.navigationRevision === navigationRevision && canSend && state.phase === "done" && state.actions === actions && written.draft.owner?.deref() === actions && draftMatches(sessionId, written.draft, draft, revision, attachmentIds, actions) && actions.captureInsertion?.().draftRev === revision && (inputSource === void 0 || matchesLiveSendDraft(sessionId, written.draft, inputSource, actions)) && written.authorization === refineSendAuthorizationRevision()) actions.submit?.();
				const intent = state.sendIntent;
				const baseline = state.baseline;
				if (intent !== null && (!canSend || baseline?.owner?.deref() !== actions || !draftMatches(sessionId, baseline, draft, revision, attachmentIds, actions) || inputSource !== void 0 && !matchesLiveSendDraft(sessionId, baseline, inputSource, actions))) intent.eligible = false;
				if (!pending || conflict || frozen) return;
				const enhanced = state.enhanced;
				const sendAfterWrite = intent?.eligible === true && isPlainMessage(enhanced);
				const authorization = refineSendAuthorizationRevision();
				if (!applyRefine(sessionId, draft, revision, actions)) return;
				if (!sendAfterWrite || navigationRevision === void 0 || baseline === null) return;
				const writtenRevision = actions.captureInsertion?.().draftRev;
				if (writtenRevision !== void 0) writtenResult.current = {
					draft: {
						...baseline,
						text: enhanced,
						revision: writtenRevision
					},
					navigationRevision,
					authorization
				};
			}, [
				state,
				sessionId,
				actions,
				inputSource,
				pending,
				conflict,
				frozen,
				draft,
				revision,
				attachmentIds,
				canSend
			]);
			return {
				pending,
				conflict
			};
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
		* @param showAutomatically - checks the live draft before automatically opening the panel.
		*/
		async function send(sessionId, request, t, showAutomatically) {
			const state = storeFor(sessionId).inspiration;
			state.controller?.abort();
			const controller = new AbortController();
			state.controller = controller;
			state.generating = request === INSPIRATION_REQUEST.more || !state.current || state.prompts.length === 0;
			state.error = null;
			notify(sessionId);
			let reply = null;
			let error = null;
			try {
				const data = await postJson(POST.inspiration, {
					sessionId,
					request
				}, controller.signal);
				reply = parseReply(data);
				if (reply === null) error = failureText(data, t);
			} catch (failure) {
				error = transportFailureText(failure, t);
			}
			if (state.controller !== controller || controller.signal.aborted) return;
			state.controller = null;
			state.generating = false;
			state.error = showAutomatically === void 0 || state.open ? error : null;
			if (reply !== null) {
				apply$1(state, reply.key, reply.prompts);
				if (!state.open && state.prompts.length > 0 && state.dismissedKey !== state.key && showAutomatically?.() === true) state.open = true;
			}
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
			closeInspiration(state);
			notify(sessionId);
		}
		function closeInspiration(state) {
			if (state.open && !state.waitingForReply) state.dismissedKey = state.key;
			state.open = false;
			state.waitingForReply = false;
			state.controller?.abort();
			state.controller = null;
			state.generating = false;
			state.error = null;
		}
		/**
		* A new turn started: the prompts belong to the reply before it. Close the popover and hold
		* the made prompts back until the host confirms them for the point the user asks about.
		*
		* @param sessionId - the session.
		*/
		function retireInspiration(sessionId) {
			const state = storeFor(sessionId).inspiration;
			closeInspiration(state);
			state.current = false;
			notify(sessionId);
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
			await send(sessionId, INSPIRATION_REQUEST.get, t, () => draft().trim() === "");
		}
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
		* and either cancels while busy. Clicking the star on the unchanged last result first asks
		* for feedback, without changing the toolbar.
		*
		* On an empty composer a click opens the inspiration prompts instead (inspiration.ts), and a click
		* while they are open closes them. The empty composer uses a bulb instead of the mode glyph,
		* or an X while the panel is open. Without a finished reply the same button opens an explanation.
		*/
		function ImproveButton(props) {
			const t = props.t;
			const sessionId = props.sessionId;
			useSessionState(sessionId);
			const modeState = useModeState(sessionId);
			const slide = useModeSlide(sessionId);
			const draft = readDraft(props);
			const attachmentIds = readAttachmentIds(props);
			const rawRevision = props.useInput?.((input) => input?.draftRev);
			const revision = typeof rawRevision === "number" ? rawRevision : void 0;
			const inputPhase = props.useInput?.((input) => input?.phase) ?? props.input?.phase;
			const hasNoReferences = props.useInput?.((input) => {
				const occurrences = input?.occurrences;
				return Array.isArray(occurrences) && occurrences.length === 0;
			}) === true;
			const frozen = isRefineInputLocked(inputPhase);
			const split = splitCommand(draft);
			const commandOnly = split.command !== "" && split.body === "";
			const blocked = split.body === "";
			const state = sessionId !== void 0 ? storeFor(sessionId) : null;
			const busy = state !== null && state.phase === "busy";
			const activity = readActivity(props);
			const inspirationMode = !busy && draft.trim() === "";
			const actions = props.inputActions ?? null;
			const inputSource = props.inputSource;
			const canSend = modeState.refineAndSend && inputPhase === "plain" && hasNoReferences && isPlainMessage(draft) && revision !== void 0 && typeof actions?.captureInsertion === "function" && typeof actions.submit === "function" && hasNoNativeQuotes(inputSource, actions, draft);
			const { pending, conflict } = useMountedRefineResult({
				state,
				sessionId,
				actions,
				inputSource,
				serializeAttachments: props.serializeAttachments,
				draft,
				revision,
				attachmentIds,
				frozen,
				canSend
			});
			const rootRef = react.default.useRef(null);
			const feedback = useFeedbackPopover(rootRef, {
				sessionId,
				actions,
				result: state?.lastApplied,
				draft,
				blocked: busy || pending || frozen
			});
			const { open: feedbackOpen, show: showFeedback, close: closeFeedback } = feedback;
			const noReplyYet = activity.blank || activity.running;
			const isDisabled = pending || !busy && (actions === null || !inspirationMode && (blocked || frozen));
			const sendDisabled = !modeState.refineAndSend || !busy && (pending || !canSend);
			const onSend = () => {
				if (sendDisabled || sessionId === void 0 || state === null || actions === null || revision === void 0) return;
				if (state.phase === "busy") {
					cancelRefine(sessionId, t);
					return;
				}
				if (busy || actions?.captureInsertion?.().draftRev !== revision) return;
				const baseline = draftBaseline(sessionId, draft, revision, attachmentIds, actions);
				if (inputSource !== void 0 && !matchesLiveSendDraft(sessionId, baseline, inputSource, actions)) return;
				closeFeedback();
				dismissOnboarding();
				runImprove(sessionId, draft, baseline, t, {
					mode: modeState.mode,
					sendIntent: {
						eligible: true,
						...inputSource === void 0 ? {} : { source: new WeakRef(inputSource) }
					}
				});
			};
			const onClick = react.default.useCallback((event) => {
				if (event !== void 0 && slide.endsSlide(event)) return;
				if (isDisabled) return;
				if (feedbackOpen) {
					closeFeedback();
					return;
				}
				dismissOnboarding();
				if (sessionId === void 0 || actions === null) return;
				const latest = storeFor(sessionId);
				if (latest.phase === "busy") {
					cancelRefine(sessionId, t);
					return;
				}
				if (busy || latest.phase === "pending") return;
				if (draft.trim() === "") {
					clickInspiration(sessionId, t, noReplyYet);
					return;
				}
				const applied = latest.lastApplied;
				if (applied?.text === draft) {
					if (canRefineInput(inputSource, frozen) && showFeedback({
						sessionId,
						actions,
						result: applied
					})) slide.dismiss();
					return;
				}
				runImprove(sessionId, draft, draftBaseline(sessionId, draft, revision, attachmentIds, actions), t, { mode: modeState.mode });
			}, [
				sessionId,
				actions,
				draft,
				revision,
				attachmentIds,
				t,
				modeState.mode,
				slide.endsSlide,
				slide.dismiss,
				isDisabled,
				feedbackOpen,
				closeFeedback,
				showFeedback,
				inputSource,
				frozen,
				busy,
				noReplyYet
			]);
			const confirmFeedback = ({ sessionId, actions, result }, feedbackText) => {
				const latest = storeFor(sessionId);
				if (latest.phase === "busy" || latest.phase === "pending" || latest.lastApplied !== result) return;
				const liveRevision = actions.captureInsertion?.().draftRev;
				if (revision !== void 0 && liveRevision !== void 0 && revision !== liveRevision) return;
				runImprove(sessionId, draft, draftBaseline(sessionId, draft, revision, attachmentIds, actions), t, {
					mode: result.mode,
					feedback: feedbackText
				});
			};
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
			const title = modeState.switchable ? action + "\n" + t("starDragHintGeneric") : action;
			const starSwitchable = modeState.switchable && !pending && !feedbackOpen;
			react.default.useEffect(() => {
				if (starSwitchable) claimOnboarding();
			}, [starSwitchable]);
			const { refineShortcut, refineAndSendShortcut } = modeState;
			useComposerShortcut(onClick, refineShortcut, !isDisabled, rootRef);
			useComposerShortcut(onSend, refineAndSendShortcut, !sendDisabled && refineAndSendShortcut !== refineShortcut, rootRef);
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
			const { onPointerEnter: openModeBarOnStar, ...pointerHandlers } = slide.handlers;
			const toolbar = react.default.createElement("div", {
				ref: rootRef,
				className: "dsep-root",
				"data-busy": busy ? "true" : "false",
				"data-mode": modeState.mode,
				"data-split": modeState.refineAndSend ? "true" : void 0,
				"data-send-busy": busy && state?.sendIntent?.eligible === true ? "true" : void 0,
				"data-inspiration": inspirationMode && !isDisabled ? inspirationOpen ? "open" : noReplyYet ? void 0 : "ready" : void 0,
				"data-armed": !inspirationMode && !isDisabled ? "true" : void 0,
				...pointerHandlers,
				onPointerDown: (event) => {
					const target = event.target;
					const inSend = target?.closest?.(".dsep-send");
					const inModeBar = target?.closest?.(".dsep-slide");
					if (!busy && !feedbackOpen && !inSend && !inModeBar) slide.handlers.onPointerDown(event);
				}
			}, react.default.createElement("button", {
				...feedback.trigger,
				type: "button",
				className: "dsep-btn",
				onMouseDown: keepComposerFocus,
				disabled: isDisabled,
				"aria-label": busy ? t("buttonTitleBusy") : inspirationMode ? t("inspirationAria") : t("buttonAria"),
				"aria-expanded": inspirationMode ? inspirationOpen : state?.lastApplied?.text === draft ? feedbackOpen : void 0,
				"data-mode": modeState.mode,
				title,
				onPointerEnter: feedbackOpen ? void 0 : openModeBarOnStar,
				onPointerLeave: slide.hover.onPointerLeave,
				onClick
			}, inspirationMode ? InspirationIcon(inspirationOpen) : ModeIcon("dsep-icon", modeState.mode)), modeState.refineAndSend ? react.default.createElement("button", {
				type: "button",
				className: "dsep-send",
				onMouseDown: keepComposerFocus,
				disabled: sendDisabled,
				"aria-label": t(busy ? "buttonTitleBusy" : "buttonSend"),
				title: t("buttonSend"),
				onClick: onSend
			}, SendIcon()) : null, slide.bar !== null ? SlideBar({
				view: slide.bar,
				t,
				hover: slide.hover
			}) : null);
			return react.default.createElement(react.default.Fragment, null, toolbar, feedback.render(t, confirmFeedback));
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
			const label = t({
				running: "sidebarRefineRunning",
				waiting: "sidebarRefineWaiting",
				unread: "sidebarRefineUnread",
				error: "sidebarRefineError"
			}[activity]);
			return react.default.createElement("span", {
				className: "dsep-sidebar-activity",
				"data-activity": activity,
				role: "img",
				"aria-label": label,
				title: label
			}, SidebarRefineIcon(activity));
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
			const attempt = state?.attempt ?? null;
			const [hiddenAttempt, setHiddenAttempt] = react.default.useState(null);
			react.default.useEffect(() => {
				if (sessionId === void 0 || attempt === null) return void 0;
				if (phase !== "done" && phase !== "error") return void 0;
				const ms = phase === "done" ? BUBBLE_DONE_MS : BUBBLE_ERROR_MS;
				const timer = window.setTimeout(() => {
					const current = storeFor(sessionId);
					if (current.attempt !== attempt || current.phase !== phase) return;
					if (phase === "done") setHiddenAttempt(attempt);
					else clear(sessionId);
				}, ms);
				return () => {
					window.clearTimeout(timer);
				};
			}, [
				sessionId,
				phase,
				attempt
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
			react.default.useEffect(() => {
				if (phase === "done" && attempt?.doneBubbleOwner === null) attempt.doneBubbleOwner = self;
			}, [
				phase,
				attempt,
				self
			]);
			const owner = attempt?.doneBubbleOwner ?? null;
			const bubble = bubbleFor(state, phase, phase === "done" && (attempt === hiddenAttempt || owner !== null && owner !== self), t);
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
			const canRetry = bubble?.kind === "error" && attempt !== null;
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
		//#region src/client/styles.ts
		/**
		* Plugin-owned CSS, scoped by a data attribute and torn down with the fiber.
		*
		* ## Material: a plain capsule in the host's own design tokens
		*
		* A click improves; hover, holding or sliding the star opens the mode bar (mode.ts), and at rest only the
		* glyph shows the mode, so the button carries no visible switch, hover expansion, glow or animated
		* light. It reuses the host's `--dsw-alias-*`
		* tokens (border, label, hover background — the same ones the composer toolbar uses)
		* so it follows the page in both themes. The pending-result actions share the plate.
		*
		* `.dsep-root` — the capsule (border + radius)
		*   `.dsep-btn`     — the improve action; the active mode's glyph in `currentColor`
		*   `.dsep-send`    — improve then submit; separated from the star by an inset rule
		*   `.dsep-apply` / `.dsep-divider` / `.dsep-revert` — apply or discard a pending result
		*
		* `.dsep-slide` — the mode bar a press on the star opens, floating in the page body above the star
		*   `.dsep-slide-thumb` — the plate under the selected segment; `.dsep-slide-seg` — one mode
		*
		* `.dsep-onboard` — the first-use window, floating above the composer by the star like the
		* status bubble (same surface, border and shadow tokens)
		*
		* @module dsh-easy-prompt/client/styles
		*/
		/** Hover/press fill for every half of the capsule: the host's interactive hover token. */
		const HOVER_BG = "var(--dsw-alias-interactive-bg-hover)";
		/** The star's rim while it holds a draft it can act on: the host's primary business colour. */
		const ARMED_RIM = "var(--dsw-alias-state-business-primary)";
		/** Keyboard focus ring: the host's primary business colour. */
		const FOCUS_RING = "inset 0 0 0 2px var(--dsw-alias-state-business-primary)";
		/**
		* Floating bubble shadow: the host's level-3 (floating layer) shadow. The fallback is the
		* value the bubble used before it adopted the token, for hosts that do not define it.
		*/
		const BUBBLE_SHADOW = "var(--dsw-shadow-lv3,0 4px 14px rgba(0,0,0,.18))";
		/** The host's primary button fill and its foreground label colour. */
		const PRIMARY_FILL = "var(--dsw-alias-button-primary-fill,var(--dsw-alias-state-business-primary))";
		const PRIMARY_LABEL = "var(--dsw-alias-label-primary-foreground,#fff)";
		/** The bar's padding: its frame less its border (the bar is border-box). */
		const SLIDE_PAD_PX = SLIDE.insetPx - SLIDE.borderPx;
		/**
		* The dock geometry the host's own queue panel uses (dsh-client-ui-conversation): its inset from the
		* card's sides, and how far it tucks under the card's top edge, so both docks line up the same way.
		*/
		const INSPIRATION_DOCK_INSET = "var(--dsh-composer-dock-inset,8px)";
		/** The dock panel's top corners: the host's large radius, as on its queue panel. */
		const INSPIRATION_RADIUS = "var(--dsw-radius-lg,12px)";
		/** Length of one Inspiration pop/burst; short enough to read the new prompts right away. */
		const SPARKLE_POP = "420ms cubic-bezier(.2,.8,.2,1) both";
		const SVG_CENTER = ";transform-box:fill-box;transform-origin:center";
		function planStroke(kind, row, start) {
			const part = `${kind}-${row}`;
			const dash = kind === "line" ? "6.3" : "5.2";
			return {
				parts: [`plan-${part}`],
				name: `plan-${part}`,
				timing: "3.6s ease-in-out",
				frames: `0%,${start}%{stroke-dashoffset:${dash};opacity:0}${start + 8}%,100%{stroke-dashoffset:0;opacity:1}`
			};
		}
		/** Each part uses its mode's full cycle; stagger within keyframes so every repeat resets together. */
		const GLYPH_MOTION = [
			{
				parts: ["standard-pen"],
				name: "standard-pen",
				timing: "2.4s ease-in-out",
				extra: SVG_CENTER,
				frames: "0%,15%{transform:translateY(-6px)}22%{transform:translateY(-4.5px)}31%{transform:translateY(-3.5px)}38%{transform:translateY(-2.2px)}48%,70%{transform:translateY(-1px)}82%,100%{transform:translateY(-6px)}"
			},
			{
				parts: ["standard-line-1"],
				name: "standard-line-1",
				timing: "2.4s ease-in-out",
				frames: "0%,4%{stroke-dashoffset:4;opacity:.2}15%,100%{stroke-dashoffset:0;opacity:1}"
			},
			{
				parts: ["standard-line-2"],
				name: "standard-line-2",
				timing: "2.4s ease-in-out",
				frames: "0%,20%{stroke-dashoffset:4;opacity:.2}31%,100%{stroke-dashoffset:0;opacity:1}"
			},
			{
				parts: ["standard-line-3"],
				name: "standard-line-3",
				timing: "2.4s ease-in-out",
				frames: "0%,37%{stroke-dashoffset:2.8;opacity:.2}48%,100%{stroke-dashoffset:0;opacity:1}"
			},
			...[
				1,
				2,
				3
			].flatMap((row, index) => [planStroke("line", row, 1 + index * 10), planStroke("check", row, 43 + index * 10)]),
			{
				parts: ["argument-pulse-top", "argument-pulse-bottom"],
				name: "argument-flow",
				timing: "1.8s linear",
				frames: "0%{stroke-dashoffset:10;opacity:0}6%{opacity:1}55%{stroke-dashoffset:-90;opacity:1}62%,100%{stroke-dashoffset:-100;opacity:0}"
			},
			{
				parts: ["argument-pulse-link"],
				name: "argument-link-flow",
				timing: "1.8s linear",
				frames: "0%,55%{stroke-dashoffset:36;opacity:0}58%{opacity:1}70%{stroke-dashoffset:-64;opacity:1}76%,100%{stroke-dashoffset:-100;opacity:0}"
			},
			{
				parts: ["argument-result"],
				name: "argument-result",
				timing: "1.8s ease-out",
				extra: SVG_CENTER,
				frames: "0%,70%{fill:transparent;transform:scale(1)}84%,100%{fill:currentColor;transform:scale(1.08)}"
			},
			{
				parts: ["argument-result-dot"],
				name: "argument-result-dot",
				timing: "1.8s ease-out",
				frames: "0%,70%{opacity:0}84%,100%{opacity:1}"
			}
		];
		const glyphPart = (part) => ".dsep-mode-" + part;
		const busyGlyphRules = GLYPH_MOTION.map(({ parts, name, timing, extra = "" }) => `${parts.map((part) => `.dsep-root[data-busy="true"] ${glyphPart(part)}`).join(",")}{animation:dsep-${name} ${timing} infinite${extra}}`);
		const glyphKeyframes = GLYPH_MOTION.map(({ name, frames }) => `@keyframes dsep-${name}{${frames}}`);
		const reducedMotionGlyphs = GLYPH_MOTION.flatMap(({ parts }) => parts.map(glyphPart)).join(",");
		const SIDEBAR_GLYPH_MOTION = [
			{
				part: "run-line-1",
				name: "sidebar-write-line-1",
				start: 0,
				end: 18
			},
			{
				part: "run-line-2",
				name: "sidebar-write-line-2",
				start: 15,
				end: 33
			},
			{
				part: "run-line-3",
				name: "sidebar-write-line-3",
				start: 30,
				end: 48
			},
			{
				part: "run-arrow-shaft",
				name: "sidebar-write-arrow-shaft",
				start: 43,
				end: 72
			},
			{
				part: "run-arrow-head",
				name: "sidebar-write-arrow-head",
				start: 68,
				end: 86
			}
		];
		const sidebarGlyphRules = SIDEBAR_GLYPH_MOTION.map(({ part, name }) => `.dsep-sidebar-running .dsep-sidebar-${part}{animation:dsep-${name} 2.4s ease-in-out infinite}`);
		const sidebarGlyphKeyframes = SIDEBAR_GLYPH_MOTION.map(({ name, start, end }) => `@keyframes dsep-${name}{0%,${String(start)}%{stroke-dashoffset:100;opacity:0}${String(end)}%,100%{stroke-dashoffset:0;opacity:1}}`);
		const reducedMotionSidebarGlyphs = SIDEBAR_GLYPH_MOTION.map(({ part }) => `.dsep-sidebar-${part}`).join(",");
		const css = [
			".dsep-root{position:relative;display:inline-flex;align-items:stretch;height:30px;box-sizing:border-box;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:999px;overflow:hidden;user-select:none;",
			"vertical-align:middle;flex:none;background:transparent;color:var(--dsw-alias-label-secondary);transition:border-color .15s}",
			".dsep-root[data-armed=\"true\"]{border-color:" + ARMED_RIM + "}",
			".dsep-btn,.dsep-send,.dsep-revert,.dsep-apply{display:inline-flex;align-items:center;justify-content:center;gap:5px;",
			"height:100%;box-sizing:border-box;border:0;outline:none;background:transparent;color:inherit;cursor:pointer;",
			"font:inherit;font-size:12px;line-height:1;white-space:nowrap;transition:background-color .15s,color .15s}",
			".dsep-btn,.dsep-send{flex:none;padding:0}",
			".dsep-btn{padding:0 12px}",
			".dsep-root[data-split=\"true\"] .dsep-btn{width:30px;padding:0}",
			".dsep-send{position:relative;width:24px;color:var(--dsw-alias-label-secondary)}",
			".dsep-send::before{content:\"\";position:absolute;left:0;top:7px;bottom:7px;width:1px;",
			"background:var(--dsw-alias-border-l2);pointer-events:none}",
			".dsep-send-icon{display:block;flex:none}",
			".dsep-revert,.dsep-apply{padding:0 10px}",
			".dsep-btn:hover:not(:disabled),.dsep-send:hover:not(:disabled),.dsep-revert:hover,.dsep-apply:hover:not(:disabled){background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-btn:focus-visible,.dsep-send:focus-visible,.dsep-revert:focus-visible,.dsep-apply:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-btn:disabled,.dsep-send:disabled,.dsep-apply:disabled{cursor:default;color:var(--dsw-alias-label-tertiary)}",
			".dsep-icon{width:14px;height:14px;flex:none;display:block}",
			".dsep-capsule-icon{display:block;flex:none}",
			".dsep-root[data-mode]{touch-action:pan-y;-webkit-touch-callout:none}",
			".dsep-slide{position:fixed;z-index:2000;display:flex;box-sizing:border-box;width:" + String(SLIDE_BAR_WIDTH_PX) + "px;",
			"height:" + String(SLIDE.heightPx) + "px;padding:" + String(SLIDE_PAD_PX) + "px;border:" + String(SLIDE.borderPx) + "px solid var(--dsw-alias-border-l2);border-radius:999px;",
			"background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));box-shadow:" + BUBBLE_SHADOW + ";color:var(--dsw-alias-label-secondary);",
			"font-size:12px;line-height:1;pointer-events:none;user-select:none;animation:dsep-slide-in 160ms cubic-bezier(.2,.8,.2,1) both}",
			".dsep-slide[data-source=\"hover\"]{pointer-events:auto}",
			".dsep-slide-thumb{position:absolute;top:" + String(SLIDE_PAD_PX) + "px;bottom:" + String(SLIDE_PAD_PX) + "px;left:" + String(SLIDE_PAD_PX) + "px;",
			"width:" + String(SLIDE.segmentPx) + "px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);transition:transform 140ms cubic-bezier(.2,.8,.2,1)}",
			".dsep-slide-seg{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;",
			"width:" + String(SLIDE.segmentPx) + "px;white-space:nowrap;transition:color .12s;border:0;outline:none;padding:0;margin:0;",
			"background:transparent;color:inherit;font:inherit;appearance:none;cursor:default}",
			".dsep-slide[data-source=\"hover\"] .dsep-slide-seg{cursor:pointer}",
			".dsep-slide-seg:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-slide-seg[data-selected=\"true\"]{color:var(--dsw-alias-label-primary);font-weight:500}",
			".dsep-slide-icon{width:14px;height:14px;flex:none;display:block}",
			".dsep-root[data-busy=\"true\"] .dsep-btn{cursor:progress;color:var(--dsw-alias-state-business-primary)}",
			".dsep-root[data-busy=\"true\"] .dsep-send{cursor:progress;color:var(--dsw-alias-label-secondary)}",
			".dsep-root[data-send-busy=\"true\"] .dsep-send{color:var(--dsw-alias-state-business-primary)}",
			...busyGlyphRules,
			".dsep-sidebar-activity{display:inline-flex;flex:none;color:var(--dsw-alias-label-secondary,currentColor)}",
			".dsep-sidebar-activity>svg{display:block;width:12px;height:12px;overflow:visible}",
			".dsep-sidebar-running{color:var(--dsw-alias-state-business-primary)}",
			".dsep-sidebar-activity[data-activity=\"waiting\"]{color:var(--dsw-alias-state-warn-primary)}",
			".dsep-sidebar-activity[data-activity=\"unread\"]{color:var(--dsw-alias-state-success-primary)}",
			".dsep-sidebar-activity[data-activity=\"error\"]{color:var(--dsw-alias-state-error-primary)}",
			...sidebarGlyphRules,
			".dsep-divider{width:1px;align-self:stretch;margin:7px 0;background:var(--dsw-alias-border-l2);pointer-events:none}",
			".dsep-feedback{position:absolute;right:0;bottom:var(--dsh-composer-stack-gap,6px);z-index:2;",
			"box-sizing:border-box;width:min(374px,100%);padding:8px 10px 10px;user-select:text;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-elevated,var(--dsw-alias-bg-base));",
			"color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.4;box-shadow:" + BUBBLE_SHADOW + ";",
			"animation:dsep-bar-in 160ms cubic-bezier(.2,.8,.2,1) both}",
			".dsep-feedback-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}",
			".dsep-feedback h3{margin:0;font:inherit;font-weight:600}",
			".dsep-feedback textarea{display:block;box-sizing:border-box;width:100%;resize:none;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);",
			"border-radius:8px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit;line-height:1.4}",
			".dsep-feedback-actions{display:flex;justify-content:flex-end;margin-top:7px}",
			".dsep-feedback button{border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;cursor:pointer}",
			".dsep-feedback-close{display:grid;place-items:center;width:24px;height:24px;padding:0}",
			".dsep-feedback-close:hover{background:" + HOVER_BG + "}",
			".dsep-feedback textarea:focus-visible,.dsep-feedback button:focus-visible{outline:2px solid " + ARMED_RIM + ";outline-offset:2px}",
			".dsep-feedback-actions button{padding:4px 10px;background:" + PRIMARY_FILL + ";color:" + PRIMARY_LABEL + "}",
			".dsep-feedback-actions button:disabled{opacity:.45;cursor:default}",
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
			".dsep-set-dedicated{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 12px;padding:12px 0 12px 4px;border-top:.5px solid var(--dsw-alias-border-l2)}",
			".dsep-set-dedicated>.dsep-set-field{flex:1 1 280px;max-width:420px}",
			".dsep-set-dedicated>.dsep-set-effort-field{flex-basis:160px;max-width:200px}",
			".dsep-set-dedicated>.dsep-set-error{flex:0 0 100%}",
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
			".dsep-drafts-list{display:flex;flex-direction:column;gap:2px;max-height:142px;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none}",
			".dsep-draft-row{display:block;min-width:0;border-radius:var(--dsw-radius-sm,4px)}",
			".dsep-draft-preview{display:flex;align-items:center;width:100%;min-height:28px;box-sizing:border-box;border:0;border-radius:var(--dsw-radius-sm,4px);outline:none;background:transparent;",
			"color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer}",
			".dsep-draft-preview{min-width:0;padding:4px 8px;text-align:start}",
			".dsep-draft-text{flex:1;min-width:0;max-height:36px;overflow:hidden;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}",
			".dsep-draft-attachment-count{flex:none;min-width:16px;height:16px;margin-inline-start:8px;padding:0 4px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 12%,transparent);color:var(--dsw-alias-label-secondary);font-size:10px;line-height:16px;text-align:center}",
			".dsep-draft-row[data-empty=\"true\"] .dsep-draft-text,.dsep-draft-preview:disabled .dsep-draft-text{color:var(--dsw-alias-label-tertiary)}",
			".dsep-draft-preview:hover:not(:disabled){background:" + HOVER_BG + ";color:var(--dsw-alias-label-primary)}",
			".dsep-draft-preview:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-draft-preview:disabled{color:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-tertiary));cursor:default}",
			"@media (max-width:560px){.dsep-drafts{padding:0 4px}}",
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
			".dsep-inspiration-more{flex:none;display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 10px 0 8px;box-sizing:border-box;",
			"border:1px solid var(--dsw-alias-border-l2);border-radius:999px;outline:none;background:transparent;",
			"color:var(--dsw-alias-state-business-primary);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;transition:background-color .15s}",
			".dsep-inspiration-more:focus-visible{box-shadow:" + FOCUS_RING + "}",
			".dsep-inspiration-more:hover:not(:disabled){background:" + HOVER_BG + "}",
			".dsep-inspiration-more:disabled{cursor:progress}",
			".dsep-sparkle-glyph{width:16px;height:16px;flex:none;display:block;overflow:visible}",
			".dsep-sparkle-star,.dsep-sparkle-rays{transform-origin:8px 8px}",
			".dsep-sparkle-glyph[data-pop=\"true\"] .dsep-sparkle-star{animation:dsep-sparkle-pop " + SPARKLE_POP + "}",
			".dsep-sparkle-glyph[data-pop=\"true\"] .dsep-sparkle-rays{animation:dsep-sparkle-burst " + SPARKLE_POP + "}",
			".dsep-inspiration-more[data-busy=\"true\"] .dsep-sparkle-glyph{animation:dsep-icon-spin .8s linear infinite}",
			"@keyframes dsep-icon-spin{to{transform:rotate(360deg)}}",
			...sidebarGlyphKeyframes,
			...glyphKeyframes,
			"@keyframes dsep-slide-in{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}",
			"@keyframes dsep-bar-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}",
			"@keyframes dsep-bar-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(6px)}}",
			"@keyframes dsep-sparkle-pop{0%{transform:scale(.6)}45%{transform:scale(1.3)}100%{transform:scale(1)}}",
			"@keyframes dsep-sparkle-burst{0%{opacity:0;transform:scale(.4)}45%{opacity:1;transform:scale(1.35)}100%{opacity:1;transform:scale(1)}}",
			"@media (prefers-reduced-motion: reduce){",
			".dsep-icon," + reducedMotionGlyphs + ",",
			".dsep-slide,.dsep-slide-thumb,.dsep-slide-seg,.dsep-btn,.dsep-send,.dsep-revert,.dsep-apply,.dsep-bar,.dsep-bar-retry,.dsep-inspiration-more,.dsep-onboard,",
			".dsep-root,.dsep-feedback,.dsep-inspiration,.dsep-inspiration-item,.dsep-inspiration-item[data-loading=\"true\"],",
			reducedMotionSidebarGlyphs + ",.dsep-sparkle-glyph,.dsep-sparkle-star,.dsep-sparkle-rays{animation:none!important;transition-duration:.01ms!important}",
			".dsep-sidebar-running .dsep-sidebar-run-line-1,.dsep-sidebar-running .dsep-sidebar-run-line-2,.dsep-sidebar-running .dsep-sidebar-run-line-3,",
			".dsep-sidebar-running .dsep-sidebar-run-arrow-shaft,.dsep-sidebar-running .dsep-sidebar-run-arrow-head{stroke-dashoffset:0!important;opacity:1!important}",
			"}"
		].join("\n");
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
		//#region src/client/draft-list.ts
		/** Multiple per-session prompt previews with one DSH-native editor. */
		const EMPTY_ARRAY = Object.freeze([]);
		const EMPTY_LIST = Object.freeze({
			items: [],
			activeId: "",
			selectionVersion: 0
		});
		function useDraftListVersion(sessionId) {
			const [, setVersion] = react.default.useState(0);
			react.default.useLayoutEffect(() => {
				if (sessionId === void 0) return void 0;
				return subscribeDraftList(sessionId, () => {
					setVersion((version) => version + 1);
				});
			}, [sessionId]);
		}
		function isPlainEnter(event) {
			return event.key === "Enter" && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey && !isShortcutComposition(event.nativeEvent);
		}
		function DraftListPanel(props) {
			const { multiDraftsEnabled, nextDraftShortcut } = useModeState(props.sessionId);
			return multiDraftsEnabled ? react.default.createElement(EnabledDraftListPanel, {
				...props,
				nextDraftShortcut
			}) : null;
		}
		function EnabledDraftListPanel(props) {
			const { sessionId, useInput, inputActions, sessionInput, inputTriggers, nextDraftShortcut, t } = props;
			const liveDraft = typeof useInput === "function" ? useInput((state) => typeof state?.draft === "string" ? state.draft : "") : "";
			const liveRevision = useInput?.((state) => state?.draftRev);
			const phase = typeof useInput === "function" ? useInput((state) => state?.phase) : void 0;
			const attachments = typeof useInput === "function" ? useInput((state) => {
				const ids = state?.attachmentIds;
				return Array.isArray(ids) ? ids : EMPTY_ARRAY;
			}) : EMPTY_ARRAY;
			const occurrences = useInput?.((state) => state?.occurrences);
			const claim = typeof useInput === "function" ? useInput((state) => state?.claim) : void 0;
			useDraftListVersion(sessionId);
			const rootRef = react.default.useRef(null);
			const switching = react.default.useRef(false);
			const enterTarget = react.default.useRef(null);
			const restoreController = react.default.useRef(null);
			const beginClaimRestore = () => {
				restoreController.current?.abort();
				const controller = new AbortController();
				restoreController.current = controller;
				return controller.signal;
			};
			react.default.useLayoutEffect(() => () => {
				enterTarget.current = null;
				restoreController.current?.abort();
			}, [sessionId]);
			const state = sessionId === void 0 ? EMPTY_LIST : draftListFor(sessionId);
			const parkedItems = state.items.filter((item) => item.id !== state.activeId);
			const storedActive = state.items.find((item) => item.id === state.activeId)?.snapshot;
			const phaseCanReplace = isStableDraftPhase(phase);
			react.default.useLayoutEffect(() => {
				if (sessionId === void 0 || typeof useInput !== "function" || !phaseCanReplace || switching.current || draftListFor(sessionId).activeId !== state.activeId) return;
				const command = readDraftCommand(claim, sessionInput, liveRevision);
				saveActiveDraft(sessionId, snapshotForSave(liveDraft, occurrences, command, storedActive, readNativeSnapshot(sessionInput)), attachments);
			}, [
				sessionId,
				useInput,
				sessionInput,
				phaseCanReplace,
				state.activeId,
				storedActive,
				liveDraft,
				liveRevision,
				occurrences,
				claim,
				attachments
			]);
			const editor = {
				actions: inputActions,
				input: sessionInput,
				triggers: inputTriggers,
				notifyFailure: () => sessionInput?.notify("error", t("draftRestoreFailed"))
			};
			const claimOwner = (sessionId, id) => ({
				begin: beginClaimRestore,
				isCurrent: () => draftListFor(sessionId).activeId === id
			});
			const load = (id) => {
				if (sessionId === void 0 || !phaseCanReplace || switching.current) return;
				const latest = draftListFor(sessionId);
				if (latest.activeId !== state.activeId) return;
				if (id === latest.activeId) {
					sessionInput?.focus();
					return;
				}
				const native = sessionInput?.state.getSnapshot();
				if (native !== void 0 && !isStableDraftPhase(native.phase)) return;
				const target = latest.items.find((item) => item.id === id);
				if (target === void 0 || !canLoadDraft(target.snapshot, editor)) return;
				const currentAttachmentIds = native?.attachmentIds ?? attachments;
				if (!canSwitchDraftAttachments(sessionInput, currentAttachmentIds, target.attachmentIds)) return;
				const prior = latest.items.find((item) => item.id === latest.activeId)?.snapshot;
				const command = readDraftCommand(native === void 0 ? claim : native.claim, sessionInput, native?.draftRev ?? liveRevision);
				const current = native === void 0 ? snapshotForSave(liveDraft, occurrences, command, prior) : snapshotForSave(native.draft, native.occurrences, command, prior, readNativeSnapshot(sessionInput));
				switching.current = true;
				try {
					const selection = prepareDraftSelection(sessionId, id, current, currentAttachmentIds);
					if (selection === void 0) return;
					restoreController.current?.abort();
					if (!loadDraftSnapshot(selection.snapshot, editor, claimOwner(sessionId, id))) {
						loadDraftSnapshot(current, editor, claimOwner(sessionId, latest.activeId), false);
						return;
					}
					const rollback = () => {
						restoreController.current?.abort();
						restoreDraftAttachments(sessionInput, currentAttachmentIds, selection.attachmentIds);
						loadDraftSnapshot(current, editor, claimOwner(sessionId, latest.activeId), false);
						editor.notifyFailure();
					};
					let switched = false;
					try {
						switched = switchDraftAttachments(sessionInput, currentAttachmentIds, selection.attachmentIds) && activateDraft(sessionId, id);
					} catch {}
					if (!switched) {
						rollback();
						return;
					}
				} finally {
					switching.current = false;
				}
				sessionInput?.focus();
			};
			const activeIndex = state.items.findIndex((item) => item.id === state.activeId);
			const next = state.items[activeIndex + 1] ?? state.items[0];
			useComposerShortcut(() => {
				if (next !== void 0) load(next.id);
			}, nextDraftShortcut, next !== void 0 && next.id !== state.activeId && phaseCanReplace && canSwitchDraftAttachments(sessionInput, attachments, next.attachmentIds) && canLoadDraft(next.snapshot, editor), rootRef, isDraftListOrComposerEvent);
			if (sessionId === void 0 || typeof useInput !== "function" || parkedItems.length === 0) return null;
			return react.default.createElement("section", {
				ref: rootRef,
				className: "dsep-drafts",
				"aria-label": t("draftListTitle")
			}, react.default.createElement("ul", { className: "dsep-drafts-list" }, ...parkedItems.map((item) => {
				const attachmentCount = item.attachmentIds.length;
				const hasUploads = attachmentCount > 0;
				const empty = isBlankDraft(item.snapshot, item.attachmentIds);
				const title = item.snapshot.text || t(hasUploads ? "draftWithAttachments" : "draftEmpty");
				const canLoad = phaseCanReplace && canSwitchDraftAttachments(sessionInput, attachments, item.attachmentIds) && canLoadDraft(item.snapshot, editor);
				return react.default.createElement("li", {
					key: item.id,
					className: "dsep-draft-row",
					"data-empty": empty ? "true" : "false",
					"data-attachment-count": String(attachmentCount)
				}, react.default.createElement("button", {
					type: "button",
					className: "dsep-draft-preview",
					title,
					disabled: !canLoad,
					"aria-label": hasUploads ? `${title} · ${t("draftWithAttachments")}: ${attachmentCount}` : title,
					onMouseDown: keepComposerFocus,
					onClick: () => {
						load(item.id);
					},
					onKeyDown: (event) => {
						if (isPlainEnter(event)) {
							event.preventDefault();
							if (!event.repeat) enterTarget.current = item.id;
						}
					},
					onKeyUp: (event) => {
						if (event.key !== "Enter" || enterTarget.current !== item.id) return;
						enterTarget.current = null;
						if (canLoad && isPlainEnter(event)) {
							event.preventDefault();
							load(item.id);
						}
					},
					onBlur: () => {
						if (enterTarget.current === item.id) enterTarget.current = null;
					}
				}, react.default.createElement("span", { className: "dsep-draft-text" }, title), hasUploads ? react.default.createElement("span", {
					className: "dsep-draft-attachment-count",
					"aria-hidden": true
				}, String(attachmentCount)) : null));
			})));
		}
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
		//#region src/client/settings-view.ts
		/** React presentation for the staged plugin settings model. */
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
				if (event.key === "Escape" && event.nativeEvent.code !== "BracketLeft") {
					stop();
					return;
				}
				if ([
					"Control",
					"Alt",
					"Meta",
					"Shift"
				].includes(event.key)) return;
				const next = shortcutFromKey(event.nativeEvent);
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
				const routeValue = state.provider !== "" && state.model !== "" ? state.provider + "\0" + state.model : "";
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
				const selectedModeCopy = modeCopyFor(state.mode);
				const modeRow = row(t("settingsMode"), t(selectedModeCopy.hint), react.default.createElement(SegmentedControl, {
					id: baseId + "-mode",
					value: state.mode,
					label: t("settingsMode"),
					disabled,
					options: MODE_VALUES.map((value) => ({
						value,
						label: t(modeCopyFor(value).label)
					})),
					onChange: (next) => {
						props.setMode(next);
					}
				}), t("settingsModeDragHintGeneric"));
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
						const [provider = "", model = ""] = event.target.value.split("\0");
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
					value: group.id + "\0" + model.id
				}, model.name)))))), efforts.length > 0 ? react.default.createElement("label", { className: "dsep-set-field dsep-set-effort-field" }, react.default.createElement("span", { className: "dsep-set-label" }, t("settingsEffort")), react.default.createElement("select", {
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
				const shortcuts = section("shortcuts", "settingsShortcut", "settingsShortcutHint", subgroup("input-shortcuts", "settingsShortcutInputGroup", void 0, ...SHORTCUT_ROWS.map(shortcutRow)), shortcutConflict(state, state.refineAndSend, state.multiDraftsEnabled) ? react.default.createElement("p", {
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
				}, react.default.createElement("div", { className: "dsep-settings" }, section("improve", "settingsGroupImprove", "settingsGroupImproveHint", modeRow, sourceRow, modelControls, refineAndSendRow), shortcuts, section("follow-up", "settingsGroupFollowup", "settingsGroupFollowupHint", subgroup("questions", "settingsGroupQuestions", void 0, numberRow("maxQuestions", props.setMaxQuestions), numberRow("lookupRounds", props.setLookupRounds))), section("display", "settingsGroupDisplay", "settingsGroupDisplayHint", row(t("settingsAutoInspiration"), t("settingsAutoInspirationHint"), react.default.createElement(Switch, {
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
		* - `sidebar.session.row.trailing` — the owning session's refine activity, on hosts with a row
		*   slot.
		* - `plugins.bundle.config` — the settings section, on hosts that serve settings forms.
		*
		* Slot contract verified against @deepseek-ai/dsh-client-ui-conversation 0.1.5-rc.1:
		* a session-scoped entry receives `useInput` + `inputActions` (the standard session
		* props) plus whatever `inject` adds — here the `sessionId` used for session-local mode and draft state.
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
		/** Host service that serves plugin settings forms (`@deepseek-ai/dsh-client-ui-settings`). */
		const CONFIG_FORMS_SERVICE = "configForms";
		/**
		* Host service exposing the composer seat's pending interactions. Not a plugin dependency:
		* the composer button must remain available even without native question observation.
		*/
		const UI_SESSION_SERVICE = "uiSession";
		/** Host slots this plugin fills. */
		const SLOT = Object.freeze({
			button: "conversation.input.right",
			bar: "conversation.input.overlay",
			dock: "conversation.input.dock",
			sidebarActivity: "sidebar.session.row.trailing",
			settings: "plugins.bundle.config"
		});
		/** Entry id of the inspiration prompts popover in the overlay slot. */
		const INSPIRATION_ENTRY_ID = "dsh-easy-prompt-inspiration";
		/** Entry id of the first-use window in the overlay slot. */
		const ONBOARDING_ENTRY_ID = "dsh-easy-prompt-onboarding";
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
		/** Observe the native seat without registering a replacement composer. */
		function mountNativeQuestions(ctx, uiSession) {
			const source = uiSession?.pendingInteractions;
			if (typeof source?.getSnapshot !== "function" || typeof source.subscribe !== "function") return;
			ctx.effect(() => {
				const sync = () => {
					const sessions = /* @__PURE__ */ new Set();
					for (const [sessionId, pending] of source.getSnapshot()) if (pending.kind === "question" && pending.questions?.some(({ id }) => typeof id === "string" && id.startsWith(NATIVE_QUESTION_ID_PREFIX))) sessions.add(sessionId);
					setNativeQuestions(sessions, true);
				};
				const stop = source.subscribe(sync);
				sync();
				return () => {
					stop();
					setNativeQuestions(/* @__PURE__ */ new Set(), false);
				};
			}, "dsh-easy-prompt: observe native questions");
		}
		function loadPrimitives() {
			const mod = hostModule(PRIMITIVES_MODULE);
			return mod !== void 0 && typeof mod.SettingsFormModel === "function" && typeof mod.SettingsForm === "function" && typeof mod.SegmentedControl === "function" && typeof mod.Switch === "function" && typeof mod.settingsTextField === "function" && typeof mod.settingsNumberField === "function" ? mod : void 0;
		}
		function sessionScope(ctx, sessionId) {
			return (ctx.get?.("sessions"))?.scope(sessionId);
		}
		function sessionInputFor(ctx, scoped) {
			return (ctx.get?.("conversation"))?.input?.for(scoped);
		}
		/** Resolve session services through the scope the composer already owns. */
		function inputBridge(ctx, sessionId) {
			const scoped = sessionScope(ctx, sessionId);
			if (scoped === void 0) return {};
			const sessionInput = sessionInputFor(ctx, scoped);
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
			ctx.effect(() => revokeAllSendIntents, "dsh-easy-prompt: revoke sends on client unload");
			ctx.effect(() => () => {
				const conversation = ctx.get?.("conversation");
				if (typeof conversation?.releaseDraftAttachment === "function") releaseParkedDraftAttachments((id) => conversation.releaseDraftAttachment(id));
			}, "dsh-easy-prompt: parked attachment cleanup");
			const serializeAttachments = async (ids) => {
				const conversation = ctx.get?.("conversation");
				if (typeof conversation?.serializeDraftAttachments !== "function") return [];
				return (await conversation.serializeDraftAttachments(ids)).attachments ?? [];
			};
			registerComposerEntry(ctx, SLOT.button, "dsh-easy-prompt-button", (sessionId) => {
				const scope = sessionScope(ctx, sessionId);
				return {
					sessionId,
					serializeAttachments,
					inputSource: scope === void 0 ? void 0 : sessionInputFor(ctx, scope)
				};
			}, (slotProps) => react.default.createElement(ImproveButton, Object.assign({}, slotProps, { t })), "composer button", "button");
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
				ctx.inject([UI_SESSION_SERVICE], (owner) => mountNativeQuestions(owner, uiSession(owner)));
				ctx.inject([UI_SESSION_SERVICE, "layout"], (owner) => mountSidebarNavigation(owner, uiSession(owner)));
			} else {
				const session = uiSession(ctx);
				mountNativeQuestions(ctx, session);
				mountSidebarNavigation(ctx, session);
			}
			const primitives = loadPrimitives();
			const Section = primitives !== void 0 ? SettingsSection(primitives) : void 0;
			const loadCatalog = async () => {
				const response = await (ctx.get?.("remote:models"))?.catalog?.();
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
		* Let the composer star switch the active session's improvement mode while the host serves settings
		* forms: hand the switch this plugin's entry form as the default-mode source, and register the
		* first-use window that explains the slide.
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
			registerComposerEntry(ctx, SLOT.bar, ONBOARDING_ENTRY_ID, (sessionId) => ({ sessionId }), (slotProps) => react.default.createElement(OnboardingWindow, {
				sessionId: typeof slotProps?.sessionId === "string" ? slotProps.sessionId : void 0,
				t
			}), "first-use window", "first-use window");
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
					const offModels = remote?.$on?.("llm/models-updated", section.actions.refreshCatalog);
					return () => {
						stopServing();
						offAdapters?.();
						offModels?.();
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