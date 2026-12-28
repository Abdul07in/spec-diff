import { redirect } from 'next/navigation';

export default function XRayRedirectPage() {
  redirect('/studio?tab=xray');
}
