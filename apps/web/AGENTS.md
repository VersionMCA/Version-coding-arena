# apps/web — Frontend module guide
Read the root `AGENTS.md` first. Task: `docs/agent-tasks/AGENT_FRONTEND.md`. Design doc: `docs/EDITOR_ARCHITECTURE.md`.

## Responsibilities
React SPA: login, dashboard, challenge workspace (problem, file explorer, Monaco, output, AI panel), submission results, leaderboard, admin shell.

## Allowed / restricted
- Allowed: everything under `apps/web/`.
- Restricted: `packages/shared` (see root §7), `apps/api`, `workers`. Do not import from them except `@arena/shared`.

## Architecture rules
- UI code talks to the backend ONLY through the interfaces in `src/services/types.ts`, obtained with `useServices()`. Adapters live in `src/adapters/{mock,local,http}`; `src/services/registry.ts` is the only place that picks an adapter.
- Mock data lives only in `src/adapters/mock/`. Never import an adapter or mock data from a component.
- Editor module (`src/editor`): the **Monaco model is the source of truth for live text**; the store keeps a synced snapshot, dirty flags and a revision counter. Keystrokes must not cause React re-renders. Public surface is `src/editor/index.ts`.
- `EditorController` owns the single Monaco instance and all models. Models exist only for open or dirty files and are disposed otherwise. Never call `monaco.editor.createModel` elsewhere.
- Autosave is debounced in the store (1.5 s). Do not add per-keystroke writes.
- Business logic goes in stores/pure functions (`editorStore.ts`, `runStore.ts`, `aiStore.ts`, `patch.ts`, `paths.ts`), each with unit tests.
- Styling: Tailwind with CSS-variable tokens in `src/styles/index.css`. System fonts only (the event may be offline). Keep it dense, dark, keyboard-friendly; no decorative animation.
- Accessibility floor: visible focus, labelled controls, `role=alert/status` for async feedback, `prefers-reduced-motion` respected.

## Dependencies
`@arena/shared` (source-aliased in Vite/tsconfig, so no build needed for web).

## Testing
Vitest + RTL for stores, pure logic and simple components (`pnpm --filter @arena/web test`). Anything involving real Monaco is covered by Playwright (`tests/e2e`), because jsdom cannot run Monaco.

## Integration requirements
To connect a real backend module: add `src/adapters/http/<name>.ts` implementing the interface, swap it in `registry.ts`, delete nothing from mock until the e2e suite passes against the real adapter. Keep `VITE_USE_MOCKS` semantics documented in README.
