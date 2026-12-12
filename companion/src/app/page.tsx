import { redirect } from 'next/navigation';

/** On the server nginx sends "/" to Forgejo; this only matters when running the companion alone. */
export default function Home() {
  redirect('/connect');
}
