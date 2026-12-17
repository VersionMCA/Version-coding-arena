import { useEffect, useState } from 'react';
import type { AISettings } from '@arena/shared';
import { useServices } from '../../services/ServicesContext';
import { useAsync } from '../../lib/useAsync';
export function AISettingsPanel({ eventId }: { eventId: string }) {
  const { admin } = useServices();
  const current = useAsync(() => admin.aiSettings(eventId), [admin, eventId]);
  const [value, setValue] = useState<AISettings | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState<string | null>(null);
  useEffect(() => { setValue(current.data); }, [current.data]);
  const save = async () => {
    if (!value || busy) return; setBusy(true); setMessage(null);
    try { const saved = await admin.configureAI(eventId, { enabled: value.enabled, proctored: value.proctored, budget: value.budget }); setValue(saved); setMessage('AI settings saved. Existing usage was preserved.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save AI settings.'); }
    finally { setBusy(false); }
  };
  return <section aria-label="AI settings" className="space-y-2 rounded border border-line p-3 text-xs">
    <h3 className="font-semibold">AI assistance</h3>
    {current.error && <p role="alert">{current.error} <button className="btn" onClick={current.reload}>Retry</button></p>}
    {value && <div className="flex flex-wrap items-center gap-4">
      <label className="flex items-center gap-1"><input type="checkbox" checked={value.enabled} onChange={event => setValue({ ...value, enabled: event.target.checked })} />Enable AI</label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={value.proctored} onChange={event => setValue({ ...value, proctored: event.target.checked })} />Proctored (AI disabled)</label>
      <label>Requests per participant<input aria-label="AI request allowance" type="number" min={0} max={500} className="input ml-2 !w-20 !py-1" value={value.budget}
        onChange={event => setValue({ ...value, budget: Number(event.target.value) })} /></label>
      <button className="btn" disabled={busy || !Number.isInteger(value.budget) || value.budget < 0 || value.budget > 500} onClick={() => void save()}>{busy ? 'Saving…' : 'Save AI settings'}</button>
      {!value.globallyEnabled && <span className="text-warn">AI is globally disabled in backend configuration.</span>}
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
