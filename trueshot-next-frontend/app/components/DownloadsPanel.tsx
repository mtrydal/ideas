'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { postJson, postMultipart } from '@/lib/api';

export type DownloadItem = {
  label: string;
  url: string;          // blob:... or http(s)...
  filename?: string;
  mime?: string;
  blob?: Blob;
};

export type ResultItem = {
  title: string;
  data: any;
  ts: number;
};

type Props = {
  downloads: DownloadItem[];
  onAddDownloads: (items: DownloadItem[]) => void;
  onResults: (items: ResultItem[]) => void;
  onTakePhoto: () => Promise<DownloadItem>;
};

function looksLikeImageUrl(url: string): boolean {
  const u = url.toLowerCase();
  return u.startsWith('blob:') || u.endsWith('.png') || u.endsWith('.jpg') || u.endsWith('.jpeg') || u.endsWith('.webp') || u.endsWith('.gif');
}

function sanitizeFilename(name: string) {
  return (name || 'download').replace(/[^a-z0-9._-]+/gi, '_');
}

function extFromMime(mime?: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('image/png')) return 'png';
  if (m.includes('image/webp')) return 'webp';
  if (m.includes('image/gif')) return 'gif';
  if (m.includes('image/jpeg') || m.includes('image/jpg')) return 'jpg';
  return 'bin';
}

function defaultFilename(label: string, mime?: string) {
  const base = sanitizeFilename(label || 'download');
  const ext = extFromMime(mime);
  if (base.toLowerCase().endsWith('.' + ext)) return base;
  return `${base}.${ext}`;
}

async function ensureBlob(item: DownloadItem): Promise<{ blob: Blob; mime: string; filename: string }> {
  if (item.blob) {
    const mime = item.mime || item.blob.type || 'application/octet-stream';
    const filename = item.filename || defaultFilename(item.label, mime);
    return { blob: item.blob, mime, filename };
  }

  const r = await fetch(item.url);
  if (!r.ok) throw new Error(`Fetch failed (${r.status})`);
  const blob = await r.blob();
  const mime = item.mime || blob.type || (r.headers.get('content-type') || 'application/octet-stream');
  const filename = item.filename || defaultFilename(item.label, mime);
  return { blob, mime, filename };
}

