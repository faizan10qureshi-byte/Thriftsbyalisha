import { createFileRoute } from '@tanstack/react-router';
import { CustomersBoard } from '@/components/admin/CustomersBoard';
import { pageHead } from '@/lib/page-head';
export const Route = createFileRoute('/_authenticated/admin/customers')({ head: () => pageHead('Customers', 'Manage shop customers.', true), component: CustomersBoard });
