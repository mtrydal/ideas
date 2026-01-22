export function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, data] = dataUrl.split(',');
  if (!meta || !data) throw new Error('Invalid data URL');
  const isBase64 = meta.includes('base64');
  const mime = (meta.match(/data:([^;]+)/)?.[1]) ?? 'application/octet-stream';

  const bytes = isBase64 ? atob(data) : decodeURIComponent(data);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export async function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (!b) return reject(new Error('Failed to encode canvas'));
      resolve(b);
    }, 'image/jpeg', quality);
  });
}
