export function AuthStatusUnavailable({ isRetrying, onRetry }: { isRetrying: boolean; onRetry: () => void }) {
  return <div className="nav-auth-unavailable" role="status">
    <span className="admin-muted">Account status temporarily unavailable</span>
    <button className="small-action" type="button" onClick={onRetry} disabled={isRetrying}>
      {isRetrying ? "Checking..." : "Try again"}
    </button>
  </div>;
}
