# BucketStack UI style guide

This guide governs new and modified UI in the desktop application. Existing code does not automatically become precedent: the repository contains known legacy exceptions listed below.

## Authority

Use this order when styles disagree:

1. This guide defines the rule.
2. `index.css` defines the current token values and light/dark mappings.
3. Repeated patterns in `components/` define implementation details not covered here.
4. A one-off component, `TrayWindow.tsx`, or `bucketstack-site/` is not main-app precedent.

## Tailwind

- Use Tailwind utilities in JSX. Add CSS only for shared tokens, global platform behavior, or animation that utilities cannot express cleanly.
- Use the default Tailwind spacing, radius, and shadow scales; no custom scales are active.
- Treat the system font declared in `index.css` as the runtime font. Do not assume the Geist entries in `tailwind.config.js` are active.
- Do not use a plugin utility unless the dependency and configuration that generate it are present and the production build confirms it.
- Do not add a dependency for styling that Tailwind, CSS, native HTML, or Lucide already covers.

## Color and themes

The main application MUST use the variables declared in `index.css`:

| Purpose | Token |
| --- | --- |
| Primary, secondary, tertiary, and subtle surfaces | `--bg-primary`, `--bg-secondary`, `--bg-tertiary`, `--bg-subtle` |
| Selected surface | `--bg-selected` |
| Primary, secondary, and selected borders | `--border-primary`, `--border-secondary`, `--border-selected` |
| Primary, secondary, and tertiary text | `--text-primary`, `--text-secondary`, `--text-tertiary` |
| Text on an accent surface | `--text-on-accent` |
| Primary action and hover | `--accent-blue`, `--accent-blue-hover` |
| Icons | `--icon-color`, `--icon-color-accent` |
| Form surface, border, and focus | `--input-bg`, `--input-border`, `--input-focus-ring` |
| Danger, success, and warning | Existing semantic tokens in `index.css` |

Rules:

- Every `var(--name)` MUST be declared for both light and dark themes before use.
- Do not add hard-coded slate, gray, white, or black values to main-app surfaces, borders, or text. Translucent black is allowed for modal backdrops and transient overlays.
- Use `text-[var(--text-on-accent)]`, not `text-white`, on tokenized accent surfaces.
- Literal Tailwind colors are allowed only for a provider brand, a semantic status not represented by an existing token, or a translucent backdrop/overlay. The purpose MUST be obvious at the use site.
- The theme model is the `.dark` class plus CSS-variable overrides. Do not add `dark:` utilities unless class-driven Tailwind dark mode is explicitly configured and verified.
- Any main-app UI change MUST be checked in light and dark themes.

## Typography

- Use the system sans stack from `index.css`; use `font-mono` only for code, paths, keys, identifiers, and data that benefits from fixed-width alignment.
- Standard body copy and controls: `text-sm`.
- Dense navigation, secondary controls, and metadata: `text-xs`.
- Section labels: `text-[10px]` or `text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]`.
- Modal titles: `text-lg` or `text-xl font-semibold`.
- Reserve `font-bold` for short labels, status, and emphasis; ordinary controls use `font-medium`.

## Spacing, shape, and elevation

- Compact controls: `px-3 py-1.5 text-xs` or `text-sm`.
- Standard form controls and actions: `px-3 py-2 text-sm`.
- Buttons and form controls: `rounded-lg`; small icon controls may use `rounded-md`.
- Cards and ordinary panels: `rounded-xl` with `border border-[var(--border-primary)]`.
- Modals: `rounded-2xl shadow-2xl`; popovers: `rounded-xl shadow-xl`.
- Use `gap-2` or `gap-3` for control groups. Use larger gaps only between distinct content sections.
- Do not add shadows to ordinary text inputs or navigation rows.

## Form controls

Use native `input`, `select`, `textarea`, and `button` elements. The default form-control pattern is:

```tsx
className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent-blue)] focus:ring-2 focus:ring-[var(--input-focus-ring)] disabled:cursor-not-allowed disabled:opacity-60"
```

- Every control MUST have a visible label. Placeholder text is not a label.
- Compact sidebar controls may use `text-xs` and `py-1.5`; they MUST retain the same tokens and focus treatment.
- Prefer a native `<select>`. If its arrow must be visually normalized, use `appearance-none` with a non-interactive Lucide `ChevronDown` overlay; do not build a custom select solely for styling.
- Error text uses the danger token and MUST be associated with its control when the error is actionable.

