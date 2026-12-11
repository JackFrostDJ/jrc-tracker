'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="page" style={{ alignItems: 'center', paddingTop: 80, textAlign: 'center' }}>
      <h1 className="display" style={{ margin: 0 }}>Something went wrong</h1>
      <p className="muted" style={{ fontSize: 14 }}>The list couldn’t be loaded. Try again in a moment.</p>
      <button type="button" className="btn primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
