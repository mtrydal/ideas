import { redirect } from 'next/navigation';
import { isAuthed } from './lib/auth';
import HomeClient from './HomeClient';

export default function Page() {
  if (!isAuthed()) {
    redirect('/login');
  }
  return <HomeClient />;
}
