import type { AdminQuestionInput } from '@arena/shared/admin';

export function QuestionTests({ value, change }: { value: AdminQuestionInput; change: (value: AdminQuestionInput) => void }) {
  const patchTest = (index: number, part: Partial<AdminQuestionInput['testCases'][number]>) => change({ ...value,
    testCases: value.testCases.map((test, i) => i === index ? { ...test, ...part } : test) });
  const add = (isPublic: boolean) => change({ ...value, testCases: [...value.testCases,
    { name: `${isPublic ? 'Sample' : 'Hidden test'} ${value.testCases.length + 1}`, input: '', expectedOutput: '', weight: 1, isPublic }] });
  return <div className="space-y-3">
    <p className="text-xs text-dim">Inputs go to stdin. Cases require a successful exit and matching output; trailing whitespace is ignored. Hidden inputs and expected outputs are visible only to organizers.</p>
    <p className="text-sm">{value.testCases.filter(test => test.isPublic).length} public · {value.testCases.filter(test => !test.isPublic).length} hidden</p>
    {value.testCases.map((test, index) => <section key={test.id ?? index} aria-label={`Test case ${index + 1}`} className="space-y-2 rounded border border-line p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_8rem_6rem_auto]">
        <label className="text-xs">Case name<input className="input mt-1" value={test.name} onChange={event => patchTest(index, { name: event.target.value })} /></label>
        <label className="text-xs">Visibility<select aria-label="Visibility" className="input mt-1" value={test.isPublic ? 'public' : 'hidden'} onChange={event => patchTest(index, { isPublic: event.target.value === 'public' })}>
          <option value="hidden">Hidden</option><option value="public">Public sample</option>
        </select></label>
        <label className="text-xs">Weight<input className="input mt-1" type="number" min={1} max={1000000} value={test.weight} onChange={event => patchTest(index, { weight: Number(event.target.value) })} /></label>
        <button type="button" className="btn btn-ghost self-end" onClick={() => change({ ...value, testCases: value.testCases.filter((_, i) => i !== index) })}>Remove case</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs">Input<textarea aria-label="Input" className="input mt-1 font-mono text-xs" rows={5} spellCheck={false} value={test.input} onChange={event => patchTest(index, { input: event.target.value })} /></label>
        <label className="text-xs">Expected output<textarea aria-label="Expected output" className="input mt-1 font-mono text-xs" rows={5} spellCheck={false} value={test.expectedOutput} onChange={event => patchTest(index, { expectedOutput: event.target.value })} /></label>
      </div>
    </section>)}
    {value.testCases.length === 0 && <p className="text-sm text-dim">Add at least one public sample and one hidden test before publishing.</p>}
    <div className="flex gap-2">
      <button type="button" className="btn" disabled={value.testCases.length >= 100} onClick={() => add(true)}>Add public sample</button>
      <button type="button" className="btn" disabled={value.testCases.length >= 100} onClick={() => add(false)}>Add hidden test</button>
    </div>
  </div>;
}
