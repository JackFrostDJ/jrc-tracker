import JrcApp from '@/components/JrcApp';
import { isOwner } from '@/lib/auth';
import { lastSyncedAt, listTitles } from '@/lib/db';
import { forViewer } from '@/lib/view';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const [owner, titles, lastSynced] = await Promise.all([isOwner(), listTitles(), lastSyncedAt()]);
  return <JrcApp initialTitles={titles.map((t) => forViewer(t, owner))} initialOwner={owner} lastSynced={lastSynced} />;
}
