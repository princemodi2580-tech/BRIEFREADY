export function Toast({ toast, onDismiss }) {
  if (!toast) return null;
  return (
    <div className="toast-container" role="status" aria-live="polite">
      <div className="toast">
        <span>{toast.message}</span>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            className="toast__action"
            onClick={() => {
              toast.onAction();
              onDismiss();
            }}
          >
            {toast.actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