## Buttons

- Primary: accent background, on-accent text, accent-hover background.
- Secondary: primary surface, secondary text, secondary border, subtle hover surface.
- Ghost: transparent surface, secondary text, tertiary hover surface.
- Danger: danger-subtle surface and danger text; destructive confirmation remains explicit.
- Disabled buttons MUST block pointer interaction and visibly reduce opacity.
- Icon-only buttons MUST have an accessible name via `aria-label`; `title` may supplement it but does not replace it.
- `components/Button.tsx` is currently unused. Do not treat it as mandatory or expand it until at least two real call sites can share it.

## Navigation and selection

- Inactive navigation uses secondary text and a tertiary hover surface.
- Selected content uses `--bg-selected` and `--border-selected`.
- The active account may use the accent background with on-accent text.
- Hover MUST NOT be the only indication of selection, status, or availability.

## Icons

- Use Lucide React unless a provider logo is required.
- Metadata and badges: 10-12 px.
- Navigation and compact actions: 14 px.
- Toolbar actions: 16 px.
- Modal headers and prominent controls: 18-20 px.
- Decorative icons MUST be hidden from assistive technology; meaningful icon-only controls need an accessible name.

## Modals and popovers

- Modal backdrops cover `fixed inset-0`, use a translucent dark surface, and may use `backdrop-blur-sm`.
- Modal panels use the primary surface, primary border, `rounded-2xl`, `shadow-2xl`, and bounded height with internal scrolling.
- Dialogs MUST expose `role="dialog"`, `aria-modal="true"`, an accessible title, Escape handling, and intentional initial/final focus.
- Popovers use the primary surface, primary border, `rounded-xl`, `shadow-xl`, and `z-50`.
- Menu items use full-width buttons with secondary text and tertiary hover surfaces.

## Motion

- Use `transition-colors` for ordinary hover and focus changes.
- Use `transition-all` only when multiple visual properties intentionally animate.
- Use `animate-spin` for indeterminate loading.
- Modals and popovers may use the repository's existing fade/zoom entrance pattern only when the required utility is generated by the build.
- Motion MUST NOT be required to understand state.

## Responsive behavior

- The app shell targets desktop dimensions; responsive rules primarily simplify `FileExplorer` toolbars and grids.
- Keep essential actions available when labels or secondary controls collapse.
- Use existing `sm`, `md`, `lg`, `xl`, and `2xl` breakpoints; do not invent component-specific media queries without a demonstrated layout failure.
- Verify shared tray UI at 320 x 450 pixels.

## Accessibility

- All interactive behavior MUST use semantic, keyboard-operable elements.
- Visible focus is mandatory. Use the form focus pattern above or the shared `.focus-ring` helper.
- Inputs need associated labels; checkboxes need labels or `aria-label`.
- Do not make a clickable `div` when a `button`, `a`, checkbox, or listbox option fits.
- Color alone MUST NOT communicate status.
- Loading and disabled states MUST remain understandable to assistive technology.

## Deliberate exceptions

- `components/TrayWindow.tsx` is a light-only native-tray surface with hard-coded slate/white styling. Do not copy its colors into the main app. Theme parity requires a whole-surface migration.
- `bucketstack-site/` is an independent marketing surface. Its components, fonts, buttons, and static app mockups are not desktop-app conventions. Tokenized site demos MUST define their tokens in the site stylesheet; they may not rely on desktop CSS being present.
- Provider logos and clearly semantic status accents may use literal brand/status colors.

## Known non-compliance

Do not copy these patterns into new code:

- Undefined variables currently referenced: `--bg-quaternary`, `--accent-text`, `--accent-blue-subtle`, and `--border-color`.
- Some components use hard-coded colors instead of tokens.
- Some components use `dark:` despite the token-based theme model.
- Several dialogs and clickable file cards lack complete keyboard/dialog semantics.
- `tailwind.config.js` contains legacy font configuration that is not explicitly loaded by the Tailwind 4 CSS entrypoint.

Fix these only when they are in the requested change's path; this guide does not authorize a repository-wide restyle.

## Review gate

Before merging UI work, confirm:

- Only declared tokens are used.
- Light and dark themes remain legible.
- Form controls match the canonical pattern.
- Keyboard focus and accessible names are present.
- Main-app styles were not copied from tray or marketing exceptions.
- `pnpm run build` succeeds when Tailwind classes or styling configuration changed.
