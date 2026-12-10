import type { Language } from '@arena/shared';
import type { editor as MonacoEditor, IDisposable } from 'monaco-editor';
import { monacoLanguageId } from '../languages';
import type { EditorSettingsState } from '../settings';
import type { Monaco } from './loadMonaco';

export interface ControllerSyncInput {
  challengeId: string;
  files: Record<string, { path: string; language: Language; content: string; readOnly: boolean }>;
  openPaths: readonly string[];
  activePath: string | null;
  dirty: Record<string, true>;
  revisions: Record<string, number>;
}

export interface ControllerHandlers {
  onEdited(path: string): void;
  onSave(): void;
  onRun(): void;
}

interface ModelRecord {
  model: MonacoEditor.ITextModel;
  subscription: IDisposable;
  revision: number;
  language: Language;
}

/**
 * Imperative owner of the single Monaco editor instance and its text models.
 *
 * Invariants:
 *  - ONE editor instance for the page lifetime; switching files swaps models (no re-initialisation).
 *  - A model exists only for open or dirty files and is disposed as soon as neither is true.
 *  - View state (cursor, scroll, folds) is saved per path and restored when the file becomes active.
 *  - Programmatic setValue (reset) never emits an "edited" event.
 */
export class EditorController {
  private readonly editor: MonacoEditor.IStandaloneCodeEditor;
  private readonly models = new Map<string, ModelRecord>();
  private readonly viewStates = new Map<string, MonacoEditor.ICodeEditorViewState | null>();
  private currentPath: string | null = null;
  private applyingExternal = false;
  private disposed = false;

  constructor(
    private readonly monaco: Monaco,
    container: HTMLElement,
    settings: EditorSettingsState,
    private handlers: ControllerHandlers,
  ) {
    this.editor = monaco.editor.create(container, {
      model: null,
      theme: 'arena-dark',
      automaticLayout: true,
      fontSize: settings.fontSize,
      tabSize: settings.tabSize,
      wordWrap: settings.wordWrap ? 'on' : 'off',
      minimap: { enabled: settings.minimap },
      lineNumbers: 'on',
      folding: true,
      glyphMargin: false,
      scrollBeyondLastLine: false,
      renderWhitespace: 'selection',
      smoothScrolling: false,
      cursorBlinking: 'solid',
      fontFamily: 'ui-monospace, "Cascadia Code", "JetBrains Mono", Menlo, Consolas, monospace',
      padding: { top: 8 },
      quickSuggestions: true,
      suggestOnTriggerCharacters: true,
      bracketPairColorization: { enabled: true },
      fixedOverflowWidgets: true,
    });

    const { KeyMod, KeyCode } = monaco;
    this.editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => this.handlers.onSave());
    this.editor.addCommand(KeyMod.CtrlCmd | KeyCode.Enter, () => this.handlers.onRun());
  }

  setHandlers(handlers: ControllerHandlers): void {
    this.handlers = handlers;
  }

  applySettings(settings: EditorSettingsState): void {
    this.editor.updateOptions({
      fontSize: settings.fontSize,
      tabSize: settings.tabSize,
      wordWrap: settings.wordWrap ? 'on' : 'off',
      minimap: { enabled: settings.minimap },
    });
  }

  /** Live text of the model for `path`, or undefined if no model is loaded. */
  getLiveContent(path: string): string | undefined {
    return this.models.get(path)?.model.getValue();
  }

  /** Number of live models; exposed for tests and leak diagnostics. */
  get modelCount(): number {
    return this.models.size;
  }

  focus(): void {
    this.editor.focus();
  }

  /** Reconciles Monaco with the store. Safe to call on every store change; it only touches what differs. */
  sync(input: ControllerSyncInput): void {
    if (this.disposed) return;

    // 1. Dispose models that are no longer needed (deleted/renamed, or closed and saved).
    const needed = new Set<string>();
    for (const path of input.openPaths) if (input.files[path]) needed.add(path);
    for (const path of Object.keys(input.dirty)) if (input.files[path]) needed.add(path);
    if (input.activePath && input.files[input.activePath]) needed.add(input.activePath);
    for (const path of [...this.models.keys()]) {
      if (!needed.has(path)) this.disposeModel(path);
    }
    for (const path of [...this.viewStates.keys()]) {
      if (!input.files[path]) this.viewStates.delete(path);
    }

    // 2. Create missing models, refresh externally changed ones, keep languages current.
    for (const path of needed) {
      const file = input.files[path];
      if (!file) continue;
      const revision = input.revisions[path] ?? 0;
      const record = this.models.get(path);
      if (!record) {
        this.createModel(input.challengeId, path, file.content, file.language, revision);
      } else {
        if (record.revision !== revision) {
          this.applyingExternal = true;
          try {
            record.model.setValue(file.content);
          } finally {
            this.applyingExternal = false;
          }
          record.revision = revision;
        }
        if (record.language !== file.language) {
          this.monaco.editor.setModelLanguage(record.model, monacoLanguageId(file.language));
          record.language = file.language;
        }
      }
    }

    // 3. Show the active file.
    const target = input.activePath && input.files[input.activePath] ? input.activePath : null;
    if (target !== this.currentPath) {
      if (this.currentPath && this.models.has(this.currentPath)) {
        this.viewStates.set(this.currentPath, this.editor.saveViewState());
      }
      const record = target ? this.models.get(target) : undefined;
      this.editor.setModel(record ? record.model : null);
      if (target && record) {
        const state = this.viewStates.get(target);
        if (state) this.editor.restoreViewState(state);
      }
      this.currentPath = target;
    }
    const active = target ? input.files[target] : undefined;
    this.editor.updateOptions({ readOnly: active?.readOnly ?? true });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.editor.setModel(null);
    for (const path of [...this.models.keys()]) this.disposeModel(path);
    this.viewStates.clear();
    this.editor.dispose();
  }

  private createModel(challengeId: string, path: string, content: string, language: Language, revision: number): void {
    const uri = this.monaco.Uri.parse(`file:///${encodeURIComponent(challengeId)}/${path}`);
    // A stale model with the same URI (e.g. after rename back) would make createModel throw.
    this.monaco.editor.getModel(uri)?.dispose();
    const model = this.monaco.editor.createModel(content, monacoLanguageId(language), uri);
    const subscription = model.onDidChangeContent(() => {
      if (!this.applyingExternal) this.handlers.onEdited(path);
    });
    this.models.set(path, { model, subscription, revision, language });
  }

  private disposeModel(path: string): void {
    const record = this.models.get(path);
    if (!record) return;
    if (this.currentPath === path) {
      this.viewStates.set(path, this.editor.saveViewState());
      this.editor.setModel(null);
      this.currentPath = null;
    }
    record.subscription.dispose();
    record.model.dispose();
    this.models.delete(path);
  }
}
