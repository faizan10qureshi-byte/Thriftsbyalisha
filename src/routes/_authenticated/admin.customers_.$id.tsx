import { createFileRoute } from '@tanstack/react-router';
import { CustomerDetail } from '@/components/admin/CustomerDetail';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/_authenticated/admin/customers_/$id')({ head: () => pageHead('Customer details', 'Customer history, notes and follow-ups.', true), component: Page });
function Page() { const { id } = Route.useParams(); return <CustomerDetail key={id} id={id}/>; }
