import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Printer, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { HangerLoader, StatusPill } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAdminOrders } from "@/lib/admin-data";
import { downloadCsv } from "@/lib/csv";
import { ORDER_STATUSES, pkr } from "@/lib/format";
import { deliveryOf, groupByCheckout } from "@/lib/orders";
import { Confirm } from "./Confirm";
import { ManualOrder } from "./ManualOrder";
import { PaymentCheck } from "./PaymentCheck";
import { PageHead } from "./ui";

const PAGE = 25;
const BULK = ["Packed", "Shipped", "Delivered", "Cancelled"] as const;

export function OrdersBoard() {
  const orders = useAdminOrders();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("All");
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [next, setNext] = useState<(typeof BULK)[number]>("Packed");
  const [add, setAdd] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });

  if (orders.isLoading) return <HangerLoader />;
  if (orders.isError) {
    return <p role="alert">Orders could not load. <Button variant="ghost" onClick={() => orders.refetch()}>Try again</Button></p>;
  }

  const all = orders.data ?? [];
  const needle = q.trim().toLowerCase();
  const rows = all.filter((o) => {
    if (status !== "All" && o.status !== status) return false;
    if (!needle) return true;
    const d = deliveryOf(o);
    return [o.code, d.name, d.phone, d.city, o.items?.title, o.tracking_number, o.payment_reference].some((v) => v?.toLowerCase().includes(needle));
  });
  const shown = rows.slice(page * PAGE, (page + 1) * PAGE);
  const waiting = groupByCheckout(all.filter((o) => o.status === "Pending"));
  const selected = all.filter((o) => picked.includes(o.id));
  const allShown = shown.length > 0 && shown.every((o) => picked.includes(o.id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const apply = async () => {
    const ids = selected.filter((o) => o.status !== "Returned" && o.status !== next).map((o) => o.id);
    if (!ids.length) { toast.error("Nothing in the selection can be changed to that status."); return; }
    const { error } = await supabase.from("orders").update({ status: next }).in("id", ids);
    if (error) { toast.error(error.message); return; }
    toast.success(`${ids.length} order${ids.length > 1 ? "s" : ""} marked ${next}`);
    setPicked([]);
    refresh();
  };

  const exportRows = () =>
    downloadCsv("orders", rows.map((o) => {
      const d = deliveryOf(o);
      return {
        code: o.code, date: o.order_date.slice(0, 10), status: o.status, source: o.sales_channel,
        customer: d.name, phone: d.phone, address: d.address, city: d.city, item: o.items?.title ?? "",
        price: o.price, advance_paid: o.advance_paid, balance: o.balance_due ?? 0,
        courier: o.courier, tracking: o.tracking_number, transaction_id: o.payment_reference,
      };
    }));

  return (
    <div>
      <PageHead title="Orders">
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportRows} disabled={!rows.length}><Download aria-hidden />Export CSV</Button>
          <Button onClick={() => setAdd(true)}><Plus aria-hidden />Manual order</Button>
        </div>
      </PageHead>

      {waiting.length > 0 && (
        <section className="mb-8 rounded-2xl border bg-card px-5 pb-1 pt-4">
          <h2 className="text-2xl font-semibold">Waiting for payment ({waiting.length})</h2>
          <p className="mb-2 text-sm text-muted-foreground">Check the money arrived in your account before confirming.</p>
          <div className="max-h-[28rem] overflow-y-auto">
            {waiting.map((group) => <PaymentCheck key={group[0]!.checkout_id ?? group[0]!.id} orders={group} />)}
          </div>
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Search orders" className="pl-9" placeholder="Code, name, phone, item or tracking…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </div>
        <select aria-label="Filter by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option>All</option>
          {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      {selected.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3 text-sm">
          <b>{selected.length} selected</b>
          <select aria-label="New status" className="h-9 rounded-md border bg-background px-2" value={next} onChange={(e) => setNext(e.target.value as typeof next)}>
            {BULK.map((s) => <option key={s}>{s}</option>)}
          </select>
          {next === "Cancelled" ? (
            <Confirm title={`Cancel ${selected.length} orders?`} detail="Their items go back on sale." action="Cancel orders" onConfirm={apply}>
              <Button size="sm">Apply</Button>
            </Confirm>
          ) : <Button size="sm" onClick={apply}>Apply</Button>}
          <Button size="sm" variant="outline" onClick={() => navigate({ to: "/admin/print", search: { ids: picked.join(",") } })}><Printer aria-hidden />Packing slips</Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked([])}>Clear</Button>
        </div>
      )}

      <div className="overflow-x-auto border-y">
        <table className="w-full min-w-[38rem] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="w-10 py-3">
                <input type="checkbox" aria-label="Select all on this page" className="h-4 w-4" checked={allShown}
                  onChange={() => setPicked((p) => allShown ? p.filter((id) => !shown.some((o) => o.id === id)) : [...new Set([...p, ...shown.map((o) => o.id)])])} />
              </th>
              <th className="py-3 pr-4">Order</th><th className="py-3 pr-4">Item</th><th className="py-3 pr-4">Total</th><th className="py-3 pr-4">To collect</th><th className="py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => (
              <tr className="border-t" key={o.id}>
                <td><input type="checkbox" aria-label={`Select ${o.code}`} className="h-4 w-4" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} /></td>
                <td className="py-3 pr-4">
                  <Link to="/admin/orders/$id" params={{ id: o.id }} className="font-semibold hover:text-primary">{o.code}</Link>
                  <span className="block text-xs text-muted-foreground">{deliveryOf(o).name} · {new Date(o.order_date).toLocaleDateString()}</span>
                </td>
                <td className="py-3 pr-4">{o.items?.title ?? "—"}</td>
                <td className="py-3 pr-4 tabular-nums">{pkr(o.price)}</td>
                <td className="py-3 pr-4 tabular-nums">{["Cancelled", "Returned", "Delivered"].includes(o.status) ? "—" : pkr(o.balance_due)}</td>
                <td className="py-3"><StatusPill status={o.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="py-10 text-center text-muted-foreground">{all.length ? "No orders match." : "No orders yet."}</p>}
      </div>
      <div className="mt-5 flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{rows.length} orders · Page {page + 1}</span>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      </div>
      {add && <ManualOrder onClose={() => setAdd(false)} onSaved={() => { setAdd(false); refresh(); }} />}
    </div>
  );
}
