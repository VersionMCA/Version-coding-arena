import { useMemo, useState, type FormEvent } from 'react';
import { IconChevron, IconFile, IconFolder, IconLock, IconPencil, IconPlus, IconTrash } from '../../components/icons';
import { useEditor, useEditorStoreApi } from '../EditorProvider';
import { buildTree, type TreeNode } from '../paths';

type Draft = { kind: 'create' } | { kind: 'rename'; path: string } | { kind: 'delete'; path: string } | null;

export function FileExplorer() {
  const storeApi = useEditorStoreApi();
  const files = useEditor((s) => s.files);
  const activePath = useEditor((s) => s.activePath);
  const dirty = useEditor((s) => s.dirty);
  const permissions = useEditor((s) => s.permissions);
  const tree = useMemo(() => buildTree(Object.keys(files)), [files]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState<Draft>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = (result: { ok: true } | { ok: false; reason: string }) => {
    if (result.ok) {
      setDraft(null);
      setError(null);
    } else {
      setError(result.reason);
    }
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const pad = { paddingLeft: 8 + depth * 14 };
    if (node.kind === 'dir') {
      const isCollapsed = collapsed[node.path];
      return (
        <li key={node.path}>
          <button
            type="button"
            className="flex w-full items-center gap-1 py-[3px] pr-2 text-left text-dim hover:bg-raised"
            style={pad}
            aria-expanded={!isCollapsed}
            onClick={() => setCollapsed((c) => ({ ...c, [node.path]: !c[node.path] }))}
          >
            <IconChevron width={11} height={11} className={isCollapsed ? '' : 'rotate-90'} />
            <IconFolder width={13} height={13} />
            <span>{node.name}</span>
          </button>
          {!isCollapsed && <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul>}
        </li>
      );
    }

    const entry = files[node.path];
    const active = node.path === activePath;
    const renaming = draft?.kind === 'rename' && draft.path === node.path;
    const deleting = draft?.kind === 'delete' && draft.path === node.path;
    const canRename = permissions.canRenameFiles && !entry?.readOnly;
    const canDelete = permissions.canDeleteFiles && !entry?.readOnly;

    return (
      <li key={node.path} className="group">
        {renaming ? (
          <InlineNameForm
            style={pad}
            initial={node.path}
            label={`Rename ${node.path}`}
            onSubmit={(value) => finish(storeApi.getState().renameFile(node.path, value))}
            onCancel={() => {
              setDraft(null);
              setError(null);
            }}
          />
        ) : (
          <div
            className={`flex items-center pr-1 ${active ? 'bg-accent/15 text-ink' : 'text-dim hover:bg-raised'}`}
            style={pad}
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-1.5 py-[3px] text-left"
              aria-current={active ? 'true' : undefined}
              title={node.path}
              onClick={() => storeApi.getState().openFile(node.path)}
            >
              <IconFile width={13} height={13} />
              <span className="truncate">{node.name}</span>
              {entry?.readOnly && <IconLock width={11} height={11} className="shrink-0 text-faint" aria-label="read-only" />}
              {dirty[node.path] && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-label="unsaved changes" />}
            </button>
            {deleting ? (
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  className="rounded px-1.5 text-xs text-bad hover:bg-bad/20"
                  autoFocus
                  onClick={() => finish(storeApi.getState().deleteFile(node.path))}
                >
                  Delete
                </button>
                <button type="button" className="rounded px-1.5 text-xs text-dim hover:bg-line" onClick={() => setDraft(null)}>
                  Keep
                </button>
              </span>
            ) : (
              <span className="flex opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                {canRename && (
                  <button
                    type="button"
                    aria-label={`Rename ${node.path}`}
                    className="rounded p-1 text-faint hover:bg-line hover:text-ink"
                    onClick={() => {
                      setError(null);
                      setDraft({ kind: 'rename', path: node.path });
                    }}
                  >
                    <IconPencil width={12} height={12} />
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Delete ${node.path}`}
                    className="rounded p-1 text-faint hover:bg-line hover:text-bad"
                    onClick={() => {
                      setError(null);
                      setDraft({ kind: 'delete', path: node.path });
                    }}
                  >
                    <IconTrash width={12} height={12} />
                  </button>
                )}
              </span>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section aria-label="File explorer" className="flex min-h-0 flex-col text-sm">
      <div className="panel-title justify-between">
        <span>Files</span>
        {permissions.canCreateFiles && (
          <button
            type="button"
            className="btn btn-ghost !px-1.5 !py-0.5"
            aria-label="New file"
            title="New file"
            onClick={() => {
              setError(null);
              setDraft({ kind: 'create' });
            }}
          >
            <IconPlus width={12} height={12} />
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {draft?.kind === 'create' && (
          <InlineNameForm
            style={{ paddingLeft: 8 }}
            initial=""
            label="New file path"
            placeholder="src/helpers.js"
            onSubmit={(value) => finish(storeApi.getState().createFile(value))}
            onCancel={() => {
              setDraft(null);
              setError(null);
            }}
          />
        )}
        {error && (
          <p role="alert" className="px-3 py-1 text-xs text-bad">
            {error}
          </p>
        )}
        <ul>{tree.map((node) => renderNode(node, 0))}</ul>
        {tree.length === 0 && <p className="px-3 py-2 text-dim">This project has no files.</p>}
      </div>
    </section>
  );
}

function InlineNameForm({
  initial,
  label,
  placeholder,
  style,
  onSubmit,
  onCancel,
}: {
  initial: string;
  label: string;
  placeholder?: string;
  style?: React.CSSProperties;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(value);
  };
  return (
    <form onSubmit={submit} style={style} className="py-0.5 pr-2">
      <input
        className="input !py-0.5"
        aria-label={label}
        value={value}
        placeholder={placeholder}
        autoFocus
        spellCheck={false}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
        onBlur={() => {
          if (!value.trim() || value === initial) onCancel();
        }}
      />
    </form>
  );
}
