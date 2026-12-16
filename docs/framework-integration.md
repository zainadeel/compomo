# Framework integration

Executable packed-artifact examples and their verification matrix are described
in [packed framework consumer contracts](maintainers/framework-consumers.md).

CompoMo (`@ds-mo/ui`) is a **Stencil web component library**. `npm run build` emits:

- **`dist/components/`** — `<ds-*>` custom elements (canonical; auto-define on import)
- **`src/.generated/angular/`** — ignored Angular standalone proxy sources, compiled to published per-component subpaths
- **`src/.generated/react/`** — ignored React wrapper sources, compiled to published JavaScript
- **`src/.generated/vue/`** — ignored Vue wrapper sources, compiled to published JavaScript

**Consumption options:**

| Host    | Package subpath                | Notes                                                        |
| ------- | ------------------------------ | ------------------------------------------------------------ |
| Any     | `@ds-mo/ui/components/ds-*.js` | Canonical custom elements; tree-shake per tag                |
| Angular | `@ds-mo/ui/angular/ds-*`       | Standalone adapter per component; preferred for tree shaking |
| React   | `@ds-mo/ui/react`              | `DsButtonFilled`, `DsBarNav`, …                              |
| Vue     | `@ds-mo/ui/vue`                | `DsButtonFilled`, `DsBarNav`, …                              |

Generated proxy source never lands in the authored tree. The publish step
retains the existing `dist/angular`, `dist/react`, `dist/vue`, and package
import paths.
The generated React wrappers use CompoMo's private runtime adapter, backed by
the same `@lit/react` bridge selected by Stencil's React output target.
The adapter releases custom-event subscriptions on unmount, including React
StrictMode cleanup, so detached elements cannot call an old application handler.
The generated Vue wrappers use CompoMo's private runtime adapter, backed by
Stencil's Vue output-target runtime bundled into the published package.
Omitted ARIA bindings remain undefined rather than forwarding the upstream
runtime's empty-prop sentinel into accessible names and references.
Consumers install only the documented React or Vue peers; Stencil's output-target
packages remain build dependencies and are not required at application runtime.

In React and Vue, keep an application-owned container mounted inside a scoped slot and
render conditional content inside it, for example
`<DsShellApp><main>{showForm && <Form />}</main></DsShellApp>`. Stencil relocates
the slotted container; the framework still owns the parent of each conditional child.
Directly removing or replacing a relocated slot child can fail the framework's DOM
parent checks.

There is no published `@ds-mo/ui/loader` or global component bundle such as `@ds-mo/ui/css`. Import TokoMo via `@ds-mo/tokens` (or `@ds-mo/tokens/css`). Component CSS is scoped inside each custom-element bundle. Deliberate renderer-neutral exports include `@ds-mo/ui/prose.css` for safe semantic document trees and `@ds-mo/ui/control-elevation.css` for elevated wrappers around controls.

Font files remain application-owned. Interface content consumes
`--typography-font-family-ui`; code surfaces consume
`--typography-font-family-code` with a robust system-monospace fallback. Load
Inter and Fira Code once at the application root rather than from a component
or framework adapter. The Stencil source, Angular adapters, React wrappers,
and Vue wrappers therefore share one CSS contract without duplicate downloads. See
[`docs/font-ownership.md`](font-ownership.md) for the self-hosted setup,
ligature override, CSP, caching, preload, license, and fallback requirements.

## DocumentViewer and optional PDF support

