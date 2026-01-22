'use client';

import React, { useMemo, useState } from 'react';
import { CameraPanel, CameraCapture } from './components/CameraPanel';
import { WorkflowPanel } from './components/workflow/WorkflowPanel';
import type { ResultItem } from './components/workflow/types';
import { ResultsPanel } from './components/ResultsPanel';
import { DownloadsPanel } from './components/DownloadsPanel';

export default function Page() {
  const [capture, setCapture] = useState<CameraCapture | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [downloads, setDownloads] = useState<Array<{ label: string; url: string }>>([]);

  const activeFile = useMemo(() => {
    if (!capture) return null;
    return { blob: capture.blob, filename: capture.filename };
  }, [capture]);

  function addResults(items: ResultItem[]) {
    // newest on top
    setResults(prev => [...items, ...prev]);
  }

  function addDownloads(items: Array<{ label: string; url: string }>) {
    setDownloads(prev => {
      const merged = [...items, ...prev];
      const seen = new Set<string>();
      return merged.filter(x => {
        const key = x.url;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    });
  }

  return (
    <main>
      <h1>Trueshot</h1>
      <p className="sub">
        Next.js frontend that matches the NiceGUI workflow (Camera → Take picture → Workflow actions),
        calling your existing Python Azure Functions.
      </p>

      <div className="grid">
        <div className="stack">
          <div className="card">
            <h2>Camera</h2>
            <CameraPanel
              onCapture={(cap) => {
                setCapture(cap);
                setStatus(`captured ${cap.width}x${cap.height}`);
              }}
            />
          </div>

          <div className="card">
            <h2>Preview</h2>
            {capture ? (
              <div className="stack">
                <div className="videoWrap">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="preview" src={capture.previewUrl} alt="Captured preview" />
                </div>
                <div className="row">
                  <span className="pill">{capture.filename}</span>
                  <span className="pill">{capture.width}×{capture.height}</span>
                  <button className="btn danger" onClick={() => setCapture(null)}>Clear</button>
                </div>
              </div>
            ) : (
              <div className="small">No capture yet.</div>
            )}
          </div>

          <div className="card">
            <h2>Workflow</h2>
            <WorkflowPanel
              currentFile={activeFile}
              onResults={addResults}
              onStatus={setStatus}
              onDownloads={addDownloads}
            />
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <h2>Status</h2>
            {status ? <div className="pill">{status}</div> : <div className="small">No status.</div>}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" onClick={() => setStatus(null)}>Clear</button>
              <button className="btn" onClick={() => { setResults([]); setDownloads([]); }}>Clear results</button>
            </div>
          </div>

          <div className="card">
            <h2>Downloads</h2>
            <DownloadsPanel downloads={downloads} />
          </div>

          <div className="card">
            <h2>Results</h2>
            <ResultsPanel items={results} />
          </div>
        </div>
      </div>
    </main>
  );
}
