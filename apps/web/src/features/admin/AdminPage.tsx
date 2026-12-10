interface ModuleStatus {
  name: string;
  state: 'shell' | 'not implemented';
  note: string;
}

/** Status-only shell. Real admin features are assigned in docs/agent-tasks/AGENT_ADMIN.md. */
const MODULES: ModuleStatus[] = [
  { name: 'Event control', state: 'not implemented', note: 'Start, pause and end the event; adjust the timer.' },
  { name: 'Participants', state: 'not implemented', note: 'Import registration IDs, reset sessions, view activity.' },
  { name: 'Challenges', state: 'not implemented', note: 'Create challenges, starter files, public and hidden tests.' },
  { name: 'Judge queue', state: 'not implemented', note: 'Queue depth, worker health, rejudge a submission.' },
  { name: 'AI usage', state: 'not implemented', note: 'Budget per participant, provider errors, request log.' },
  { name: 'Leaderboard', state: 'not implemented', note: 'Freeze, unfreeze and export standings.' },
];

export function AdminPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-3 p-4">
      <h2 className="text-base font-semibold">Administration</h2>
      <p className="text-sm text-dim">
        This is the layout shell for organizers. None of the areas below can change anything yet.
      </p>
      <ul className="divide-y divide-line rounded border border-line">
        {MODULES.map((m) => (
          <li key={m.name} className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{m.name}</div>
              <div className="text-xs text-dim">{m.note}</div>
            </div>
            <span className="chip text-faint">{m.state}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
