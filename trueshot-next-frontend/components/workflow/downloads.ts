import type { DownloadItem } from './types';

export function safePickDownloads(obj: any): DownloadItem[] {
  const out: DownloadItem[] = [];
  if (!obj || typeof obj !== 'object') return out;

  const candidates: Array<[string, any]> = [
    ['download_url', obj.download_url],
    ['downloadUrl', obj.downloadUrl],
    ['watermarked_download_url', obj.watermarked_download_url],
    ['edited_download_url', obj.edited_download_url],
  ];

  for (const [k, v] of candidates) {
    if (typeof v === 'string' && v.startsWith('http')) out.push({ label: k, url: v });
  }

  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && v.startsWith('http') && k.toLowerCase().includes('download')) {
      if (!out.some(x => x.url === v)) out.push({ label: k, url: v });
    }
  }

  return out;
}
