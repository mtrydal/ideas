'use client';

import React from 'react';
import { JsonViewer } from './JsonViewer';
import type { ResultItem } from './WorkflowPanel';

export function ResultsPanel({ items }: { items: ResultItem[] }) {
  if (!items.length) {
    return <div className="small">No results yet.</div>;
  }
  return (
    <div className="stack">
      {items.map((it, idx) => (
        <div key={`${it.ts}-${idx}`}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div style={{ fontWeight: 800 }}>{it.title}</div>
            <div className="pill">{new Date(it.ts).toLocaleTimeString()}</div>
          </div>
          <JsonViewer value={it.data} />
          <hr />
        </div>
      ))}
    </div>
  );
}
