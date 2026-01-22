import { postMultipart, postJson } from '@/lib/api';
import type { FileLike, WorkflowAction } from './types';

export type RunResult = any;

export async function runAction(
  action: WorkflowAction,
  file: FileLike,
  query?: Record<string, string>,
  jsonBody?: any,
): Promise<RunResult> {
  if (action === 'store_image') {
    // store_image: JSON payload
    return await postJson(action, jsonBody ?? {}, query);
  }

  // others: multipart file upload
  return await postMultipart(action, file.blob, file.filename, query);
}
