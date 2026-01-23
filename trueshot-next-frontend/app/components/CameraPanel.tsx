'use client';

import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { canvasToJpegBlob } from '@/lib/blob';

export type CameraCapture = {
  blob: Blob;
  filename: string;
  previewUrl: string;
  width: number;
  height: number;
};

export type CameraHandle = {
  start: () => Promise<void>;
  takePhoto: () => Promise<CameraCapture>;
  stop: () => void;
  isRunning: () => boolean;
};

type Props = {
  onError?: (msg: string) => void;
};

export const CameraPanel = forwardRef<CameraHandle, Props>(function CameraPanel({ onError }, ref) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const canUse = useMemo(() => {
    return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }, []);

  useEffect(() => {
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function reportError(msg: string) {
    setErr(msg);
    onError?.(msg);
  }

  async function start() {
    setErr(null);
    if (!canUse) {
      reportError('Camera not supported in this browser/environment.');
      return;
    }
    if (running) return;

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
      reportError(e?.message || 'Failed to start camera. Check permissions.');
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

  async function takePhoto(): Promise<CameraCapture> {
    setErr(null);

    // Ensure camera is running
    if (!running) {
      await start();
    }

    const v = videoRef.current;
    const c = canvasRef.current;

    if (!v || !c) {
      const msg = 'Camera element not ready.';
      reportError(msg);
      throw new Error(msg);
    }

    const w = v.videoWidth || 1280;
    const h = v.videoHeight || 720;

    c.width = w;
    c.height = h;

    const ctx = c.getContext('2d');
    if (!ctx) {
      const msg = 'Canvas 2D context not available.';
      reportError(msg);
      throw new Error(msg);
    }

    // Capture frame but DO NOT stop camera
    ctx.drawImage(v, 0, 0, w, h);
    const blob = await canvasToJpegBlob(c, 0.92);

    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `trueshot-${ts}.jpg`;
    const previewUrl = URL.createObjectURL(blob);

    return { blob, filename, previewUrl, width: w, height: h };
  }

  useImperativeHandle(ref, () => ({
    start,
    takePhoto,
    stop,
    isRunning: () => running,
  }));

  return (
    <div className="stack">
      <div className="videoWrap">
        <video ref={videoRef} playsInline muted />
      </div>

      <div className="row">
        <button className="btn primary" onClick={start} disabled={running}>
          Start
        </button>

        <button className="btn" onClick={stop} disabled={!running}>
          Stop
        </button>

        <span className="pill">{running ? 'running' : 'stopped'}</span>
      </div>

      {err && <div className="pill err">{err}</div>}

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
});
