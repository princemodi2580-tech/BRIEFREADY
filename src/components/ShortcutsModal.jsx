const SHORTCUTS = [
  { keys: ['Ctrl', 'Enter'], desc: 'Review pasted client request' },
  { keys: ['Ctrl', 'S'], desc: 'Save the active draft immediately' },
  { keys: ['1'], desc: 'Open Findings tab (inside review)' },
  { keys: ['2'], desc: 'Open Project Brief tab' },
  { keys: ['3'], desc: 'Open Checklist tab' },
  { keys: ['4'], desc: 'Open Client Questions tab' },
  { keys: ['?'], desc: 'Toggle this shortcuts dialog' },
  { keys: ['Esc'], desc: 'Close dialog' },
];

export function ShortcutsModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="card modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
      >
        <div className="modal-dialog__head">
          <h2 id="shortcuts-title">Keyboard Shortcuts</h2>
          <button
            type="button"
            className="btn btn--subtle btn--sm"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
          >
            Close
          </button>
        </div>

        <p className="muted" style={{ fontSize: '13px' }}>
          Single-key shortcuts apply when you aren’t typing in a text box.
        </p>

        <div className="shortcuts-list">
          {SHORTCUTS.map((sc) => (
            <div key={sc.desc} className="shortcut-row">
              <span>{sc.desc}</span>
              <span className="shortcut-keys">
                {sc.keys.map((k, idx) => (
                  <span key={k}>
                    {idx > 0 && <span className="muted"> + </span>}
                    <kbd className="kbd-key">{k}</kbd>
                  </span>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
