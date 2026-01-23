'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { postMultipart } from '@/lib/api';

export type ResultItem = {
  title: string;
  data: any;
  ts: number;
};

type Props = {
  currentFile: { blob: Blob; filename: string } | null;
  onTakePhoto: () => Promise<void>;
  onResults: (items: ResultItem[]) => void;
  onDownloads: (downloads: Array<{ label: string; url: string }>) => void;
};

function safePickDownloads(obj: any): Array<{ label: string; url: string }> {
  const out: Array<{ label: string; url: string }> = [];
  if (!obj || typeof obj !== 'object') return out;

  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && v.startsWith('http') && k.toLowerCase().includes('download')) {
      out.push({ label: k, url: v });
    }
  }
  return out;
}

function looksLikeBase64ImageKey(key: string) {
  const k = key.toLowerCase();
  return k.includes('base64') && (k.includes('image') || k.includes('watermark') || k.includes('edited') || k.includes('output') || k.includes('bytes'));
}

function base64ToBlobUrl(b64: string, mime = 'image/jpeg') {
  const cleaned = b64.startsWith('data:') ? b64.split(',', 2)[1] : b64;
  const binary = atob(cleaned);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: mime });
  return URL.createObjectURL(blob);
}

function extractImagesFromResponse(obj: any): Array<{ label: string; url: string }> {
  const out: Array<{ label: string; url: string }> = [];
  if (!obj || typeof obj !== 'object') return out;

  const mime =
    (typeof obj.content_type === 'string' && obj.content_type) ||
    (typeof obj.mime_type === 'string' && obj.mime_type) ||
    (typeof obj.mimetype === 'string' && obj.mimetype) ||
    'image/jpeg';

  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && looksLikeBase64ImageKey(k) && v.length > 200) {
      try {
        const url = base64ToBlobUrl(v, mime);
        out.push({ label: k.replace(/_base64$/i, ''), url });
      } catch {
        // ignore
      }
    }
  }
  return out;
}

type StepKey = 'take' | 'hash' | 'watermark' | 'store' | 'verify' | 'edit' | 'c2pa';

