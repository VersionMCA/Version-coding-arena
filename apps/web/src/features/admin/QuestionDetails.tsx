import type { AdminQuestionInput } from '@arena/shared/admin';
import { questionSlug } from './questionDraft';

export function QuestionDetails({ value, change }: { value: AdminQuestionInput; change: (value: AdminQuestionInput) => void }) {
  const patch = (part: Partial<AdminQuestionInput>) => change({ ...value, ...part });
  return <div className="grid gap-3 md:grid-cols-2">
    <label className="text-sm">Title<input className="input mt-1" value={value.title} maxLength={160} onChange={event => {
      const title = event.target.value;
      patch({ title, ...(!value.slug || value.slug === questionSlug(value.title) ? { slug: questionSlug(title) } : {}) });
    }} /></label>
    <label className="text-sm">Slug<input className="input mt-1 font-mono" value={value.slug} maxLength={80} onChange={event => patch({ slug: event.target.value })} /></label>
    <label className="text-sm md:col-span-2">Summary<textarea className="input mt-1" rows={2} value={value.summary} maxLength={500} onChange={event => patch({ summary: event.target.value })} /></label>
    <label className="text-sm md:col-span-2">Problem description<textarea className="input mt-1" rows={8} value={value.description} onChange={event => patch({ description: event.target.value })} /></label>
    <label className="text-sm">Difficulty<select aria-label="Difficulty" className="input mt-1" value={value.difficulty} onChange={event => patch({ difficulty: event.target.value as AdminQuestionInput['difficulty'] })}>
      <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
    </select></label>
    <label className="text-sm">Maximum points<input className="input mt-1" type="number" min={1} max={1000000} value={value.maxScore} onChange={event => patch({ maxScore: Number(event.target.value) })} /></label>
    <label className="text-sm">Requirements (one per line)<textarea className="input mt-1" rows={4} value={value.requirements.join('\n')} onChange={event => patch({ requirements: event.target.value.split('\n') })} /></label>
    <label className="text-sm">Instructions (one per line)<textarea className="input mt-1" rows={4} value={value.instructions.join('\n')} onChange={event => patch({ instructions: event.target.value.split('\n') })} /></label>
    <label className="text-sm md:col-span-2">Tags (comma separated)<input className="input mt-1" value={value.tags.join(',')} onChange={event => patch({ tags: event.target.value ? event.target.value.split(',') : [] })} /></label>
  </div>;
}
