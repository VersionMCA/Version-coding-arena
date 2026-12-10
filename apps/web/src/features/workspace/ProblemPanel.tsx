import type { Challenge } from '@arena/shared';
import { Inline } from '../../components/Inline';

export function ProblemPanel({ challenge }: { challenge: Challenge }) {
  return (
    <section aria-label="Problem statement" className="min-h-0 flex-1 overflow-auto">
      <div className="space-y-4 p-3 text-sm leading-relaxed">
        <div className="space-y-2">
          {challenge.description.split('\n\n').map((p, i) => (
            <p key={i}><Inline text={p} /></p>
          ))}
        </div>
        <Block title="Requirements" items={challenge.requirements} />
        <Block title="Instructions" items={challenge.instructions} />
        <div>
          <h3 className="mb-1.5 text-xs font-semibold text-dim">Sample tests</h3>
          <div className="space-y-2">
            {challenge.samples.map((s) => (
              <div key={s.id} className="rounded border border-line">
                <div className="border-b border-line bg-panel px-2 py-1 text-xs text-dim">{s.name}</div>
                <div className="grid grid-cols-2 gap-px bg-line">
                  <Sample label="Input" value={s.input} />
                  <Sample label="Output" value={s.expectedOutput} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Block({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold text-dim">{title}</h3>
      <ul className="list-disc space-y-1 pl-4 marker:text-faint">
        {items.map((item, i) => (
          <li key={i}><Inline text={item} /></li>
        ))}
      </ul>
    </div>
  );
}

function Sample({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 bg-bg p-1.5">
      <div className="mb-0.5 text-[11px] text-faint">{label}</div>
      <pre className="overflow-auto whitespace-pre-wrap break-all font-mono text-xs">{value.replace(/\n$/, '')}</pre>
    </div>
  );
}
