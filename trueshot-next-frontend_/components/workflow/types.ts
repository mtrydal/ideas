export type ResultItem = {
  title: string;
  data: any;
  ts: number;
};

export type DownloadItem = { label: string; url: string };

export type FileLike = { blob: Blob; filename: string };

export type WorkflowAction =
  | 'hash_image'
  | 'watermark_image'
  | 'store_image'
  | 'verify_image'
  | 'edit_image'
  | 'c2pa_edit_and_sign';
