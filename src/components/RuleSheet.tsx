import { useEffect } from 'react';
import { RULE_TEXT } from '../engine/codex';
import type { RuleKey } from '../engine/types';

export default function RuleSheet({ rule, onClose }: { rule: RuleKey; onClose: () => void }) {
  const r = RULE_TEXT[rule];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={r.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h3>{r.title}</h3>
        <p>{r.body}</p>
        <button className="btn" onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  );
}
