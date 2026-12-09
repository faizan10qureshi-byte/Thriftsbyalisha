import { createFileRoute, Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { LeadsBoard } from '@/components/admin/LeadsBoard';
import { Records } from '@/components/admin/Records';
import { Button } from '@/components/ui/button';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/_authenticated/admin/leads')({ head: () => pageHead('Leads', 'Manage shop leads.', true), component: Page });
function Page() {
  const [view, setView] = useState<'list' | 'board'>('list');
  return (
    <div>
      <div role="group" aria-label="Leads view" className="mb-4 flex flex-wrap gap-2">
        {(['list', 'board'] as const).map((v) => (
          <Button key={v} size="sm" variant={view === v ? 'default' : 'outline'} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'list' ? 'List' : 'Pipeline'}</Button>
        ))}
        {view === 'board' && <Button asChild size="sm" variant="ghost"><Link to="/admin/leads/$id" params={{ id: 'new' }}><Plus aria-hidden />Add lead</Link></Button>}
      </div>
      {view === 'list' ? <Records kind="leads" /> : <LeadsBoard />}
    </div>
  );
}
