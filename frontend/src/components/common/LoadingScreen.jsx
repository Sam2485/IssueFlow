export function LoadingScreen({ message = 'Restoring session...' }) {
  return (
    <div className="fullpage-loader" role="status" aria-live="polite">
      <span className="spinner spinner--lg" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