export function WorkflowPanel({ currentFile, onTakePhoto, onResults, onDownloads }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [opsJson, setOpsJson] = useState<string>('{}');
  const [step, setStep] = useState<number>(0);

  const verifyInputRef = useRef<HTMLInputElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const pendingEditActionRef = useRef<'edit_image' | 'c2pa_edit_and_sign'>('edit_image');

  const steps = useMemo(() => {
    return [
      { key: 'take' as StepKey, title: 'Take photo' },
      { key: 'hash' as StepKey, title: 'Hash' },
      { key: 'watermark' as StepKey, title: 'Watermark' },
      { key: 'store' as StepKey, title: 'Store' },
      { key: 'verify' as StepKey, title: 'Verify' },
      { key: 'edit' as StepKey, title: 'Edit' },
      { key: 'c2pa' as StepKey, title: 'Edit + C2PA' },
    ];
  }, []);

  useEffect(() => {
    setStep(s => Math.min(Math.max(s, 0), steps.length - 1));
  }, [steps.length]);

  function pushResult(title: string, data: any) {
    onResults([{ title, data, ts: Date.now() }]);

    const dl = safePickDownloads(data);
    if (dl.length) onDownloads(dl);

    const imgs = extractImagesFromResponse(data);
    if (imgs.length) onDownloads(imgs);
  }

  async function run(action: string, file: { blob: Blob; filename: string }, query?: Record<string, string>) {
    setBusy(action);
    try {
      const data = await postMultipart(action, file.blob, file.filename, query);
      pushResult(action, data);
    } catch (e: any) {
      pushResult(action, { error: e?.message || String(e) });
    } finally {
      setBusy(null);
    }
  }

  function onPrev() { setStep(s => Math.max(0, s - 1)); }
  function onNext() { setStep(s => Math.min(steps.length - 1, s + 1)); }

  async function doTake() {
    if (busy) return;
    setBusy('take_photo');
    try {
      await onTakePhoto();
      pushResult('take_photo', { ok: true });
    } catch (e: any) {
      pushResult('take_photo', { error: e?.message || String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function doHash() { if (currentFile) await run('hash_image', currentFile); }
  async function doWatermark() { if (currentFile) await run('watermark_image', currentFile); }
  async function doStore() { if (currentFile) await run('store_image', currentFile); }

  function openVerifyDialog() { verifyInputRef.current?.click(); }
  function openEditDialog(action: 'edit_image' | 'c2pa_edit_and_sign') {
    pendingEditActionRef.current = action;
    editInputRef.current?.click();
  }

  async function onPickVerifyFile(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    await run('verify_image', { blob: f, filename: f.name });
  }

  async function onPickEditFile(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;

    let ops = opsJson.trim();
    if (!ops) ops = '{}';

    const action = pendingEditActionRef.current;
    await run(action, { blob: f, filename: f.name }, { ops });
  }

  const currentStep = steps[step];

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="btn" onClick={onPrev} disabled={step === 0 || !!busy}>◀</button>

        <div className="pill" style={{ flex: 1, margin: '0 10px', textAlign: 'center' }}>
          {currentStep?.title} ({step + 1}/{steps.length})
        </div>

        <button className="btn" onClick={onNext} disabled={step >= steps.length - 1 || !!busy}>▶</button>
      </div>

      <div className="stack" style={{ marginTop: 10 }}>
        {currentStep?.key === 'take' ? (
          <button className="btn primary" onClick={doTake} disabled={!!busy}>
            {busy === 'take_photo' ? 'Taking...' : 'Take photo'}
          </button>
        ) : null}

        {currentStep?.key === 'hash' ? (
          <button className="btn" onClick={doHash} disabled={!currentFile || !!busy}>
            {busy === 'hash_image' ? 'Hashing...' : 'Hash'}
          </button>
        ) : null}

        {currentStep?.key === 'watermark' ? (
          <button className="btn" onClick={doWatermark} disabled={!currentFile || !!busy}>
            {busy === 'watermark_image' ? 'Watermarking...' : 'Watermark'}
          </button>
        ) : null}

        {currentStep?.key === 'store' ? (
          <button className="btn" onClick={doStore} disabled={!currentFile || !!busy}>
            {busy === 'store_image' ? 'Storing...' : 'Store'}
          </button>
        ) : null}

        {currentStep?.key === 'verify' ? (
          <div className="stack">
            <button className="btn" onClick={openVerifyDialog} disabled={!!busy}>
              {busy === 'verify_image' ? 'Verifying...' : 'Choose file'}
            </button>
            <input ref={verifyInputRef} type="file" accept="image/*" onChange={onPickVerifyFile} style={{ display: 'none' }} />
          </div>
        ) : null}

        {currentStep?.key === 'edit' ? (
          <div className="stack">
            <textarea value={opsJson} onChange={(e) => setOpsJson(e.target.value)} spellCheck={false} />
            <button className="btn" onClick={() => openEditDialog('edit_image')} disabled={!!busy}>
              {busy === 'edit_image' ? 'Editing...' : 'Choose file'}
            </button>
            <input ref={editInputRef} type="file" accept="image/*" onChange={onPickEditFile} style={{ display: 'none' }} />
          </div>
        ) : null}

        {currentStep?.key === 'c2pa' ? (
          <div className="stack">
            <textarea value={opsJson} onChange={(e) => setOpsJson(e.target.value)} spellCheck={false} />
            <button className="btn" onClick={() => openEditDialog('c2pa_edit_and_sign')} disabled={!!busy}>
              {busy === 'c2pa_edit_and_sign' ? 'Signing...' : 'Choose file'}
            </button>
            <input ref={editInputRef} type="file" accept="image/*" onChange={onPickEditFile} style={{ display: 'none' }} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
