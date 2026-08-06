# BucketStack repository guidance

## Scope and architecture

- BucketStack is a Tauri 2 desktop app with a React 19/TypeScript frontend and Rust backend.
- `index.tsx` selects the main or tray React tree by Tauri window label.
- Keep UI and local state in `App.tsx`/`components/`; put reusable frontend I/O in `services/`.
- Tauri commands, S3 operations, filesystem access, SQLite activity logging, and native integration live in `src/`.
- Extend existing flows before introducing state frameworks, service layers, or dependencies.

## Commands

Use the pinned `pnpm` package manager.

```bash
pnpm run dev             # web UI only; Tauri APIs are unavailable
pnpm run tauri:dev       # desktop app
pnpm exec tsc --noEmit   # frontend type check
pnpm run build           # type check and web build
cargo test               # Rust tests
```

Run the narrowest relevant command first. Do not run signing, notarization, updater-key, release, or deployment scripts unless the user explicitly requests that exact operation.

## Frontend

- Follow `STYLE_GUIDE.md` for all UI work; it is the repository's visual authority.
- Use CSS variables from `index.css` through Tailwind arbitrary-value utilities. Literal colors are limited to the exceptions documented in `STYLE_GUIDE.md`.
- Reuse existing interaction patterns before adding a primitive. `components/Button.tsx` is currently unused; expand it only when real call sites can share it.
- Use Lucide icons, semantic HTML, visible keyboard focus, labels for form controls, and accessible names for icon-only buttons.
- Verify UI changes in both light and dark themes. Changes shared with the tray must also be checked in the 320 x 450 tray window.

## Tauri and Rust

- Keep frontend-to-backend contracts typed in `types.ts` and matching Rust serde shapes.
- Register new commands in the existing Tauri invoke handler and route frontend calls through an existing service when one owns that concern.
- Treat S3 keys, local paths, credentials, downloaded content, and remote errors as untrusted input.
- Preserve path validation, HTTPS checks, secure-storage boundaries, activity-log redaction, and CSP restrictions.
- Never log credentials, tokens, environment contents, presigned URLs, or raw secret-bearing request objects.

## Changes and verification

- Keep changes scoped; do not refactor `App.tsx` or `src/main.rs` merely because they are large.
- Frontend-only change: run `pnpm exec tsc --noEmit`; use `pnpm run build` when bundling or styling configuration changes.
- Rust-only change: run the narrowest test, then `cargo test` when practical.
- Cross-boundary change: run both frontend and Rust gates and verify the affected Tauri flow in the desktop app when practical.
- Never claim web-only testing verifies Tauri commands, native dialogs, tray behavior, secure storage, or filesystem operations.
