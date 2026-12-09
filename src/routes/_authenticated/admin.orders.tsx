import { createFileRoute } from '@tanstack/react-router';
import { OrdersBoard } from '@/components/admin/OrdersBoard';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/_authenticated/admin/orders')({ head: () => pageHead('Orders', 'Manage shop orders.', true), component: OrdersBoard });
