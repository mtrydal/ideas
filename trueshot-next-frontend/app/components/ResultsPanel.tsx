'use client';

import React, { useEffect, useState } from 'react';
import { JsonViewer } from './JsonViewer';

export type ResultItem = {
  title: string;
  data: any;
  ts: number;
};

export function ResultsPanel({ items }: { items: ResultItem[] }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!items.length) setIdx(0);
    else setIdx(i => Math.min(Math.max(i, 0), items.length - 1));
  }, [items.length]);

  if (!items.length) return <div className="small">No results yet.</div>;

  const current = items[idx];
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

      <JsonViewer value={current.data} />
    </div>
  );
}