async function downloadLocally(item: DownloadItem) {
  const { blob, mime, filename } = await ensureBlob(item);
  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = sanitizeFilename(filename || defaultFilename(item.label, mime));
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// base64 helpers
function b64ToBlobUrl(b64: string, fallbackMime = 'image/jpeg') {
  let mime = fallbackMime;
  let payload = b64;

  if (b64.startsWith('data:')) {
    const m = b64.slice(5).split(';', 1)[0];
    if (m) mime = m;
    payload = b64.split(',', 2)[1] || '';
  }

  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  return { blob, url, mime };
}

export function DownloadsPanel({ downloads, onAddDownloads, onResults, onTakePhoto }: Props) {
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // settings (matching Streamlit defaults)
  const [watermarkText, setWatermarkText] = useState('Trueshot');
  const [source, setSource] = useState('nextjs-ui');
  const [claimGenerator, setClaimGenerator] = useState('trueshot-next/0.1');

  // edit ops (same concept as Streamlit’s ops JSON)
  const [opsJson, setOpsJson] = useState<string>('{}');

  // verify picker
  const verifyInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!downloads.length) setIdx(0);
    else setIdx(i => Math.min(Math.max(i, 0), downloads.length - 1));
  }, [downloads.length]);

  const current = downloads[idx];
  const canPrev = idx > 0;
  const canNext = idx < downloads.length - 1;

  const imgUrl = useMemo(() => {
    if (!current) return null;
    if (!looksLikeImageUrl(current.url)) return null;
    return current.url;
  }, [current]);

  function pushResult(title: string, data: any) {
    onResults([{ title, data, ts: Date.now() }]);
  }

  async function doTakePhoto() {
    setErr(null);
    setBusy('take_photo');
    try {
      const item = await onTakePhoto();
      onAddDownloads([item]);
      pushResult('take_photo', { ok: true, filename: item.filename });
      setIdx(0);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setErr(msg);
      pushResult('take_photo', { error: msg });
    } finally {
      setBusy(null);
    }
  }

  async function doHash() {
    if (!current) return;
    setErr(null);
    setBusy('hash_image');
    try {
      const { blob, filename } = await ensureBlob(current);
      const res = await postMultipart('hash_image', blob, filename);
      pushResult('hash_image', res);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setErr(msg);
      pushResult('hash_image', { error: msg });
    } finally {
      setBusy(null);
    }
  }

  async function doWatermark() {
    if (!current) return;
    setErr(null);
    setBusy('watermark_image');
    try {
      const { blob, filename } = await ensureBlob(current);

      // Streamlit equivalent: include_bytes=true + text=<watermarkText>
      const res = await postMultipart('watermark_image', blob, filename, {
        text: watermarkText,
        include_bytes: 'true',
      });

      pushResult('watermark_image', { ...res, watermarked_base64: undefined }); // keep base64 out of results

      const b64 = res?.watermarked_base64;
      if (!b64) throw new Error('API did not return watermarked_base64 (include_bytes=true).');

      const { blob: wmBlob, url: wmUrl, mime } = b64ToBlobUrl(b64, 'image/jpeg');
      onAddDownloads([
        {
          label: 'watermarked',
          url: wmUrl,
          blob: wmBlob,
          mime,
          filename: defaultFilename(`watermarked_${filename.replace(/\.[^.]+$/, '')}`, mime),
        },
      ]);
      setIdx(0);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setErr(msg);
      pushResult('watermark_image', { error: msg });
    } finally {
      setBusy(null);
    }
  }

  async function doStore() {
    // Streamlit equivalent:
    // watermark_image(include_bytes=true) -> hash_image(original) -> store_image(JSON)
    if (!current) return;
    setErr(null);
    setBusy('store_image');
    try {
      const { blob: originalBlob, filename } = await ensureBlob(current);

      // 1) watermark -> get watermarked_base64 + watermarked_pkg
      const wmRes = await postMultipart('watermark_image', originalBlob, filename, {
        text: watermarkText,
        include_bytes: 'true',
      });

      const wmB64 = wmRes?.watermarked_base64;
      if (!wmB64) throw new Error('watermark_image did not return watermarked_base64 (include_bytes=true).');

      const watermarkedPkg = Object.fromEntries(
        Object.entries(wmRes || {}).filter(([k]) => k !== 'watermarked_base64'),
      );

      const { blob: wmBlob, url: wmUrl, mime } = b64ToBlobUrl(wmB64, 'image/jpeg');
      onAddDownloads([
        {
          label: 'watermarked',
          url: wmUrl,
          blob: wmBlob,
          mime,
          filename: defaultFilename(`watermarked_${filename.replace(/\.[^.]+$/, '')}`, mime),
        },
      ]);

      // 2) hash original
      const originalPkg = await postMultipart('hash_image', originalBlob, filename);
      pushResult('hash_image', originalPkg);
      pushResult('watermarked_hash_package', watermarkedPkg);

      // 3) store JSON
      const payload = { original: originalPkg, watermarked: watermarkedPkg, source };
      const storeRes = await postJson('store_image', payload);
      pushResult('store_image', storeRes);

      setIdx(0);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setErr(msg);
      pushResult('store_image', { error: msg });
    } finally {
      setBusy(null);
    }
  }

  async function doEditPreview() {
    if (!current) return;
    setErr(null);
    setBusy('edit_image');
    try {
      const { blob, filename } = await ensureBlob(current);

      const res = await postMultipart('edit_image', blob, filename, {
        include_bytes: 'true',
        ops: (opsJson || '{}').trim() || '{}',
      });

      pushResult('edit_image', { ...res, edited_base64: undefined });

      const b64 = res?.edited_base64;
      if (!b64) throw new Error('edit_image did not return edited_base64 (include_bytes=true).');

      const { blob: outBlob, url: outUrl, mime } = b64ToBlobUrl(b64, 'image/jpeg');
      onAddDownloads([
        {
          label: 'edited_preview',
          url: outUrl,
          blob: outBlob,
          mime,
          filename: defaultFilename(`edited_preview_${filename.replace(/\.[^.]+$/, '')}`, mime),
        },
      ]);
      setIdx(0);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setErr(msg);
      pushResult('edit_image', { error: msg });
    } finally {
      setBusy(null);
    }
  }

  async function doFinalizeC2PA() {
    if (!current) return;
    setErr(null);
    setBusy('c2pa_edit_and_sign');
    try {
      const { blob, filename } = await ensureBlob(current);

      const res = await postMultipart('c2pa_edit_and_sign', blob, filename, {
        include_bytes: 'true',
        ops: (opsJson || '{}').trim() || '{}',
        claim_generator: claimGenerator,
        store: 'true',
        source,
        parent_title: filename,
      });

      pushResult('c2pa_edit_and_sign', { ...res, signed_base64: undefined });

      const b64 = res?.signed_base64;
      if (!b64) throw new Error('c2pa_edit_and_sign did not return signed_base64 (include_bytes=true).');

      const { blob: outBlob, url: outUrl, mime } = b64ToBlobUrl(b64, 'image/jpeg');
      onAddDownloads([
        {
          label: 'signed_c2pa',
          url: outUrl,
          blob: outBlob,
          mime,
          filename: defaultFilename(`signed_${filename.replace(/\.[^.]+$/, '')}`, mime),
        },
      ]);
      setIdx(0);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setErr(msg);
      pushResult('c2pa_edit_and_sign', { error: msg });
    } finally {
      setBusy(null);
    }
  }

  function openVerifyDialog() {
    verifyInputRef.current?.click();
  }

  async function onPickVerifyFile(ev: React.ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;

    setErr(null);
    setBusy('verify_image');
    try {
      const res = await postMultipart('verify_image', f, f.name);
      pushResult('verify_image', res);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setErr(msg);
      pushResult('verify_image', { error: msg });
    } finally {
      setBusy(null);
    }
  }

  async function doDownload() {
    if (!current) return;
    setErr(null);
    setBusy('download');
    try {
      await downloadLocally(current);
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  if (!downloads.length) {
    return (
      <div className="stack">
        <div className="small">No images in this session yet.</div>
        <button className="btn primary" onClick={doTakePhoto} disabled={!!busy}>
          {busy === 'take_photo' ? 'Taking...' : 'Take photo'}
        </button>
        {err ? <div className="pill err">{err}</div> : null}
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="btn" onClick={() => setIdx(i => Math.max(0, i - 1))} disabled={!canPrev || !!busy}>◀</button>
        <div className="pill" style={{ flex: 1, margin: '0 10px', textAlign: 'center' }}>
          {current.label} ({idx + 1}/{downloads.length})
        </div>
        <button className="btn" onClick={() => setIdx(i => Math.min(downloads.length - 1, i + 1))} disabled={!canNext || !!busy}>▶</button>
      </div>

      {imgUrl ? (
        <div className="videoWrap" style={{ marginTop: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="preview" src={imgUrl} alt={current.label} />
        </div>
      ) : (
        <div className="small" style={{ marginTop: 10 }}>Preview not available.</div>
      )}

      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button className="btn primary" onClick={doTakePhoto} disabled={!!busy}>
          {busy === 'take_photo' ? 'Taking...' : 'Take photo'}
        </button>

        <button className="btn" onClick={doHash} disabled={!!busy}>
          {busy === 'hash_image' ? 'Hashing...' : 'Hash'}
        </button>

        <button className="btn" onClick={doWatermark} disabled={!!busy}>
          {busy === 'watermark_image' ? 'Watermarking...' : 'Watermark'}
        </button>

        <button className="btn" onClick={doStore} disabled={!!busy}>
          {busy === 'store_image' ? 'Storing...' : 'Store'}
        </button>

        <button className="btn" onClick={doEditPreview} disabled={!!busy}>
          {busy === 'edit_image' ? 'Editing...' : 'Edit'}
        </button>

        <button className="btn" onClick={doFinalizeC2PA} disabled={!!busy}>
          {busy === 'c2pa_edit_and_sign' ? 'Signing...' : 'C2PA Finalize'}
        </button>

        <button className="btn" onClick={openVerifyDialog} disabled={!!busy}>
          {busy === 'verify_image' ? 'Verifying...' : 'Verify file'}
        </button>
        <input ref={verifyInputRef} type="file" accept="image/*" onChange={onPickVerifyFile} style={{ display: 'none' }} />

        <button className="btn" onClick={doDownload} disabled={!!busy}>
          {busy === 'download' ? 'Downloading...' : 'Download'}
        </button>
      </div>

      <details style={{ marginTop: 10 }}>
        <summary className="small" style={{ cursor: 'pointer', userSelect: 'none' }}>Settings</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <label className="small">Watermark text</label>
          <input className="input" value={watermarkText} onChange={e => setWatermarkText(e.target.value)} />

          <label className="small">Source label</label>
          <input className="input" value={source} onChange={e => setSource(e.target.value)} />

          <label className="small">Claim generator (C2PA)</label>
          <input className="input" value={claimGenerator} onChange={e => setClaimGenerator(e.target.value)} />
        </div>
      </details>

      <details style={{ marginTop: 10 }}>
        <summary className="small" style={{ cursor: 'pointer', userSelect: 'none' }}>Edit ops (JSON)</summary>
        <textarea value={opsJson} onChange={(e) => setOpsJson(e.target.value)} spellCheck={false} style={{ marginTop: 8 }} />
      </details>

      {err ? <div className="pill err">{err}</div> : null}
    </div>
  );
}
