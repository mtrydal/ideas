'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

import { DownloadsPanel, type DownloadItem, type ResultItem } from './components/DownloadsPanel';
import { ResultsPanel } from './components/ResultsPanel';

// ✅ CHANGE THIS IMPORT to your actual camera component path/export.
// Examples you might have:
//   import { CameraPanel } from './components/CameraPanel';
//   import CameraPanel from './components/CameraPanel';
//   import { Camera } from './components/Camera';
import { CameraPanel } from './components/CameraPanel';

export default function HomeClient() {
  const router = useRouter();

  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [lastCapture, setLastCapture] = useState<{ blob: Blob; filename: string; mime: string } | null>(null);

  const addDownloads = useCallback((items: DownloadItem[]) => {
    setDownloads(prev => {
      const next = [...items, ...prev];
      return next.slice(0, 50);
    });
  }, []);

  const addResults = useCallback((items: ResultItem[]) => {
    setResults(prev => {
      const next = [...items, ...prev];
      return next.slice(0, 80);
    });
  }, []);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  // Called by camera component when it captures an image
  const onCaptured = useCallback((blob: Blob, filename?: string, mime?: string) => {
    const safeMime = mime || blob.type || 'image/jpeg';
    const safeName = filename || `camera_${Date.now()}.jpg`;

    setLastCapture({ blob, filename: safeName, mime: safeMime });

    const url = URL.createObjectURL(blob);

    addDownloads([
      {
        label: 'camera_original',
        url,
        blob,
        filename: safeName,
        mime: safeMime,
      },
    ]);

    addResults([{ title: 'take_photo', data: { ok: true, filename: safeName }, ts: Date.now() }]);
  }, [addDownloads, addResults]);

  // DownloadsPanel calls this when you click "Take photo" in its buttons
  const onTakePhoto = useCallback(async (): Promise<DownloadItem> => {
    if (!lastCapture) throw new Error('No photo captured yet. Use the camera to capture a photo first.');

    const url = URL.createObjectURL(lastCapture.blob);

    return {
      label: 'camera_original',
      url,
      blob: lastCapture.blob,
      filename: lastCapture.filename,
      mime: lastCapture.mime,
    };
  }, [lastCapture]);

  const subtitle = useMemo(() => {
    const nImg = downloads.length;
    const nRes = results.length;
    if (!nImg && !nRes) return 'Capture a photo and run operations from Downloads.';
    return `${nImg} image(s) in session · ${nRes} result(s)`;
  }, [downloads.length, results.length]);

  const clearSession = useCallback(() => {
    for (const d of downloads) {
      if (d.url?.startsWith('blob:')) URL.revokeObjectURL(d.url);
    }
    setDownloads([]);
    setResults([]);
    setLastCapture(null);
  }, [downloads]);

  return (
    <main>
      {/* Header */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="stack" style={{ gap: 4 }}>
            <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 0.2 }}>Trueshot</div>
            <div className="small" style={{ opacity: 0.85 }}>{subtitle}</div>
          </div>
          <button className="btn" onClick={logout}>Logout</button>
        </div>
      </div>

      {/* One-column layout */}
      <div className="stack" style={{ gap: 12 }}>
        {/* Camera */}
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="pill">Camera</div>
            <div className="small" style={{ opacity: 0.8 }}>Start/Stop and capture</div>
          </div>

          <div style={{ marginTop: 10 }}>
            <CameraPanel onCaptured={onCaptured} />
          </div>
        </div>

        {/* Downloads */}
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="pill">Downloads</div>
            <div className="small" style={{ opacity: 0.8 }}>Carousel + actions</div>
          </div>

          <div style={{ marginTop: 10 }}>
            <DownloadsPanel
              downloads={downloads}
              onAddDownloads={addDownloads}
              onResults={addResults}
              onTakePhoto={onTakePhoto}
            />
          </div>
        </div>

        {/* Results */}
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="pill">Results</div>
            <div className="small" style={{ opacity: 0.8 }}>Status + details</div>
          </div>

          <div style={{ marginTop: 10 }}>
            <ResultsPanel items={results} />
          </div>
        </div>

        {/* Clear session */}
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn" onClick={clearSession} disabled={!downloads.length && !results.length}>
            Clear session
          </button>
        </div>
      </div>
    </main>
  );
}
