# Profily UI design system

Status: binding visual and interaction standard for every Profily web surface.

## Product-level visual direction

Profily should feel **minimal, structurally consistent, calm, polished and professional**. Use the visual language and practical component conventions already established in the private [imxade/course-platform](https://github.com/imxade/course-platform) repository. Keep Profily's own product information architecture and workflows; do not copy unrelated Course Platform pages or product-specific navigation.

The interface should be clean rather than decorative:

- clear hierarchy, restrained spacing and typography, readable line lengths and strong alignment;
- one obvious primary action per page/section and secondary actions visually subordinate;
- compact, purposeful cards and forms; no oversized empty dashboard panels or information-dense tables where a simple list/summary is clearer;
- consistent shell, header, navigation, footer, page title/description, content width, section rhythm, form layout and action placement;
- plain language, useful helper text and honest loading, empty, error, disabled, pending, success and uncertain states;
- responsive desktop/tablet/mobile behavior, keyboard usability, visible focus and semantic accessible names;
- avoid gratuitous gradients, glassmorphism, decorative charts, emoji UI, random accent colors, excessive borders, shadows or animation.

Do not imitate Course Platform's entire feature density. Profily's small outreach workflow should remain small: connection, context/instructions, preview, automation status and activity.

## Exact shared stylesheet requirement

Profily's stylesheet must remain byte-for-byte identical to the current Course Platform stylesheet:

- Reference: [course-platform `src/app/globals.css`](https://github.com/imxade/course-platform/blob/main/src/app/globals.css)
- Profily copy: `apps/web/src/app/globals.css`
- Reference revision inspected for the sync: blob SHA `e4b770f200fb561a6cddadad10db3867e6d424ff`.

The file includes the Tailwind v4 import, KaTeX CSS import, DaisyUI plugin configuration, shared font token and badge sizing/overflow component layer. Do not add Profily-only CSS, change whitespace/formatting, add another theme, or introduce a second global stylesheet that changes the design language. If Course Platform's canonical stylesheet changes, compare the diff and deliberately synchronize the exact file and its contract test; do not independently fork it.

`scripts/verify-repo-contract.ts` must compare the complete expected stylesheet string so any drift fails the repository contract. The stylesheet and its guard were synchronized in the current documentation/design-system update.

## DaisyUI and theme contract

Use the existing Tailwind CSS v4 + DaisyUI v5 stack. Do not add another component library, CSS framework, icon kit or design-token system without an accepted ADR.

The supported themes must be the complete Course Platform set, with no omissions:

1. `dracula`
2. `cupcake`
3. `retro`
4. `coffee`
5. `light`
6. `dark`

The CSS plugin declaration remains exactly:

```css
@plugin "daisyui" {
  themes:
    dracula --default --prefersdark,
    cupcake,
    retro,
    coffee,
    light,
    dark;
}
```

Use semantic DaisyUI theme tokens such as `base-100`, `base-200`, `base-300`, `base-content`, `primary`, `secondary`, `accent`, `neutral`, `info`, `success`, `warning` and `error`. Do not hard-code color hex values for surfaces, text, borders, alerts or controls.

The existing `branding.supportedThemes` list is the public source for the theme selector and must stay aligned with the CSS list. Keep the configured `NEXT_PUBLIC_DEFAULT_THEME` as the first-visit default; persist a user's selected theme in browser storage under the Profily app-specific key. A browser-storage failure must not break the app. Apply the selected theme consistently to the document root and verify persistence after refresh.

The theme control should be compact and discoverable, use DaisyUI control/menu patterns, expose a useful accessible label, work by keyboard and remain usable on narrow screens. Do not display a large theme gallery in the main navigation.

## Component and layout conventions

Prefer existing DaisyUI primitives and compose them consistently:

- `navbar`, `menu`, `dropdown` for navigation and compact menus;
- `btn`, `btn-primary`, `btn-secondary`, `btn-ghost`, `btn-outline` for actions with a consistent hierarchy;
- `card`, `divider`, `alert`, `badge`, `skeleton` for grouped content and state;
- `form-control`, `label`, `input`, `select`, `textarea`, `toggle`, `checkbox` for forms and preferences;
- `table` only when comparing multiple records genuinely benefits from columns; otherwise use compact lists;
- `modal`, `tooltip`, `loading` only where they materially improve the task.

Use a shared page container and reusable page-section/header/form/action patterns instead of one-off page markup. Keep control sizes, labels, field spacing, validation/help placement and responsive behavior consistent. Use semantic status badges and alerts; do not rely on color alone to communicate state.

Avoid arbitrary per-page CSS. Prefer DaisyUI component classes and small, intentional Tailwind utility compositions. Any repeated pattern should be extracted only when it genuinely reduces inconsistency; do not create a giant abstraction layer for simple screens.

## Theme and browser validation

For every material shared-shell/component change, validate the production-built app in visible Chrome/Chromium:

- inspect all six themes on representative public, configuration, activity and admin screens;
- verify text, surfaces, borders, status colors, menus, dropdown layering and form controls remain legible and coherent;
- verify theme selection by mouse and keyboard, persistence after reload, configured default in a clean profile and graceful browser-storage failure;
- inspect desktop and narrow/mobile widths for clipping, horizontal scroll, awkward wrapping, shifted controls and inaccessible menus;
- capture a screenshot set/trace and record browser version, viewport, source SHA and actual pass/fail observations.

Do not close a UI milestone based on a single theme, desktop-only screenshot, CSS inspection or a successful build. The visual system is shared; test representative common components across all themes as part of physical browser acceptance.
