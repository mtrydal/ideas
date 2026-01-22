'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { canvasToJpegBlob } from '@/lib/blob';

export type CameraCapture = {
  blob: Blob;
  filename: string;
  previewUrl: string;
  width: number;
  height: number;
};

type Props = {
  onCapture: (cap: CameraCapture) => void;
};

export function CameraPanel({ onCapture }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const canUse = useMemo(() => {
    return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }, []);

  useEffect(() => {
    return () => { stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    setErr(null);
    if (!canUse) {
      setErr('Camera not supported in this browser/environment.');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      setStream(s);
      const v = videoRef.current;
      if (v) {
        v.srcObject = s;
        await v.play();
      }
      setRunning(true);
    } catch (e: any) {
      setErr(e?.message || 'Failed to start camera. Check permissions.');
      setRunning(false);
    }
  }

  function stop() {
    try {
      stream?.getTracks()?.forEach(t => t.stop());
    } catch {}
    setStream(null);
    const v = videoRef.current;
    if (v) v.srcObject = null;
    setRunning(false);
  }

  async function takePicture() {
    setErr(null);
    if (!stream) await start();
    if (!stream) return;

    const v = videoRef.current;
    const c = canvasRef.current;
    if (!v || !c) return;

    const w = v.videoWidth || 1280;
    const h = v.videoHeight || 720;

    c.width = w;
    c.height = h;

    const ctx = c.getContext('2d');
    if (!ctx) { setErr('Canvas 2D context not available'); return; }

    ctx.drawImage(v, 0, 0, w, h);

    const blob = await canvasToJpegBlob(c, 0.92);
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `trueshot-${ts}.jpg`;
    const previewUrl = URL.createObjectURL(blob);

    onCapture({ blob, filename, previewUrl, width: w, height: h });
  }

  function resetWidget() {
    stop();
    setErr(null);
  }

  return (
    <div className="stack">
      <div className="small">
        Use <b>Start camera</b> → <b>Take picture</b>, then run <b>Take photo</b> in Workflow.
      </div>

      <div className="videoWrap">
        <video ref={videoRef} playsInline muted />
      </div>

      <div className="row">
        <button className="btn primary" onClick={start} disabled={running}>Start camera</button>
        <button className="btn" onClick={stop} disabled={!running}>Stop camera</button>
        <button className="btn" onClick={takePicture}>Take picture</button>
      </div>

      <button className="btn" onClick={resetWidget}>Recreate camera widget</button>

      {err && <div className="pill err">{err}</div>}

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
}
