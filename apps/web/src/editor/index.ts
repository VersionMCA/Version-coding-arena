/** Public surface of the editor module. Features import from here, never from deep paths. */
export { EditorProvider, useEditor, useEditorStoreApi } from './EditorProvider';
export { EditorWorkspace } from './components/EditorWorkspace';
export { FileExplorer } from './components/FileExplorer';
export { EditorOutput, type OutputState } from './components/EditorOutput';
export { DEFAULT_LAYOUT, fitSidePanels, type WorkspaceLayoutStore } from './layout';
