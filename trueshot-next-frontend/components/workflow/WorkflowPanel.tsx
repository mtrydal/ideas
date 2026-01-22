'use client';

import React, { useMemo, useState } from 'react';
import type { DownloadItem, FileLike, ResultItem, WorkflowAction } from './types';
import { safePickDownloads } from './downloads';
import { normalizeJson, boolToQuery } from './query';
import { runAction } from './runAction';
import { FilePicker } from './filePickers';

type Props = {
  currentFile: FileLike | null;
  onResults: (items: ResultItem[]) => void;
  onStatus: (s: string | null) => void;
  onDownloads: (downloads: DownloadItem[]) => void;
};

type EditMode = 'edit_image' | 'c2pa_edit_and_sign';

export function WorkflowPanel({ currentFile, onResults, onStatus, onDownloads }: Props) {
  const [busy, setBusy] = useState<WorkflowAction | null>(null);

  const [opsJson, setOpsJson] = useState<string>('{}');
  const [includeBytes, setIncludeBytes] = useState<boolean>(true);

  // For edit flow: choose file once, then run either edit or c2pa
  const [pickedEditFile, setPickedEditFile] = useState<File | null>(null);

  const disabledNoFile = !currentFile || !!busy;

  const queryCommon = useMemo(() => {
    return { include_bytes: boolToQuery(includeBytes) };
  }, [includeBytes]);

  function pushResult(title: string, data: any) {
    onResults([{ title, data, ts: Date.now() }]);
    const dl = safePickDownloads(data);
    if (dl.length) onDownloads(dl);
  }

  async function run(
    action: WorkflowAction,
    file: FileLike,
    query?: Record<string, string>,
    jsonBody?: any,
  ) {
    setBusy(action);
    onStatus(`${action}...`);
    try {
      const data = await runAction(action, file, query, jsonBody);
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
    pushResult('take_photo', {
      ok: true,
      filename: currentFile.filename,
      note: 'Captured photo is now the active input for workflow actions.',
    });
  }

  async function doStoreFromCurrent() {
    if (!currentFile) return;

    // Adjust this JSON payload to match your store_image Azure Function contract.
    // Common pattern: send image bytes as base64 or send sha256 + metadata.
    // If your store function expects multipart instead, we’ll flip it back.
    const base64 = await blobToBase64(currentFile.blob);

    const payload = {
      filename: currentFile.filename,
      image_base64: base64,
      // you can add: metadata, tags, client_ts, etc.
    };

    await run('store_image', currentFile, undefined, payload);
  }

  async function doHash() {
    if (!currentFile) return;
    await run('hash_image', currentFile);
  }

  async function doWatermark() {
    if (!currentFile) return;
    await run('watermark_image', currentFile, queryCommon);
  }

  // verify: pick file and run verify_image
  async function onPickVerifyFile(f: File) {
    await run('verify_image', { blob: f, filename: f.name });
  }

  // edit: pick file, store it, then user clicks "Run edit" or "Run C2PA"
  function onPickEditFile(f: File) {
    setPickedEditFile(f);
    onStatus(`picked ${f.name} for edit`);
  }

  async function runEdit(mode: EditMode) {
    if (!pickedEditFile) {
      pushResult('edit', { error: 'Pick a file first.' });
      return;
    }
    const ops = normalizeJson(opsJson, '{}');

    const query = { ...queryCommon, ops };
    await run(mode, { blob: pickedEditFile, filename: pickedEditFile.name }, query);
  }

  return (
    <div className="stack">
      <details>
        <summary>Capture → Watermark → Store</summary>
        <div className="detailsBody stack">
          <div className="row">
            <button className="btn primary" onClick={takePhoto} disabled={!!busy}>
              Take photo
            </button>
            <span className="pill">
              {currentFile ? `active: ${currentFile.filename}` : 'no photo captured yet'}
            </span>
          </div>

          <div className="row">
            <button className="btn" onClick={doHash} disabled={disabledNoFile}>
              Hash
            </button>
            <button className="btn" onClick={doWatermark} disabled={disabledNoFile}>
              Watermark
            </button>
            <button className="btn" onClick={doStoreFromCurrent} disabled={disabledNoFile}>
              Store (JSON)
            </button>
          </div>

          <div className="row">
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={includeBytes}
                onChange={(e) => setIncludeBytes(e.target.checked)}
                disabled={!!busy}
              />
              include_bytes=true
            </label>
          </div>

          <div className="small">
            Hash/Watermark use multipart file upload. Store sends JSON (base64) to match your Streamlit/Functions contract.
          </div>
        </div>
      </details>

      <details>
        <summary>Verify</summary>
        <div className="detailsBody stack">
          <FilePicker disabled={!!busy} onPick={onPickVerifyFile}>
            {(open) => (
              <button className="btn" onClick={open} disabled={!!busy}>
                Choose file to verify
              </button>
            )}
          </FilePicker>
          <div className="small">Verify uses a separate file picker (like the NiceGUI dialog).</div>
        </div>
      </details>

      <details>
        <summary>Edit + C2PA</summary>
        <div className="detailsBody stack">
          <label className="small">
            Ops JSON (sent as query param <span className="mono">ops=...</span>)
          </label>
          <textarea
            value={opsJson}
            onChange={(e) => setOpsJson(e.target.value)}
            spellCheck={false}
            disabled={!!busy}
          />

          <div className="row">
            <FilePicker disabled={!!busy} onPick={onPickEditFile}>
              {(open) => (
                <button className="btn" onClick={open} disabled={!!busy}>
                  Choose file to edit
                </button>
              )}
            </FilePicker>

            <span className="pill">
              {pickedEditFile ? `picked: ${pickedEditFile.name}` : 'no file picked'}
            </span>
          </div>

          <div className="row">
            <button className="btn" onClick={() => runEdit('edit_image')} disabled={!!busy || !pickedEditFile}>
              Run Edit (no C2PA)
            </button>
            <button
              className="btn"
              onClick={() => runEdit('c2pa_edit_and_sign')}
              disabled={!!busy || !pickedEditFile}
            >
              Run Edit + C2PA
            </button>
          </div>

          <div className="small">
            Pick a file once, then choose whether to run normal edit or C2PA-signing.
          </div>
        </div>
      </details>

      <div className="row">
        {busy ? <span className="pill">running: {busy}</span> : <span className="pill ok">idle</span>}
      </div>
    </div>
  );
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
