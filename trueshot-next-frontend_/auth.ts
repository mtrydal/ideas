import { cookies } from 'next/headers';

export function isAuthed(): boolean {
  return cookies().get('trueshot_auth')?.value === '1';
}
