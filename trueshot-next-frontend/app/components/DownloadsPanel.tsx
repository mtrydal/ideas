'use client';

import React from 'react';

export function DownloadsPanel({ downloads }: { downloads: Array<{ label: string; url: string }> }) {
  if (!downloads.length) return <div className="small">No downloads yet.</div>;
  return (
    <div className="stack">
      {downloads.map((d, i) => (
        <div key={i} className="row" style={{ justifyContent: 'space-between' }}>
          <div className="small">{d.label}</div>
          <a className="btn" href={d.url} target="_blank" rel="noreferrer">Download</a>
        </div>
      ))}
    </div>
  );
}
