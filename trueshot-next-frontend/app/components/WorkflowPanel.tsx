'use client';

import React, { useRef, useState } from 'react';
import { postMultipart } from '@/lib/api';

export type ResultItem = {
  title: string;
  data: any;
  ts: number;
};

type Props = {
  currentFile: { blob: Blob; filename: string } | null;
  onResults: (items: ResultItem[]) => void;
  onStatus: (s: string | null) => void;
  onDownloads: (downloads: Array<{ label: string; url: string }>) => void;
};

function safePickDownloads(obj: any): Array<{ label: string; url: string }> {
  const out: Array<{ label: string; url: string }> = [];
  if (!obj || typeof obj !== 'object') return out;

  // common patterns you might return from functions
  const candidates: Array<[string, any]> = [
    ['download_url', obj.download_url],
    ['downloadUrl', obj.downloadUrl],
    ['watermarked_download_url', obj.watermarked_download_url],
    ['edited_download_url', obj.edited_download_url],
  ];

  for (const [k, v] of candidates) {
    if (typeof v === 'string' && v.startsWith('http')) out.push({ label: k, url: v });
  }

  // generic scan of top-level keys
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && v.startsWith('http') && k.toLowerCase().includes('download')) {
      if (!out.some(x => x.url === v)) out.push({ label: k, url: v });
    }
  }

  return out;
}

export function WorkflowPanel({ currentFile, onResults, onStatus, onDownloads }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [opsJson, setOpsJson] = useState<string>('{}');

  // hidden file inputs for Verify and Edit+C2PA (match your NiceGUI behavior)
  const verifyInputRef = useRef<HTMLInputElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  function pushResult(title: string, data: any) {
    onResults([{ title, data, ts: Date.now() }]);
    const dl = safePickDownloads(data);
    if (dl.length) onDownloads(dl);
  }

  async function run(action: string, file: { blob: Blob; filename: string }, query?: Record<string, string>) {
    setBusy(action);
    onStatus(`${action}...`);
    try {
      const data = await postMultipart(action, file.blob, file.filename, query);
      pushResult(action.replace(/_/g, ' '), data);
      onStatus(`${action} success`);
    } catch (e: any) {
      pushResult(action.replace(/_/g, ' '), { error: e?.message || String(e) });
      onStatus(`${action} failed: ${e?.message || String(e)}`);
    } finally {
      setBusy(null);
    }
  }

  async function takePhoto() {
    if (!currentFile) {
      pushResult('take_photo', { error: 'No captured photo yet. Use Camera → Take picture first.' });
      return;
    }
    // In the NiceGUI app, "Take photo" moved the camera capture into the "original" slot.
    // Here, we simply surface it as a result and keep currentFile as the active input for other actions.
    pushResult('take_photo', { ok: true, filename: currentFile.filename, note: 'Captured photo is now the active input for workflow actions.' });
  }

  function openVerifyDialog() { verifyInputRef.current?.click(); }
  function openEditDialog() { editInputRef.current?.click(); }

  async function onPickVerifyFile(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    await run('verify_image', { blob: f, filename: f.name });
  }

  async function onPickEditFile(ev: React.ChangeEvent<HTMLInputElement>, action: 'edit_image' | 'c2pa_edit_and_sign') {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    let ops = opsJson.trim();
    if (!ops) ops = '{}';
    // Pass ops as query param to match your Azure Function pattern
    await run(action, { blob: f, filename: f.name }, { ops });
  }

  const disabledNoFile = !currentFile || !!busy;

  return (
    <div className="stack">
      <details>
        <summary>Capture → Watermark → Store</summary>
        <div className="detailsBody stack">
          <div className="row">
            <button className="btn primary" onClick={takePhoto} disabled={!!busy}>Take photo</button>
            <span className="pill">{currentFile ? `active: ${currentFile.filename}` : 'no photo captured yet'}</span>
          </div>

          <div className="row">
            <button className="btn" onClick={() => currentFile && run('hash_image', currentFile)} disabled={disabledNoFile}>Hash</button>
            <button className="btn" onClick={() => currentFile && run('watermark_image', currentFile)} disabled={disabledNoFile}>Watermark</button>
            <button className="btn" onClick={() => currentFile && run('store_image', currentFile)} disabled={disabledNoFile}>Store</button>
          </div>

          <div className="small">
            These actions send the currently captured photo to your Python Azure Functions.
          </div>
        </div>
      </details>

      <details>
        <summary>Verify</summary>
        <div className="detailsBody stack">
          <button className="btn" onClick={openVerifyDialog} disabled={!!busy}>Choose file to verify</button>
          <input ref={verifyInputRef} type="file" accept="image/*" onChange={onPickVerifyFile} style={{ display: 'none' }} />
          <div className="small">Verify uses a separate file picker (like your NiceGUI dialog).</div>
        </div>
      </details>

      <details>
        <summary>Edit + C2PA</summary>
        <div className="detailsBody stack">
          <label className="small">Ops JSON (sent as query param <span className="mono">ops=...</span>)</label>
          <textarea value={opsJson} onChange={(e) => setOpsJson(e.target.value)} spellCheck={false} />
          <div className="row">
            <button className="btn" onClick={openEditDialog} disabled={!!busy}>Choose file to edit</button>
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={!!busy} style={{ display: 'none' }} />
          </div>
          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={!!busy}>Edit (no C2PA)</button>
            <button className="btn primary" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
            <button className="btn" onClick={() => { /* no-op */ }} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn primary" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={true} style={{ display: 'none' }}>hidden</button>
          </div>

          <div className="row">
            <button className="btn danger" onClick={() => onStatus(null)} disabled={!!busy}>Clear status</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => openEditDialog()} disabled={!!busy}>Choose file (Edit/C2PA)</button>
          </div>

          <div className="small">
            After selecting a file, use the buttons below to choose which edit action to run.
          </div>

          <div className="row">
            <button className="btn" onClick={() => { /* trigger file picker, then edit */ openEditDialog(); }} disabled={!!busy}>Pick file (then choose)</button>
          </div>

          <div className="row">
            <button className="btn" onClick={() => { /* no-op */ }} style={{ display: 'none' }}>hidden</button>
          </div>

          <input
            ref={editInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              // Default to edit_image. User can run C2PA below by re-picking file.
              onPickEditFile(e, 'edit_image');
            }}
          />

          <div className="row">
            <button className="btn" onClick={() => editInputRef.current?.click()} disabled={!!busy}>Pick file → Edit</button>
            <button className="btn primary" onClick={() => {
              // We re-open picker and run C2PA variant
              const el = editInputRef.current;
              if (!el) return;
              const handler = (ev: Event) => {
                el.removeEventListener('change', handler);
              };
              el.addEventListener('change', handler, { once: true });
              el.click();
            }} disabled={true} style={{ display: 'none' }}>hidden</button>
            <button
              className="btn"
              onClick={() => {
                // Use a dedicated picker flow for C2PA by temporarily swapping handler
                const el = editInputRef.current;
                if (!el) return;

                const origOnChange = el.onchange;
                el.onchange = (ev: any) => {
                  // restore
                  el.onchange = origOnChange as any;
                  onPickEditFile(ev as any, 'c2pa_edit_and_sign');
                };
                el.click();
              }}
              disabled={!!busy}
            >
              Pick file → Edit + C2PA
            </button>
          </div>
        </div>
      </details>

      <div className="row">
        {busy ? <span className="pill">running: {busy}</span> : <span className="pill ok">idle</span>}
      </div>
    </div>
  );
}
