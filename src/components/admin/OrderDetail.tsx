import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Printer } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { HangerLoader, StatusPill } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { EDITABLE_ORDER_STATUSES, pkr } from "@/lib/format";
import { deliveryOf } from "@/lib/orders";
import { orderMessage, waLink } from "@/lib/whatsapp";
import { PaymentCheck } from "./PaymentCheck";
import { PageHead } from "./ui";

export function OrderDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });

  const record = useQuery({
    queryKey: ["admin", "detail", "orders", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("*,customers(*),items(title,photos)").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });
  const checkoutId = record.data?.checkout_id;
  const siblings = useQuery({
    queryKey: ["admin", "checkout", checkoutId],
    enabled: Boolean(checkoutId),
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("*,customers(name,phone),items(title)").eq("checkout_id", checkoutId!).order("code");
      if (error) throw error;
      return data;
    },
  });
  const returned = useQuery({
    queryKey: ["admin", "return", id],
    enabled: record.data?.status === "Returned",
    queryFn: async () => (await supabase.from("order_returns").select("*").eq("order_id", id).maybeSingle()).data,
  });

  if (record.isLoading) return <HangerLoader />;
  if (record.isError || !record.data) {
    return <p role="alert">This order could not be loaded. <Button asChild variant="outline"><Link to="/admin/orders">Back to orders</Link></Button></p>;
  }
  const r = record.data;
  const who = deliveryOf(r);
  const group = siblings.data ?? [r];
  const pending = group.filter((o) => o.status === "Pending");
  const message = orderMessage({
    name: who.name ?? "", code: r.code, status: r.status, item: r.items?.title,
    courier: r.courier, tracking: r.tracking_number, balance: r.balance_due ?? 0,
  });

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const advance = Number(f.get("advance"));
    const { error } = await supabase.from("orders").update({
      status: String(f.get("status")), advance_paid: advance, advance_status: advance > 0 ? "Received" : "Pending",
      courier: String(f.get("courier")), tracking_number: String(f.get("tracking")) || null,
    }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Saved");
    refresh();
  };

  return (
    <div className="max-w-3xl">
      <Button asChild variant="ghost" className="mb-4"><Link to="/admin/orders">← Back to orders</Link></Button>
      <PageHead title={`Order ${r.code}`}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={r.status} />
          <Button asChild variant="outline"><a href={waLink(who.phone ?? "", message)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden />WhatsApp update</a></Button>
          <Button variant="outline" onClick={() => navigate({ to: "/admin/print", search: { ids: group.map((o) => o.id).join(",") } })}><Printer aria-hidden />Packing slip</Button>
        </div>
      </PageHead>

      <div className="space-y-1 border-b pb-4">
        <p className="font-semibold">{r.items?.title} · {pkr(r.price)}</p>
        <p>{r.customer_id ? <Link to="/admin/customers/$id" params={{ id: r.customer_id }} className="underline">{who.name}</Link> : who.name} · {who.phone}</p>
        <p className="text-muted-foreground">{who.address}, {who.city}</p>
        <p className="text-sm text-muted-foreground">{r.sales_channel} · {new Date(r.order_date).toLocaleDateString()}{r.payment_reference && ` · Transaction ID ${r.payment_reference}`}</p>
        {r.cancel_reason && r.status === "Cancelled" && <p className="text-sm">Reason: {r.cancel_reason}</p>}
        {group.length > 1 && (
          <p className="text-sm">Same checkout: {group.filter((o) => o.id !== id).map((o) => <Link key={o.id} to="/admin/orders/$id" params={{ id: o.id }} className="mr-2 underline">{o.code}</Link>)}</p>
        )}
      </div>

      {r.status === "Pending" && pending.length > 0 && <PaymentCheck orders={pending.map((o) => ({ ...o, customers: o.customers ?? r.customers }))} />}

      {r.status === "Returned" ? (
        returned.data && (
          <div className="mt-5 rounded-xl bg-muted p-4 text-sm">
            <p className="font-semibold">Returned on {new Date(returned.data.created_at).toLocaleDateString()}</p>
            <p>{returned.data.reason}</p>
            <p>Refunded {pkr(returned.data.refund_amount)} · {returned.data.restocked ? "Item put back on sale" : "Item not restocked"}</p>
          </div>
        )
      ) : (
        // Re-key so the fields follow the order after a payment check or bulk change.
        <form key={`${r.status}-${r.advance_paid}`} className="mt-5 grid gap-5 sm:grid-cols-2" onSubmit={save}>
          <Label>Status<select name="status" defaultValue={r.status} className="mt-1 block h-10 w-full rounded-md border bg-background px-3">{EDITABLE_ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Label>
          <Label>Advance paid (Rs.)<Input name="advance" type="number" min={0} max={r.price} defaultValue={r.advance_paid} className="mt-1" /><span className="text-xs text-muted-foreground">Already received. Balance: {pkr(r.balance_due)}.</span></Label>
          <Label>Courier<Input name="courier" defaultValue={r.courier ?? "TCS"} className="mt-1" /></Label>
          <Label>Tracking number<Input name="tracking" defaultValue={r.tracking_number ?? ""} className="mt-1" /></Label>
          <Button className="sm:col-span-2">Save order</Button>
        </form>
      )}

      {(r.status === "Shipped" || r.status === "Delivered") && <ReturnForm id={r.id} price={r.price} onDone={refresh} />}
    </div>
  );
}

function ReturnForm({ id, price, onDone }: { id: string; price: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!open) return <Button variant="ghost" className="mt-6" onClick={() => setOpen(true)}>Record a return</Button>;
  return (
    <form
      className="mt-6 grid gap-4 rounded-2xl border bg-card p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        const { error } = await supabase.rpc("process_return", {
          p_order: id, p_reason: String(f.get("reason")).trim(), p_refund: Number(f.get("refund")), p_restock: f.get("restock") === "on",
        });
        setBusy(false);
        if (error) { toast.error(error.message); return; }
        toast.success("Return recorded");
        onDone();
      }}
    >
      <h2 className="text-2xl font-semibold">Record a return</h2>
      <p className="text-sm text-muted-foreground">If the customer paid on delivery, mark the order Delivered first so the money is counted.</p>
      <Label>Reason<Textarea name="reason" required minLength={2} maxLength={500} className="mt-1" /></Label>
      <Label>Amount refunded (Rs.)<Input name="refund" type="number" min={0} max={price} required defaultValue={0} className="mt-1" /></Label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="restock" defaultChecked className="h-4 w-4" />Put the item back on sale</label>
      <div className="flex gap-2">
        <Button disabled={busy}>Save return</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
      </div>
    </form>
  );
}
