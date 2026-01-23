'use client';

import React, { useRef, useState } from 'react';
import { CameraPanel, type CameraHandle } from './components/CameraPanel';
import { DownloadsPanel, type DownloadItem, type ResultItem } from './components/DownloadsPanel';
import { ResultsPanel } from './components/ResultsPanel';

export default function Page() {
  const camRef = useRef<CameraHandle | null>(null);

  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);

  function addResults(items: ResultItem[]) {
    setResults(prev => [...items, ...prev]);
  }

  function addDownloads(items: DownloadItem[]) {
    setDownloads(prev => {
      const merged = [...items, ...prev];

      const byUrl = new Map<string, DownloadItem>();
      for (const it of merged) {
        const existing = byUrl.get(it.url);
        if (!existing) byUrl.set(it.url, it);
        else {
          byUrl.set(it.url, {
            ...existing,
            ...it,
            blob: it.blob ?? existing.blob,
            filename: it.filename ?? existing.filename,
            mime: it.mime ?? existing.mime,
          });
        }
      }
      return Array.from(byUrl.values());
    });
  }

  async function takePhoto(): Promise<DownloadItem> {
    const cam = camRef.current;
    if (!cam) throw new Error('Camera not ready');

    const cap = await cam.takePhoto();
    return {
      label: 'original_photo',
      url: cap.previewUrl,
      blob: cap.blob,
      mime: cap.blob.type || 'image/jpeg',
      filename: cap.filename,
    };
  }

  function clearDownloads() {
    setDownloads(prev => {
      for (const d of prev) {
        if (d.url.startsWith('blob:')) {
          try { URL.revokeObjectURL(d.url); } catch {}
        }
      }
      return [];
    });
  }

  return (
    <main>
      <h1>Trueshot</h1>

      <div className="stack" style={{ gap: 14 }}>
        <div className="card">
          <details open>
            <summary className="row" style={{ cursor: 'pointer', userSelect: 'none' }}>
              <span style={{ fontWeight: 800 }}>Camera</span>
            </summary>
            <div style={{ marginTop: 12 }}>
              <CameraPanel ref={camRef} />
            </div>
          </details>
        </div>

        <div className="card">
          <h2>Downloads</h2>
          <DownloadsPanel
            downloads={downloads}
            onAddDownloads={addDownloads}
            onResults={addResults}
            onTakePhoto={takePhoto}
          />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" onClick={clearDownloads}>Clear downloads</button>
          </div>
        </div>

        <div className="card">
          <h2>Results</h2>
          <ResultsPanel items={results} />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" onClick={() => setResults([])}>Clear results</button>
          </div>
        </div>
      </div>
    </main>
  );
}
