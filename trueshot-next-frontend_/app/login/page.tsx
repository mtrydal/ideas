'use client';

import React, { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const params = useSearchParams();

  const next = useMemo(() => params.get('next') || '/', [params]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);

    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data?.ok) {
        throw new Error(data?.error || `Login failed (${r.status})`);
      }

      router.replace(next);
      router.refresh();
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <div className="stack" style={{ maxWidth: 520, margin: '0 auto' }}>
        <div className="card">
          <h1 style={{ marginBottom: 6 }}>Trueshot</h1>
          <p className="sub" style={{ marginTop: 0 }}>
            Sign in to access the app.
          </p>

          <form className="stack" onSubmit={onSubmit}>
            <div className="stack" style={{ gap: 6 }}>
              <label className="small">Username</label>
              <input
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="admin"
                disabled={busy}
              />
            </div>

            <div className="stack" style={{ gap: 6 }}>
              <label className="small">Password</label>
              <input
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="••••••••"
                type="password"
                disabled={busy}
              />
            </div>

            {err ? <div className="pill err">{err}</div> : null}

            <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
              <button className="btn primary" type="submit" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>

              <div className="small" style={{ opacity: 0.85 }}>
                Tip: set <span className="mono">AUTH_USERNAME</span> and <span className="mono">AUTH_PASSWORD</span>
              </div>
            </div>
          </form>
        </div>

        <div className="small" style={{ opacity: 0.7, textAlign: 'center' }}>
          © Trueshot
        </div>
      </div>
    </main>
  );
}
