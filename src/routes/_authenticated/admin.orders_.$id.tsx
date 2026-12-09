import { createFileRoute } from '@tanstack/react-router';
import { OrderDetail } from '@/components/admin/OrderDetail';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/_authenticated/admin/orders_/$id')({ head: () => pageHead('Order details', 'Shop order details and edits.', true), component: Page });
function Page() { const { id } = Route.useParams(); return <OrderDetail key={id} id={id}/>; }