Images work with `ds-document-viewer` alone. For PDFs, install
[PDF.js](https://mozilla.github.io/pdf.js/examples/) in the application. CompoMo
tests with `pdfjs-dist@6.5.438` as a development dependency. The published
component loads the renderer only through the supplied factories. This Vite
example assumes a mounted `<ds-document-viewer>` and uses the compatibility
build of PDF.js 6 for both modules.

```js
import '@ds-mo/ui/components/ds-document-viewer.js';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

const viewer = document.querySelector('ds-document-viewer');
viewer.pdf = {
  load: () => import('pdfjs-dist/legacy/build/pdf.mjs'),
  createWorker: () => new Worker(workerUrl, { type: 'module' }),
};
viewer.files = [
  { id: 'bill', name: 'Manifest.pdf', type: 'application/pdf', src: '/files/manifest.pdf' },
  { id: 'scan', name: 'Label.png', type: 'image/png', src: '/files/label.png', alt: 'Bay C14' },
];
viewer.addEventListener('dsDocumentSelect', event => {
  viewer.selectedId = event.detail;
});
```

Pass `files` and `pdf` as properties. Keep the options object stable across
renders and return a fresh worker for each PDF. The viewer terminates that
worker on replacement, failure, disconnect or close. Set `open` to false when
hiding a mounted viewer. The application owns access checks and blob URL
revocation. Enable `allowDownload` only when handling `dsDocumentDownload`
with the original file ID. Rotation and zoom affect the preview only.

- Serve the worker as a same-origin JavaScript module from the
  [same PDF.js version](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions)
  as the dynamic import. Check the deployed CSP for `worker-src`, `script-src`,
  `connect-src` for PDFs and support files, and `img-src` for images. Include
  blob sources where used. Test embedded PDF fonts against `font-src` and
  text positioning under your style policy.
- For additional character maps, fallback fonts, color profiles and decoders,
  serve the matching `cmaps/`, `standard_fonts/`, `iccs/` and `wasm/` directories
  with their license notices. Set `pdf.assetsUrl` to their common parent URL.
  Check WebAssembly support under the worker's policy when enabling these
  assets. The default configuration disables WebAssembly.
- Configure CORS for cross-origin files. Servers supporting byte ranges can
  reduce transfer for large PDFs. The viewer retains one displayed page and
  caps its canvas resolution. Servers may still send an entire document.

`dsDocumentView` reports the file ID, status, one-based page, page count
(zero while unknown), zoom relative to fit, and clockwise rotation in degrees.
PDF text selection follows embedded text runs. Provide accessible alternatives
for scans and documents with complex reading order.

## Elevated control wrappers

Import the stylesheet once, then apply the base class plus one `sm`, `md`, or `floating` level to an application-owned wrapper:

```css
@import '@ds-mo/ui/control-elevation.css';
```

```html
<div
  class="contact-action ds-control-elevation ds-control-elevation--md ds-control-elevation--press-scale"
>
  <ds-button-filled label="Contact support" has-border="false"></ds-button-filled>
</div>
```

The utility places the split outer shadow on the wrapper and TokoMo's inset highlight on a non-interactive top overlay. It does not impose layout, radius, background, or blur. The owner keeps those concerns and disables optional resting borders on wrapped controls. Add `.ds-control-elevation--press-scale` only around `ds-button-filled` or `ds-button-unfilled`; it transfers the button's physical press motion to the entire elevated surface and honors reduced motion. A wrapped Input omits that modifier and uses `hasBorder="false"` at rest while its own focus and error strokes remain rendered beneath the topmost elevation highlight.

## Renderer-neutral prose

Import the stylesheet once after TokoMo tokens, then apply `.ds-prose` to an application-owned semantic container. This is a CSS surface rather than a web component, so it needs no React wrapper, Vue wrapper, Angular adapter, or custom-elements schema entry.

**Plain HTML**

```html
<link rel="stylesheet" href="/node_modules/@ds-mo/ui/dist/styles/prose.css" />
<article class="ds-prose">…safe semantic DOM…</article>
```

**React**

```tsx
import '@ds-mo/ui/prose.css';

export function SafeRenderedContent() {
  return <article className="ds-prose">{/* renderer-produced nodes */}</article>;
}
```

**Angular**

```css
@import '@ds-mo/ui/prose.css';
```

```html
<article class="ds-prose"><!-- renderer-produced nodes --></article>
```

Parsing and sanitization remain renderer/application responsibilities. Mark embedded product UI with `data-ds-prose="off"`, and place wide tables inside `.ds-prose__table-scroll`. Renderers must make genuinely scrollable table wrappers and native `pre` blocks keyboard-focusable; add contextual labelling when surrounding content does not identify the region. See [`docs/prose-foundation.md`](prose-foundation.md) for the distribution evidence and full boundary.

## Managed application shell

Use one managed `ds-shell-app` as the standard authenticated application
architecture. The application supplies:

- `navigation`: router-owned destinations, current URL/context, user identity,
  labels, and persistence options;
- `pageChrome`: route-owned heading, sections, depth, subsections, and actions;
- `tools`: explicit tool ids, labels, order, rail placement, shortcuts, mobile
  grouping, headers, unread state, persistence, and optional governed
  desktop/tablet rail accessories.

```html
<ds-shell-app
  [navigation]="navigation"
  [pageChrome]="pageChrome"
  [tools]="tools"
  (dsNavSelect)="navigate($event.detail)"
  (dsTabChange)="navigate($event.detail)"
>
  <app-search slot="search-view" />
  <app-agents slot="agents-view" />
  <app-messages slot="messages-view" />
  <app-stacks slot="stacks-view" />
  <app-activity slot="activity-view" />
  <app-help slot="help-view" />
  <router-outlet />
</ds-shell-app>
```

Managed ShellApp internally assembles PanelNav and BarNav on desktop/tablet,
PanelTools through ShellTools, and MobileSheetNav, MobileBarNav, MobileHeader,
and ShellPage on mobile. It reflects `responsive-mode` at the fixed boundaries:
mobile below 768px, tablet from 768px through 1199px, and desktop at 1200px and
wider.

Navigation selection is intent-only. The application router owns
authorization, URLs, history, and route changes. After navigation completes,
replace `navigation` and `pageChrome` together from the resolved route state.

Mount every tool owner and routed-content owner once. ShellApp changes
presentation, visibility, and inert state without recreating them, preserving
focus, scroll, nested tool state, and element identity across breakpoints.

`PANEL_TOOLS_DEFAULT_ITEMS` reproduces the canonical Lab tool recipe: Search is
pinned first, Help last, existing shortcuts are preserved, and Messages,
Stacks, and Activity share the mobile Inbox destination. Custom item
collections use explicit metadata rather than special layout behavior inferred
from tool ids.

Global shell shortcuts are skipped while the user is typing in an editable
control.

### Desktop and tablet rail accessories

Use `tools.accessories` for application-owned direct intents that belong in the
desktop/tablet tools rail but must not select a tool or alter the active drawer.
The typed union supports decorative group boundaries; a standard-height shortcut
with a one- or two-initial orb, optional supplemental notification dot, and one
action; and a transient bold active/positive surface with an icon, initial, or
decorative image, required accessible status text, a bordered primary action,
and an optional unbordered rounded secondary icon action. Transient surfaces do
not render notification dots; that supplemental indicator belongs only to
shortcuts.

When a transient status and shortcut group coexist in one rail region, assign
their explicit orders as status, decorative boundary, then shortcuts. This keeps
the status above pinned destinations without introducing product-specific
sorting inside PanelTools.

Handle `dsRailAccessoryAction` by its accessory and action ids. Its action
anchor can position an application-owned overlay. Replace the accessories array
when status changes; adding, removing, or reordering entries does not change
`activeTool`, close an unrelated drawer, or remount named tool views.

ShellTools intentionally omits rail accessories below 768px rather than
converting them into mobile tool views. If the product requires equivalent
persistent mobile status, render an application-owned surface through
ShellApp's top `banner` region. CompoMo does not own product call state,
conversation state, timers, permissions, navigation, or mobile call UI.

### Advanced slotted composition

Set `composition="slotted"` only when a specialized application intentionally
owns the lower-level wiring. PanelNav, BarNav, PanelTools, ShellTools,
MobileSheetNav, MobileBarNav, MobileHeader, and ShellPage remain public.
PanelTools is the desktop/tablet primitive; ShellTools is the responsive tools
adapter. They are not interchangeable and are not merged.

Built-in radial wash: `100% 100% at 0% 0%` — transparent → intent stop (`cool` / `neutral` / `warm`), layer opacity **10%**. Preset **`none`** skips the wash and leaves the shared Chrome theme base. Bar wash position is offset by panel width so the L-shape stays continuous when the panel collapses.

### Why the wash is synced in JavaScript

Nav chrome is not a single static bitmap behind the app. Transparent components (`ds-panel-nav`, `ds-bar-nav`, tools drawer under shell chrome) each composite the **same** `background-image` with per-surface `background-position` / `background-size` so scroll fades, badge rings, and bar offsets align during panel resize. `ds-shell-app` coalesces layout reads to one pass per frame and pauses `ResizeObserver`-driven sync during **panel-nav** width transitions.

**Chrome-wash measurement:** the shared chrome layer uses
`background-attachment: fixed`, so `--ds-shell-gradient-size` is derived from
**`window.visualViewport` / `innerWidth` × `innerHeight`**, not
`ds-shell-app.getBoundingClientRect()`. This JavaScript measurement sizes and
re-synchronizes only the wash bitmap when browser chrome changes. It does not
own ShellApp layout height; the application root owns the bounded viewport
stage described below, and `ds-shell-app` fills that owner with `height: 100%`.

## Mobile document and root contract

The consuming application owns document metadata and the viewport-sized root.
CompoMo does not mutate `<head>`, turn the document body into an application
scroller, or independently apply viewport units to nested shell sections.

### Document metadata

Enable safe-area resolution with the production viewport declaration:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

The application also owns the browser-chrome color. For a system-selected
theme, provide one value for each supported color scheme using actual colors
that match the application's first-painted root surface; CSS custom properties
cannot be resolved inside metadata:

```html
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#17191c" media="(prefers-color-scheme: dark)" />
```

If the application lets a person select a theme independently of the system,
render one unqualified `theme-color` entry for the initial selection and update
it whenever that controlled theme changes:

```html
<meta name="theme-color" content="#ffffff" />
```

```ts
const applicationThemeColors = {
  light: '#ffffff',
  dark: '#17191c',
} as const;

function synchronizeThemeColor(theme: keyof typeof applicationThemeColors) {
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])')
    ?.setAttribute('content', applicationThemeColors[theme]);
}
```

Keep this synchronization in application theme state. A web component must not
select or rewrite document-level metadata.

### Dynamic viewport stage and scroll ownership

Use the framework application root as the single viewport-height owner. The
`100vh` declaration is the fallback; browsers that support dynamic viewport
units use `100dvh` below the mobile breakpoint. Do not use `100svh` for this
fixed authenticated stage because it would leave unused space when browser
chrome retracts.

```css
html,
body {
  width: 100%;
  height: 100%;
  margin: 0;
  overflow: hidden;
  overscroll-behavior: none;
}

/* Use the selector owned by the host framework: app-root, #root, and so on. */
app-root {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 0;
}

@media (max-width: 767px) {
  app-root {
    height: 100vh;
  }

  @supports (height: 100dvh) {
    app-root {
      height: 100dvh;
    }
  }
}

app-root > ds-shell-app {
  display: flex;
  width: 100%;
  height: 100%;
  min-height: 0;
}
```

This prevents `body` from becoming a second scroll owner and contains root
overscroll so pull-to-refresh or viewport bounce cannot reveal a surface behind
the shell. ShellApp remains the bounded application stage. Routed content,
choice lists, sheets, tools, and other intentionally scrollable component
surfaces retain their existing local scrollers and overscroll behavior. Do not
use a blanket descendant selector such as `app-root * { overflow: hidden; }`.

### Safe-area ownership

`viewport-fit=cover` activates the safe-area contract already implemented by
CompoMo:

- ShellApp consumes the shared top inset once for the complete mobile stage.
- MobileBarNav consumes the persistent bottom inset.
- Routed pages, sheets, tools, and consumer headers inside ShellApp must not add
  duplicate top or bottom safe-area padding.
- An application-owned full-screen overlay rendered outside ShellApp is a new
  stage and must define its own safe-area ownership.

The shell's internal top and bottom owners remain singular as the dynamic
viewport changes; nested sections continue to size against ShellApp rather than
the viewport.

`ds-panel-tools` emits `dsChromeTransitionStart` with `phase: 'opening' | 'closing'`. On **opening**, `ds-bar-nav` lets tab overflow follow layout as the drawer animates (no synchronous collapse). On **closing**, it pauses overflow measurement until the drawer `max-width` transition ends so tabs do not flicker.

---

## Host integration contract (SPA)

Stencil may upgrade before framework property bindings land. Bind
`navigation`, `pageChrome`, and `tools` as properties, replace their object
identities when data changes, and synchronize completed route state once per
navigation. Seed `data-nav-style` before bootstrap when a hard reload must paint
the correct Dashboard or Settings context immediately.

Verify shell chrome and responsive identity behavior on a production build as
well as the framework dev server.

---

## `ds-panel-nav` first paint

| Concern           | Requirement                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Hard reload style | Set `data-nav-style` on `<html>` before importing nav components, **or** stamp `nav-style` before the element connects |

## Bootstrap snippet

```html
<script>
  (function () {
    var path = location.pathname.split('?')[0] || '';
    var style = path.indexOf('/settings') === 0 ? 'settings' : 'dashboard';
    document.documentElement.setAttribute('data-nav-style', style);
  })();
</script>
```

## Angular

Import only the standalone adapters used by the Angular component. A managed
application layout normally imports ShellApp plus the application-owned tool
views and router outlet. Import a generated value accessor from the Angular
barrel when connecting a form control to Angular Forms. Use `TextValueAccessor`
for text, date, time and month controls, `NumericValueAccessor` for a statically declared `type="number"`
input, `SelectValueAccessor` for Select or Slider (including ranges), and
`RadioValueAccessor` for Radio or RadioTile. Numeric edits produce a number or
`null` when cleared.

Tokenized Input keeps its draft separate from committed tokens. Bind `tokens`
and handle `dsTokensChange` explicitly instead of attaching a scalar value
accessor; bind `value` only when the application also needs to control the draft.

```ts
import { DsShellApp } from '@ds-mo/ui/angular/ds-shell-app';
import { DsInput } from '@ds-mo/ui/angular/ds-input';
import { TextValueAccessor } from '@ds-mo/ui/angular';

@Component({
  imports: [DsShellApp, DsInput, TextValueAccessor],
})
```

Do not add `CUSTOM_ELEMENTS_SCHEMA` when using adapters; Angular should validate the component properties and events.

```html
<ds-shell-app
  [navigation]="navigation"
  [pageChrome]="pageChrome"
  [tools]="tools"
  (dsNavSelect)="navigate($event.detail)"
  (dsTabChange)="navigate($event.detail)"
>
  <router-outlet />
</ds-shell-app>
```

## Vue

Import generated wrappers from `@ds-mo/ui/vue`. Form controls that participate
in native value state also support `v-model` (`ds-input`, `ds-input-date`,
`ds-input-time`, `ds-month-picker`, `ds-textarea`, `ds-select`, `ds-slider`, `ds-radio`, `ds-radio-tile`, `ds-checkbox`, and
`ds-switch`). Listen for the original custom
events such as `dsChange` rather than inventing framework-specific names.

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { DsInput, DsShellApp } from '@ds-mo/ui/vue';

const value = ref('');
</script>

<template>
  <DsInput v-model="value" label="Search" />
</template>
```

Complex properties such as `navigation`, `pageChrome`, `tools`, `items`, and
`options` must be bound as Vue properties, not attributes.

## `ds-panel-tools` drawer paint skip

When the drawer is **fully closed** (`open=false`, not animating), slot content inside `.panel-tools__body` uses `content-visibility: auto` to skip paint. The flag is **cleared** during `motion-opening` and `motion-closing` so open/close slides stay WYSIWYG — content remains mounted and paints with the clip frame.

The drawer surface also sets `aria-hidden="true"` and the **`inert`** attribute while closed so slotted focusables cannot receive keyboard focus behind the rail.

## External `ds-menu`

Host apps render **external** `ds-menu` instances (not bundled inside `ds-panel-nav`) for user settings, appearance, theme pickers, etc.

### Panel-nav user menu (canonical)

1. Listen for `dsNavUserAction` on `ds-panel-nav`. Detail includes:
   - `anchor` — footer user button (`id="ds-panel-nav-user-menu-anchor"`)
   - `menuPlacement` — recommended `ds-menu` props (same as `PANEL_NAV_USER_MENU_PLACEMENT`)
2. Bind the external menu:

```ts
import { PANEL_NAV_USER_MENU_PLACEMENT, shellGradientPickerSections } from '@ds-mo/ui/shell';
import type { MenuSection } from '@ds-mo/ui';
```

```html
<ds-menu
  [open]="userMenuOpen"
  [anchor]="userMenuAnchor"
  [sections]="userMenuSections"
  [side]="userMenuPlacement.side"
  [align]="userMenuPlacement.align"
  [anchorAlignment]="userMenuPlacement.anchorAlignment"
  [sideOffset]="userMenuPlacement.sideOffset"
  [alignOffset]="userMenuPlacement.alignOffset"
  (dsClose)="onUserMenuClose()"
  (dsAfterClose)="onUserMenuAfterClose()"
  (dsSelect)="onUserMenuSelect($event)"
  (dsSwatchSelect)="onUserMenuSwatchSelect($event)"
></ds-menu>
```

On `dsNavUserAction`, set `userMenuAnchor = detail.anchor` and `userMenuPlacement = detail.menuPlacement` (or spread `PANEL_NAV_USER_MENU_PLACEMENT` directly).

**Sections pattern** (see Storybook **Menu → Appearance and theme**):

- `Appearance` — System / Dark / Light rows (`dsSelect` closes menu)
- `Theme` — `{ header: 'Theme', variant: 'swatch-picker', value, sections: shellGradientPickerSections() }` (`dsSwatchSelect`; menu stays open)

**Do not** pass `minWidth` unless a product needs a fixed width — `.menu-popup` uses `min-width: var(--dimension-menu-width-xs)` (200px). The swatch-picker row fits at that token width.

**Do not** copy BarNav overflow menu offsets (`side="bottom"`, `align="end"`, `space100+space050`) for the panel-nav user menu — different anchor and axis.

`ds-menu` aligns its first or last choice-row edge to the trigger by default, matching Select. Keep `anchorAlignment="choice-cell"` for ordinary menus; `popup-frame` is the escape hatch for deliberate outer-frame geometry. `side`, `align`, `sideOffset`, `alignOffset`, `menuWidth`, and `minWidth` remain available for custom placement.

`side` is a preferred placement. The shared Menu/Select positioning model keeps it when the popup fits; if it does not fit and the opposite side has more room, the popup flips bottom↔top or right↔left before its final position is clamped to the viewport. Keep product code declarative—do not measure the viewport or swap sides in the host application.

Menu state is controlled. `dsSelect` reports the chosen item but does not mutate `isSelected` / `switchValue` or close the menu. Replace the `items` or `sections` array with the next state, set `open=false` when that action should dismiss, retain the anchor and trigger-active state through the exit animation, and clear that retained context from `dsAfterClose`.

**Offset strings must be valid CSS lengths** when binding from host apps — use `var(--dimension-space-050)` or `calc(...)`, not bare custom-property names like `--dimension-space-050`. `PANEL_NAV_USER_MENU_PLACEMENT` and `ds-menu` defaults use `TOKEN_CSS_LENGTHS` (`var(--dimension-*)`) for this reason. BarNav overflow menus follow the same pattern.

### Other external menus

Bind `[open]`, `[sections]` or `[items]`, `[anchor]` / `anchor-id`, and placement props. Position math lives in the shared anchored-popup utility with main-axis collision flipping and viewport clamping.

## Reference consumer

**motive-webapp-lab** — shell + `PanelNavHostDirective` + document hint + Phase 0 perf harness (`npm run perf:phase0`). User menu: spread `PANEL_NAV_USER_MENU_PLACEMENT` from `@ds-mo/ui/shell`.
