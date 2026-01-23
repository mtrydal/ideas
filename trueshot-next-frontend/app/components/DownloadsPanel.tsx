'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { postJson, postMultipart } from '@/lib/api';

export type DownloadItem = {
  label: string;
  url: string;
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

function parseJsonObject(s: string): Record<string, string> {
  const trimmed = (s || '').trim();
  if (!trimmed) return {};
  try {
    const v = JSON.parse(trimmed);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v)) out[String(k)] = String(val);
    return out;
  } catch {
    return {};
  }
}

/** ---- Edit settings -> ops builder ---- */
type Rect = { x: number; y: number; w: number; h: number };
type RectMode = 'blur' | 'redact';

function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}

function buildOps(cfg: {
  enableRotate: boolean;
  rotateDeg: 0 | 90 | 180 | 270;

  enableBC: boolean;
  brightness: number;
  contrast: number;

  enableQuality: boolean;
  quality: number;

  enableCrop: boolean;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;

  enableRects: boolean;
  rectMode: RectMode;
  blurRadius: number;
  rects: Rect[];

  grayscale: boolean;
  sharpen: boolean;
}): any {
  const ops: any = {};

  if (cfg.enableRotate && cfg.rotateDeg % 360 !== 0) {
    ops.rotate = { degrees: Number(cfg.rotateDeg) };
  }

  if (cfg.enableBC) {
    if (Math.abs(cfg.brightness - 1.0) > 1e-9) ops.brightness = Number(cfg.brightness);
    if (Math.abs(cfg.contrast - 1.0) > 1e-9) ops.contrast = Number(cfg.contrast);
  }

  if (cfg.enableQuality && cfg.quality !== 92) {
    ops.quality = Number(cfg.quality);
  }

  if (cfg.enableCrop) {
    ops.crop_norm = {
      x: clamp01(cfg.cropX),
      y: clamp01(cfg.cropY),
      w: clamp01(cfg.cropW),
      h: clamp01(cfg.cropH),
    };
  }

  if (cfg.enableRects) {
    const clean = (cfg.rects || [])
      .map(r => ({ x: clamp01(r.x), y: clamp01(r.y), w: clamp01(r.w), h: clamp01(r.h) }))
      .filter(r => r.w > 0.001 && r.h > 0.001);

    if (clean.length) {
      if (cfg.rectMode === 'redact') ops.redact_norm = clean;
      else ops.blur_norm = clean.map(r => ({ radius: Number(cfg.blurRadius), ...r }));
    }
  }

  if (cfg.grayscale) ops.grayscale = true;
  if (cfg.sharpen) ops.sharpen = true;

  return ops;
}
/** ------------------------------------- */

function isPreviewLike(label: string) {
  const l = (label || '').toLowerCase();
  return l.includes('edited_preview') || l.includes('preview');
}

function isWatermarked(label: string) {
  const l = (label || '').toLowerCase();
  return l.includes('watermarked');
}

