import { useEffect, useState, type ReactNode } from 'react';

interface Props {
  label: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  title?: string;
  className?: string;
  disabled?: boolean;
}

/** Two-step inline confirmation. Avoids window.confirm, which is blocked in some kiosk/test setups. */
export function ConfirmAction({ label, confirmLabel, onConfirm, title, className = 'btn btn-ghost', disabled }: Props) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);

  if (!armed) {
    return (
      <button type="button" className={className} title={title} disabled={disabled} onClick={() => setArmed(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label={confirmLabel}>
      <button
        type="button"
        className="btn btn-danger"
        autoFocus
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setArmed(false)}>
        Cancel
      </button>
    </span>
  );
}
