import { redirect } from 'next/navigation';

export default function CompareRedirectPage() {
  redirect('/studio?tab=compare');
}
