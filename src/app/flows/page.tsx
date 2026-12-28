import { redirect } from 'next/navigation';

export default function FlowsRedirectPage() {
  redirect('/studio?tab=flows');
}
