'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { JsonViewer } from './JsonViewer';

export type ResultItem = {
  title: string;
  data: any;
  ts: number;
};

function truthyOk(data: any): boolean {
  if (!data || typeof data !== 'object') return false;

  if (data.ok === true) return true;
  if (data.verified === true) return true;

  const status = typeof data.status === 'string' ? data.status.toLowerCase() : '';
  const result = typeof data.result === 'string' ? data.result.toLowerCase() : '';
  if (status === 'ok' || result === 'ok') return true;

  if (data.result && typeof data.result === 'object') {
    const action = typeof data.result.action === 'string' ? data.result.action.toLowerCase() : '';
    if (action === 'inserted' || action === 'updated' || action === 'stored') return true;
    if (data.result.id != null) return true;
  }

  if (data.id != null || data.created_at) return true;

  return false;
}

function statusMessage(title: string, data: any): { ok: boolean; msg: string } {
  const t = (title || '').toLowerCase();

  if (t.includes('store_image')) {
    if (truthyOk(data)) return { ok: true, msg: 'Trueshot stored ✅' };
    return { ok: false, msg: 'Store failed ❌' };
  }

  if (t.includes('verify_image')) {
    if (data?.verified === true) return { ok: true, msg: 'It’s a Trueshot ✅' };
    if (data?.verified === false) return { ok: false, msg: 'No Trueshot match ❌' };
    if (truthyOk(data)) return { ok: true, msg: 'Verify OK ✅' };
    return { ok: false, msg: 'Verify failed ❌' };
  }

  if (t.includes('watermark_image')) {
    if (truthyOk(data)) return { ok: true, msg: 'Trueshot watermarked ✅' };
    return { ok: true, msg: 'Watermark done ✅' };
  }

  if (t.includes('hash_image')) {
    if (data?.sha256) return { ok: true, msg: 'Hashed ✅' };
    if (truthyOk(data)) return { ok: true, msg: 'Hashed ✅' };
    return { ok: false, msg: 'Hash failed ❌' };
  }

  if (t.includes('edit_image')) {
    if (truthyOk(data)) return { ok: true, msg: 'Edit preview ready ✅' };
    return { ok: true, msg: 'Edit preview ready ✅' };
  }

  if (t.includes('c2pa_edit_and_sign')) {
    if (truthyOk(data)) return { ok: true, msg: 'C2PA signed ✅' };
    return { ok: true, msg: 'C2PA done ✅' };
  }

  if (data?.error) return { ok: false, msg: 'Error ❌' };
  return { ok: true, msg: 'Done ✅' };
}

export function ResultsPanel({ items }: { items: ResultItem[] }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!items.length) setIdx(0);
    else setIdx(i => Math.min(Math.max(i, 0), items.length - 1));
  }, [items.length]);

  // ✅ Always compute "current" safely and call hooks unconditionally
  const current = items.length ? items[idx] : ({ title: '', data: null, ts: Date.now() } as ResultItem);

  const status = useMemo(() => statusMessage(current.title, current.data), [current.title, current.data]);

  // Now it is safe to conditionally render
  if (!items.length) return <div className="small">No results yet.</div>;

  const canPrev = idx > 0;
  const canNext = idx < items.length - 1;

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="btn" onClick={() => setIdx(i => Math.max(0, i - 1))} disabled={!canPrev}>◀</button>

        <div className="stack" style={{ flex: 1, margin: '0 10px' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="pill">{current.title}</div>
            <div className="small">{idx + 1} / {items.length}</div>
          </div>
          <div className="small">{new Date(current.ts).toLocaleTimeString()}</div>
        </div>

        <button className="btn" onClick={() => setIdx(i => Math.min(items.length - 1, i + 1))} disabled={!canNext}>▶</button>
      </div>

      <div
        style={{
          borderRadius: 16,
          padding: '14px 14px',
          border: '1px solid rgba(255,255,255,0.12)',
          background: status.ok ? 'rgba(0, 200, 120, 0.18)' : 'rgba(255, 80, 80, 0.18)',
        }}
      >
        <div
          style={{
            fontSize: 22,
            fontWeight: 800,
            lineHeight: 1.2,
            color: status.ok ? '#2dffb6' : '#ff8a8a',
          }}
        >
          {status.msg}
        </div>
      </div>

      <details>
        <summary className="small" style={{ cursor: 'pointer', userSelect: 'none' }}>
          Details (JSON)
        </summary>
        <div style={{ marginTop: 10 }}>
          <JsonViewer value={current.data} />
        </div>
      </details>
    </div>
  );
}
