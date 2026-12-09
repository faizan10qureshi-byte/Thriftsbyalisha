import { createFileRoute, Link } from "@tanstack/react-router";
import { HangerLoader } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { useAdminOrders } from "@/lib/admin-data";
import { pkr } from "@/lib/format";
import { deliveryOf, groupByCheckout } from "@/lib/orders";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/_authenticated/admin/print")({
  validateSearch: (s: Record<string, unknown>) => ({ ids: typeof s["ids"] === "string" ? s["ids"] : "" }),
  head: () => pageHead("Packing slips", "Printable packing slips.", true),
  component: PrintSlips,
});

function PrintSlips() {
  const { ids } = Route.useSearch();
  const orders = useAdminOrders();
  if (orders.isLoading) return <HangerLoader />;
  const wanted = new Set(ids.split(","));
  const parcels = groupByCheckout((orders.data ?? []).filter((o) => wanted.has(o.id)));

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="sr-only">Packing slips</h1>
      <div className="mb-6 flex justify-between gap-3 print:hidden">
        <Button asChild variant="ghost"><Link to="/admin/orders">← Back to orders</Link></Button>
        <Button onClick={() => window.print()} disabled={!parcels.length}>Print</Button>
      </div>
      {!parcels.length && <p>No orders selected.</p>}
      {parcels.map((parcel) => {
        const who = deliveryOf(parcel[0]!);
        const total = parcel.reduce((n, o) => n + o.price, 0);
        const paid = parcel.reduce((n, o) => n + o.advance_paid, 0);
        return (
          <article key={parcel[0]!.id} className="mb-6 break-inside-avoid rounded-xl border-2 border-foreground/70 bg-white p-6 text-black">
            <header className="flex justify-between gap-3 border-b pb-3">
              <p className="font-display text-2xl font-bold italic">thriftsbyalisha</p>
              <p className="text-right font-mono text-sm">{parcel.map((o) => o.code).join(" · ")}</p>
            </header>
            <div className="py-3">
              <p className="text-xs font-bold uppercase">Deliver to</p>
              <p className="text-lg font-bold">{who.name}</p>
              <p>{who.address}, {who.city}</p>
              <p>{who.phone}</p>
            </div>
            <table className="w-full border-t text-sm">
              <tbody>
                {parcel.map((o) => <tr key={o.id} className="border-b"><td className="py-1.5">{o.items?.title}</td><td className="py-1.5 text-right tabular-nums">{pkr(o.price)}</td></tr>)}
              </tbody>
            </table>
            <dl className="ml-auto mt-3 w-56 space-y-1 text-sm tabular-nums">
              <div className="flex justify-between"><dt>Total</dt><dd>{pkr(total)}</dd></div>
              <div className="flex justify-between"><dt>Advance paid</dt><dd>{pkr(paid)}</dd></div>
              <div className="flex justify-between border-t pt-1 text-lg font-bold"><dt>Collect</dt><dd>{pkr(total - paid)}</dd></div>
            </dl>
          </article>
        );
      })}
    </div>
  );
}
