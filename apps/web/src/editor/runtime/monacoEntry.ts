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
// Language services provide IntelliSense; basic contributions register syntax tokenizers.
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution';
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
  rules: [
    { token: 'comment', foreground: '96969F' },
    { token: 'keyword', foreground: 'FF79C6' },
    { token: 'string', foreground: 'FF9B85' },
    { token: 'number', foreground: 'F2CC60' },
    { token: 'type', foreground: '67D5EB' },
  ],
  colors: {
    'editor.background': '#1E1E1E',
    'editor.foreground': '#F5F5F7',
    'editorLineNumber.foreground': '#9B9BA5',
    'editorLineNumber.activeForeground': '#F5F5F7',
    'editor.lineHighlightBackground': '#272729',
    'editor.selectionBackground': '#0070E066',
    'editor.inactiveSelectionBackground': '#0070E033',
    'editorCursor.foreground': '#4D9FFF',
    'editorIndentGuide.background1': '#303033',
    'editorIndentGuide.activeBackground1': '#606066',
    'editorGutter.background': '#1E1E1E',
    'editorWidget.background': '#252526',
    'editorWidget.border': '#424246',
    'editorSuggestWidget.background': '#252526',
    'editorSuggestWidget.border': '#424246',
    'editorSuggestWidget.selectedBackground': '#3C3C3F',
    'scrollbarSlider.background': '#60606680',
  },
});

export { monaco };
export type Monaco = typeof monaco;
