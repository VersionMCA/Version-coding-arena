import type { AdminQuestionInput } from '@arena/shared/admin';
import { changeQuestionRuntime } from './questionDraft';

export function QuestionFiles({ value, change }: { value: AdminQuestionInput; change: (value: AdminQuestionInput) => void }) {
  const patchFile = (index: number, part: Partial<AdminQuestionInput['files'][number]>) => change({ ...value,
    files: value.files.map((file, i) => i === index ? { ...file, ...part } : file) });
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Runtime<select aria-label="Runtime" className="input mt-1" value={value.runtime} onChange={event => change(changeQuestionRuntime(value, event.target.value as AdminQuestionInput['runtime']))}>
        <option value="cpp">C++17</option><option value="python">Python 3</option><option value="javascript">JavaScript / Node.js 20</option>
      </select></label>
      <label className="text-sm">Entry file<input className="input mt-1 font-mono" value={value.entryFile} onChange={event => change({ ...value, entryFile: event.target.value })} /></label>
    </div>
    <div className="flex flex-wrap gap-4 text-xs">
      {(['canRenameFiles', 'canDeleteFiles'] as const).map((key, index) => <label key={key}>
        <input type="checkbox" checked={value.permissions[key]} onChange={event => change({ ...value, permissions: { ...value.permissions, [key]: event.target.checked } })} />
        {' '}{['Allow renaming files', 'Allow deleting files'][index]}
      </label>)}
    </div>
    {value.files.map((file, index) => <section key={index} aria-label={`Starter file ${index + 1}`} className="space-y-2 rounded border border-line p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 text-xs">File path<input className="input mt-1 font-mono" value={file.path} onChange={event => patchFile(index, { path: event.target.value })} /></label>
        <label className="text-xs">Language<select aria-label="Language" className="input mt-1" value={file.language} onChange={event => patchFile(index, { language: event.target.value as typeof file.language })}>
          {['cpp', 'python', 'javascript', 'typescript', 'json', 'markdown', 'plaintext'].map(language => <option key={language}>{language}</option>)}
        </select></label>
        <label className="mb-1 text-xs"><input type="checkbox" checked={file.editable} onChange={event => patchFile(index, { editable: event.target.checked })} /> Participant can edit</label>
        <button type="button" className="btn btn-ghost" disabled={value.files.length === 1} onClick={() => change({ ...value, files: value.files.filter((_, i) => i !== index) })}>Remove file</button>
      </div>
      <label className="block text-xs">Starter code<textarea aria-label="Starter code" spellCheck={false} className="input mt-1 font-mono text-xs" rows={10} value={file.content} onChange={event => patchFile(index, { content: event.target.value })} /></label>
    </section>)}
    <button type="button" className="btn" disabled={value.files.length >= 50} onClick={() => change({ ...value,
      files: [...value.files, { path: '', language: value.runtime, content: '', editable: true }] })}>Add starter file</button>
  </div>;
}