export function DownloadsPanel({ downloads, onAddDownloads, onResults, onTakePhoto }: Props) {
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Settings (watermark/store/sign)
  const [watermarkText, setWatermarkText] = useState('Trueshot');
  const [watermarkExtraParams, setWatermarkExtraParams] = useState<string>('{}');
  const [source, setSource] = useState('nextjs-ui');
  const [claimGenerator, setClaimGenerator] = useState('trueshot-next/0.1');

  // Key new toggle:
  // If current image is already a preview, we default to signing as-is (no ops),
  // to avoid double-rotation etc. This toggle lets you override.
  const [applyEditsOnFinalize, setApplyEditsOnFinalize] = useState(true);

  // Edit settings (rich UI)
  const [enableRotate, setEnableRotate] = useState(false);
  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(0);

  const [enableBC, setEnableBC] = useState(false);
  const [brightness, setBrightness] = useState(1.0);
  const [contrast, setContrast] = useState(1.0);

  const [enableQuality, setEnableQuality] = useState(false);
  const [quality, setQuality] = useState(92);

  const [enableCrop, setEnableCrop] = useState(false);
  const [cropX, setCropX] = useState(0.0);
  const [cropY, setCropY] = useState(0.0);
  const [cropW, setCropW] = useState(1.0);
  const [cropH, setCropH] = useState(1.0);

  const [enableRects, setEnableRects] = useState(false);
  const [rectMode, setRectMode] = useState<RectMode>('blur');
  const [blurRadius, setBlurRadius] = useState(12);
  const [rects, setRects] = useState<Rect[]>([]);

  const [grayscale, setGrayscale] = useState(false);
  const [sharpen, setSharpen] = useState(false);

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

  function currentOps() {
    return buildOps({
      enableRotate,
      rotateDeg,
      enableBC,
      brightness,
      contrast,
      enableQuality,
      quality,
      enableCrop,
      cropX,
      cropY,
      cropW,
      cropH,
      enableRects,
      rectMode,
      blurRadius,
      rects,
      grayscale,
      sharpen,
    });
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

  async function doWatermark() {
    if (!current) return;
    setErr(null);
    setBusy('watermark_image');
    try {
      const { blob, filename } = await ensureBlob(current);
      const extra = parseJsonObject(watermarkExtraParams);

      const res = await postMultipart('watermark_image', blob, filename, {
        text: watermarkText,
        include_bytes: 'true',
        ...extra,
      });

      pushResult('watermark_image', { ...res, watermarked_base64: undefined });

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
    // keep this since you might still want store without signing
    if (!current) return;
    setErr(null);
    setBusy('store_image');
    try {
      const { blob: originalBlob, filename } = await ensureBlob(current);
      const extra = parseJsonObject(watermarkExtraParams);

      const wmRes = await postMultipart('watermark_image', originalBlob, filename, {
        text: watermarkText,
        include_bytes: 'true',
        ...extra,
      });

      const wmB64 = wmRes?.watermarked_base64;
      if (!wmB64) throw new Error('watermark_image did not return watermarked_base64 (include_bytes=true).');

      const watermarkedPkg = Object.fromEntries(Object.entries(wmRes || {}).filter(([k]) => k !== 'watermarked_base64'));
      pushResult('watermarked_hash_package', watermarkedPkg);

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

      // store still expects original hash pkg in your backend contract
      // (we keep it; removing it requires changing the Azure function contract)
      const originalPkg = await postMultipart('hash_image', originalBlob, filename);
      pushResult('original_hash_package', originalPkg);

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

  async function doPreviewEdit() {
    if (!current) return;
    setErr(null);
    setBusy('edit_preview');
    try {
      const { blob, filename } = await ensureBlob(current);
      const ops = currentOps();

      const res = await postMultipart('edit_image', blob, filename, {
        include_bytes: 'true',
        ops: JSON.stringify(ops),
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

      // ✅ Critical fix:
      // If current is already a preview image, do NOT re-apply ops (avoid double rotate etc).
      // You can override with "Apply edits on finalize".
      const isPreview = isPreviewLike(current.label);
      const ops = (!applyEditsOnFinalize || isPreview) ? {} : currentOps();

      const res = await postMultipart('c2pa_edit_and_sign', blob, filename, {
        include_bytes: 'true',
        ops: JSON.stringify(ops),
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

  // Rect helpers
  function addRect() {
    setRects(prev => [...prev, { x: 0.1, y: 0.1, w: 0.3, h: 0.2 }]);
  }
  function updateRect(i: number, patch: Partial<Rect>) {
    setRects(prev => prev.map((r, idx2) => (idx2 === i ? { ...r, ...patch } : r)));
  }
  function removeRect(i: number) {
    setRects(prev => prev.filter((_, idx2) => idx2 !== i));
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

  const currentLabel = current?.label || '';
  const hint = isPreviewLike(currentLabel)
    ? 'Finalize will sign the preview as-is (no extra edits) to avoid double-rotation.'
    : isWatermarked(currentLabel)
      ? 'Finalize will apply edit settings to the current watermarked image (unless you disable it).'
      : 'Finalize will apply edit settings to the current image (unless you disable it).';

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

        <button className="btn" onClick={doWatermark} disabled={!!busy}>
          {busy === 'watermark_image' ? 'Watermarking...' : 'Watermark'}
        </button>

        <button className="btn" onClick={doStore} disabled={!!busy}>
          {busy === 'store_image' ? 'Storing...' : 'Store'}
        </button>

        <button className="btn" onClick={doPreviewEdit} disabled={!!busy}>
          {busy === 'edit_preview' ? 'Rendering...' : 'Preview edit'}
        </button>

        <button className="btn" onClick={doFinalizeC2PA} disabled={!!busy}>
          {busy === 'c2pa_edit_and_sign' ? 'Signing...' : 'Finalize (C2PA)'}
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

        <div className="stack" style={{ marginTop: 10 }}>
          <label className="small">Watermark text</label>
          <input className="input" value={watermarkText} onChange={e => setWatermarkText(e.target.value)} />

          <label className="small">Watermark extra params (JSON)</label>
          <input className="input" value={watermarkExtraParams} onChange={e => setWatermarkExtraParams(e.target.value)} />

          <label className="small">Source label</label>
          <input className="input" value={source} onChange={e => setSource(e.target.value)} />

          <label className="small">Claim generator (C2PA)</label>
          <input className="input" value={claimGenerator} onChange={e => setClaimGenerator(e.target.value)} />
        </div>

        <div style={{ height: 12 }} />

        <div className="stack">
          <div className="pill">Edit settings (used by Preview edit + Finalize)</div>

          <label className="row" style={{ gap: 10, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={applyEditsOnFinalize}
              onChange={e => setApplyEditsOnFinalize(e.target.checked)}
            />
            <span className="small">Apply edits on Finalize</span>
          </label>
          <div className="small" style={{ opacity: 0.85 }}>{hint}</div>

          <label className="row" style={{ gap: 10, alignItems: 'center', marginTop: 10 }}>
            <input type="checkbox" checked={enableRotate} onChange={e => setEnableRotate(e.target.checked)} />
            <span className="small">Enable rotation</span>
          </label>
          <select className="input" value={rotateDeg} onChange={e => setRotateDeg(Number(e.target.value) as any)} disabled={!enableRotate}>
            <option value={0}>0</option>
            <option value={90}>90</option>
            <option value={180}>180</option>
            <option value={270}>270</option>
          </select>

          <label className="row" style={{ gap: 10, alignItems: 'center', marginTop: 6 }}>
            <input type="checkbox" checked={enableBC} onChange={e => setEnableBC(e.target.checked)} />
            <span className="small">Enable brightness/contrast</span>
          </label>

          <label className="small">Brightness: {brightness.toFixed(2)}</label>
          <input type="range" min={0.2} max={2.0} step={0.01} value={brightness} onChange={e => setBrightness(Number(e.target.value))} disabled={!enableBC} />

          <label className="small">Contrast: {contrast.toFixed(2)}</label>
          <input type="range" min={0.2} max={2.0} step={0.01} value={contrast} onChange={e => setContrast(Number(e.target.value))} disabled={!enableBC} />

          <label className="row" style={{ gap: 10, alignItems: 'center', marginTop: 6 }}>
            <input type="checkbox" checked={enableQuality} onChange={e => setEnableQuality(e.target.checked)} />
            <span className="small">Enable JPEG quality</span>
          </label>
          <label className="small">Quality: {quality}</label>
          <input type="range" min={1} max={100} step={1} value={quality} onChange={e => setQuality(Number(e.target.value))} disabled={!enableQuality} />

          <label className="row" style={{ gap: 10, alignItems: 'center', marginTop: 6 }}>
            <input type="checkbox" checked={enableCrop} onChange={e => setEnableCrop(e.target.checked)} />
            <span className="small">Enable crop (normalized 0..1)</span>
          </label>

          <label className="small">Crop X: {cropX.toFixed(2)}</label>
          <input type="range" min={0} max={1} step={0.01} value={cropX} onChange={e => setCropX(Number(e.target.value))} disabled={!enableCrop} />
          <label className="small">Crop Y: {cropY.toFixed(2)}</label>
          <input type="range" min={0} max={1} step={0.01} value={cropY} onChange={e => setCropY(Number(e.target.value))} disabled={!enableCrop} />
          <label className="small">Crop W: {cropW.toFixed(2)}</label>
          <input type="range" min={0} max={1} step={0.01} value={cropW} onChange={e => setCropW(Number(e.target.value))} disabled={!enableCrop} />
          <label className="small">Crop H: {cropH.toFixed(2)}</label>
          <input type="range" min={0} max={1} step={0.01} value={cropH} onChange={e => setCropH(Number(e.target.value))} disabled={!enableCrop} />

          <label className="row" style={{ gap: 10, alignItems: 'center', marginTop: 6 }}>
            <input type="checkbox" checked={enableRects} onChange={e => setEnableRects(e.target.checked)} />
            <span className="small">Enable rectangles (blur/redact)</span>
          </label>

          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <select className="input" value={rectMode} onChange={e => setRectMode(e.target.value as any)} disabled={!enableRects}>
              <option value="blur">blur</option>
              <option value="redact">redact</option>
            </select>

            <div style={{ flex: 1 }} />

            <button className="btn" onClick={addRect} disabled={!enableRects || !!busy}>+ Rect</button>
          </div>

          <label className="small">Blur radius: {blurRadius}</label>
          <input type="range" min={1} max={40} step={1} value={blurRadius} onChange={e => setBlurRadius(Number(e.target.value))} disabled={!enableRects || rectMode !== 'blur'} />

          {enableRects && rects.length ? (
            <div className="stack" style={{ marginTop: 8 }}>
              {rects.map((r, i) => (
                <div key={i} className="card" style={{ padding: 10 }}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="pill">Rect #{i + 1}</div>
                    <button className="btn" onClick={() => removeRect(i)} disabled={!!busy}>Remove</button>
                  </div>

                  <label className="small">x: {r.x.toFixed(2)}</label>
                  <input type="range" min={0} max={1} step={0.01} value={r.x} onChange={e => updateRect(i, { x: Number(e.target.value) })} />
                  <label className="small">y: {r.y.toFixed(2)}</label>
                  <input type="range" min={0} max={1} step={0.01} value={r.y} onChange={e => updateRect(i, { y: Number(e.target.value) })} />
                  <label className="small">w: {r.w.toFixed(2)}</label>
                  <input type="range" min={0} max={1} step={0.01} value={r.w} onChange={e => updateRect(i, { w: Number(e.target.value) })} />
                  <label className="small">h: {r.h.toFixed(2)}</label>
                  <input type="range" min={0} max={1} step={0.01} value={r.h} onChange={e => updateRect(i, { h: Number(e.target.value) })} />
                </div>
              ))}
            </div>
          ) : null}

          <div style={{ height: 8 }} />

          <label className="row" style={{ gap: 10, alignItems: 'center' }}>
            <input type="checkbox" checked={grayscale} onChange={e => setGrayscale(e.target.checked)} />
            <span className="small">Grayscale</span>
          </label>

          <label className="row" style={{ gap: 10, alignItems: 'center' }}>
            <input type="checkbox" checked={sharpen} onChange={e => setSharpen(e.target.checked)} />
            <span className="small">Sharpen</span>
          </label>
        </div>
      </details>

      {err ? <div className="pill err">{err}</div> : null}
    </div>
  );
}
