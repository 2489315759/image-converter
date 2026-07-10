# Repository Guidelines

## Project Structure & Module Organization

This is a Tauri 2 desktop app: React/TypeScript provides the interface and Rust performs local image processing. Frontend entry points live in `src/main.tsx` and `src/App.tsx`. Put reusable UI in `src/components/`, Zustand state in `src/store/`, Tauri IPC wrappers and shared types in `src/lib/`, and design tokens in `src/styles/`. Frontend tests are in `src/__tests__/`. Rust code is under `src-tauri/src/`: commands bridge the UI, `engine/` contains conversion and processing logic, and `models.rs`, `scheduler.rs`, and `settings.rs` hold domain concerns. Static assets belong in `public/` or `src/assets/`; product notes are in `docs/`.

## Build, Test, and Development Commands

- `npm ci` installs the locked frontend dependencies.
- `npm run dev` starts the Vite web UI on port 1420.
- `npm run tauri dev` runs the full desktop app with the Rust backend.
- `npm run build` type-checks TypeScript and builds the web bundle.
- `npx vitest run` runs the jsdom frontend test suite.
- `cargo test` (from `src-tauri/`) runs Rust unit tests.
- `npm run tauri build` creates platform installers under `src-tauri/target/release/bundle/`.

## Coding Style & Naming Conventions

Use TypeScript with strict typing; avoid unused locals and parameters. Follow the existing two-space indentation, double quotes, and semicolon style. Name React components in `PascalCase` (`FileRow.tsx`), hooks/stores in camelCase (`taskStore.ts`), and tests as `*.test.ts(x)`. Keep UI code thin: invoke backend behavior through `src/lib/ipc.ts` instead of calling Tauri APIs throughout components. Rust follows standard `rustfmt` conventions: snake_case functions/modules and `PascalCase` types/enums. Run `cargo fmt --check` before Rust-focused changes; no frontend linter or formatter is currently configured.

## Testing Guidelines

Use Vitest with Testing Library for UI and store behavior. Place tests in `src/__tests__/`, name cases around observable behavior (for example, `"adds only unique sources"`), and mock Tauri boundaries. Add Rust tests next to the relevant module, especially for format, resize, and error-path changes. Run the relevant frontend and Rust suites before opening a PR.

## Commit & Pull Request Guidelines

Recent history uses Conventional Commit-style subjects such as `feat: settings persistence` and `fix(ui): show size correctly`. Use concise imperative subjects with an optional scope. PRs should explain the user-visible change, note test commands run, link related issues, and include screenshots for UI changes. Do not commit generated `target/`, `dist/`, or local configuration files.
