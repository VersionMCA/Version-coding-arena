# Editor architecture (apps/web/src/editor)

```
EditorProvider ── creates ─► editorStore (zustand/vanilla)      settingsStore
      │                         ▲  actions     │ subscribe
      │ context                 │              ▼
EditorWorkspace                 │        EditorController ──► Monaco (1 editor, N models)
 ├ EditorToolbar  ─────────────┘              ▲   readLive(path)
 ├ EditorTabs                                  │
 └ EditorPanel ── lazy loadMonaco() ───────────┘
FileExplorer (left panel)   EditorOutput (bottom)   EditorSettings (popover)
```

## Core invariants
1. **Live text lives in Monaco models.** The store holds `files[path].content` (last flushed snapshot), `savedContent` (last persisted), `dirty` flags and `revisions`. Typing only calls `markEdited(path)`, which flips a boolean when the dirty state changes. No React re-render per keystroke.
2. **One editor instance.** Switching files = `setModel` + view-state restore (cursor, scroll, folds saved per path).
3. **Model lifecycle.** A model exists iff the file is open, active or dirty. `EditorController.sync()` disposes the rest and prunes view states. Models are created lazily and never re-created per render.
4. **External content changes** (reset, AI patch) go through the store, which bumps `revisions[path]`; the controller then `setValue`s with an "external" flag so no spurious edit event fires.
5. **Flush before read.** `collectFiles()` (run/submit/AI context) and `save()` pull live text synchronously first. `EditorPanel` calls `save()` in its cleanup before disposing, and `pagehide`/`visibilitychange` also save, so navigating away or closing within the debounce window does not lose edits.
6. **Autosave** is debounced (1.5 s) inside the store; failure keeps files dirty, shows a banner, and retries on the next edit or "Try again".
7. **Read-only files** always mirror the challenge definition on restore (tampered storage cannot unlock them), and cannot be edited, renamed, deleted or reset.
8. **Path rules** (`paths.ts`): relative, no traversal, `[A-Za-z0-9._-]` segments, case-insensitive uniqueness, no file/folder collisions, ≤ 50 files.
9. **Versioning:** if `challenge.version` changed since the stored workspace, new starter files are added and the user is told; their edits are untouched.

## Persistence
`WorkspaceStorage` interface; `LocalWorkspaceStorage` stores `arena:workspace:<participantId>:<challengeId>` in localStorage. A server adapter can implement the same interface (contract: `WorkspaceService`). Unsaved AI conversation history is in memory only (lost on refresh) — a known limitation.

## Monaco bundling
`runtime/monacoEntry.ts` is loaded via dynamic import (separate ~840 kB gzip chunk) with only cpp, python, markdown, TypeScript/JavaScript and JSON enabled; workers are bundled by Vite (no CDN, works offline). JS/TS use eager model sync for cross-file IntelliSense. C++/Python have syntax highlighting but **no language-server IntelliSense** (Monaco has none for them).

## Known limitations
- jsdom cannot run Monaco, so editor behavior is verified by Playwright, not unit tests.
- Undo history is dropped when content is replaced externally (reset/patch).
- AI patch application uses current file text; a staleness guard is range-checking only.
- No folder-level create/rename/delete; no drag-and-drop.
