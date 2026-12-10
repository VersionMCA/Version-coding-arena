/**
 * This module is ONLY imported through `loadMonaco()` (dynamic import) so Monaco and its workers land
 * in a separate chunk and never block the login/dashboard pages.
 * Only the languages the platform supports are bundled (C++, Python, JS/TS, JSON, Markdown).
 */
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/editor.all.js';
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution';
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution';
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution';
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution';
import 'monaco-editor/esm/vs/language/json/monaco.contribution';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';

(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker(_workerId: string, label: string): Worker {
    if (label === 'typescript' || label === 'javascript') return new TsWorker();
    if (label === 'json') return new JsonWorker();
    return new EditorWorker();
  },
};

const ts = monaco.languages.typescript;
const sharedCompilerOptions = {
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.CommonJS,
  allowJs: true,
  allowNonTsExtensions: true,
  moduleResolution: ts.ModuleResolutionKind.NodeJs,
};
ts.javascriptDefaults.setCompilerOptions(sharedCompilerOptions);
ts.typescriptDefaults.setCompilerOptions(sharedCompilerOptions);
// Cross-file IntelliSense needs every model in the worker; semantic validation stays on, "implicit any" noise off.
ts.javascriptDefaults.setEagerModelSync(true);
ts.typescriptDefaults.setEagerModelSync(true);
ts.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false });

monaco.editor.defineTheme('arena-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#111419',
    'editor.foreground': '#dadfe8',
    'editorLineNumber.foreground': '#4c5565',
    'editorLineNumber.activeForeground': '#8c96a6',
    'editor.lineHighlightBackground': '#171b23',
    'editor.selectionBackground': '#7aa2f74d',
    'editorCursor.foreground': '#7aa2f7',
    'editorIndentGuide.background1': '#232936',
    'editorGutter.background': '#111419',
    'editorWidget.background': '#171b23',
    'scrollbarSlider.background': '#2d344180',
  },
});

export { monaco };
export type Monaco = typeof monaco;
