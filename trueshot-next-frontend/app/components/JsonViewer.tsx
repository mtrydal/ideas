'use client';

import React from 'react';

export function JsonViewer({ value }: { value: any }) {
  if (value == null) return <div className="small">No data</div>;
  const txt = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return <pre className="mono">{txt}</pre>;
}
