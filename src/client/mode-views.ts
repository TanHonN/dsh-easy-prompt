/** Mode selection and its first-use explanation. */
import React from 'react'
import { DEFAULT_MODE, MODE_VALUES, type Mode } from '../settings-fields.js'
import { hostModule } from './host-modules.js'
import { modeCopyFor, type TFn } from './locales.js'
import { SLIDE, useModeState, type SlideBarView } from './mode.js'
import { dismissOnboarding, useOnboardingOpen } from './onboarding.js'
import { keepComposerFocus, keepInOverlay, ModeIcon, StrokeIcon } from './ui-controls.js'

/**
 * The mode bar's segment names: shorter than the settings page's mode names (user decision), so
 * each fits its segment.
 */
const SLIDE_LABEL: Readonly<Record<Mode, string>> = Object.freeze({ standard: 'slideStandard', plan: 'slidePlan', argument: 'slideArgument' })

/** Host module that draws the mode bar into the page body. */
const REACT_DOM_MODULE = 'react-dom'

type CreatePortal = (children: React.ReactNode, container: Element) => React.ReactPortal

/** ReactDOM's createPortal; null on a host that does not serve it, where the bar is not drawn. */
function loadCreatePortal(): CreatePortal | null {
  const mod = hostModule(REACT_DOM_MODULE) as { createPortal?: unknown } | undefined
  return typeof mod?.createPortal === 'function' ? mod.createPortal as CreatePortal : null
}

/**
 * The mode bar a press on the star opens: a capsule with one segment per mode, icon and name,
 * and a thumb on the selected one. It is drawn into the page body at a fixed position above the
 * star (mode.ts places it), so it covers the page without taking or moving any layout, and the
 * composer's overflow cannot clip it. The host's theme tokens are set on the body, so it still
 * follows the theme. It takes no pointer input: the star keeps the pointer while it is open.
 * Without a page body or ReactDOM nothing is drawn; the slide still picks the mode on release.
 */
export function SlideBar(props: { view: SlideBarView; t: TFn }): React.ReactElement | null {
  const { view, t } = props
  const createPortal = loadCreatePortal()
  if (createPortal === null || typeof document === 'undefined' || document.body === null || document.body === undefined) return null
  const index = MODE_VALUES.indexOf(view.selected)
  return createPortal(React.createElement('div', {
    className: 'dsep-slide',
    role: 'listbox',
    'aria-label': t('settingsMode'),
    style: { left: view.left, bottom: view.bottom, transformOrigin: String(view.originX) + 'px 100%' },
  },
  React.createElement('span', { className: 'dsep-slide-thumb', 'aria-hidden': 'true', style: { transform: 'translateX(' + String(index * SLIDE.segmentPx) + 'px)' } }),
  ...MODE_VALUES.map((mode) => React.createElement('span', {
    key: mode,
    className: 'dsep-slide-seg',
    role: 'option',
    'data-mode': mode,
    'data-selected': mode === view.selected ? 'true' : 'false',
    'aria-selected': mode === view.selected,
  },
  ModeIcon('dsep-slide-icon', mode),
  React.createElement('span', { className: 'dsep-slide-label' }, t(SLIDE_LABEL[mode])),
  )),
  ), document.body)
}

/**
 * The first-use window: a small card floating above the composer, by the star, that explains the
 * press-and-slide and what each mode does. Open once per browser (see onboarding.ts); it takes no
 * focus and no composer space, so typing carries on while it shows. The active mode's row is
 * highlighted, so a slide tried while reading it shows its effect here too.
 */
export function OnboardingWindow(props: { t: TFn }): React.ReactElement | null {
  const { t } = props
  const open = useOnboardingOpen()
  const { mode } = useModeState()
  const titleId = React.useId()
  if (!open) return null
  return React.createElement('div', { className: 'dsep-onboard', role: 'dialog', 'aria-labelledby': titleId, onClick: keepInOverlay },
    React.createElement('div', { className: 'dsep-onboard-head' },
      React.createElement('p', { id: titleId, className: 'dsep-onboard-title' }, t('onboardingTitle')),
      React.createElement('button', { type: 'button', className: 'dsep-onboard-close', 'aria-label': t('onboardingClose'), title: t('onboardingClose'), onMouseDown: keepComposerFocus, onClick: dismissOnboarding },
        StrokeIcon('dsep-onboard-close-icon', 'close'))),
    React.createElement('p', { className: 'dsep-onboard-text' }, t('onboardingDragGeneric')),
    React.createElement('ul', { className: 'dsep-onboard-modes' },
      ...MODE_VALUES.map((value) => {
        const copy = modeCopyFor(value)
        return React.createElement('li', { key: value, className: 'dsep-onboard-mode', 'data-mode': value, 'data-active': value === mode ? 'true' : 'false' },
          ModeIcon('dsep-onboard-icon', value),
          React.createElement('span', { className: 'dsep-onboard-desc' },
            t(copy.hint),
            value === DEFAULT_MODE ? React.createElement('span', { className: 'dsep-onboard-tag' }, t('onboardingDefault')) : null))
      })),
    React.createElement('p', { className: 'dsep-onboard-text dsep-onboard-note' }, t('onboardingSettings')),
    React.createElement('div', { className: 'dsep-onboard-foot' },
      React.createElement('button', { type: 'button', className: 'dsep-onboard-ok', onMouseDown: keepComposerFocus, onClick: dismissOnboarding }, t('onboardingDismiss'))),
  )
}
