import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { pkr } from "@/lib/format";
import { orderMessage, waLink } from "@/lib/whatsapp";
import { deliveryOf } from "@/lib/orders";
import { Confirm } from "./Confirm";

type PendingOrder = {
  id: string; code: string; price: number; status: string; advance_due: number;
  payment_reference: string | null; hold_expires_at: string | null; delivery_details?: unknown;
  customers?: { name: string; phone: string } | null; items?: { title: string } | null;
};

/** Confirm (or drop) every pending order from one checkout. */
export function PaymentCheck({ orders }: { orders: PendingOrder[] }) {
  const qc = useQueryClient();
  const first = orders[0]!;
  const due = orders.reduce((n, o) => n + o.advance_due, 0);
  const total = orders.reduce((n, o) => n + o.price, 0);
  const [amount, setAmount] = useState(String(due));
  const [busy, setBusy] = useState(false);
  const who = deliveryOf(first);
  const codes = orders.map((o) => o.code).join(", ");
  const done = () => qc.invalidateQueries({ queryKey: ["admin"] });

  const verify = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("verify_payment", { p_order: first.id, p_amount: Number(amount) });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${codes} confirmed`);
    done();
  };
  const cancel = async () => {
    const { error } = await supabase.from("orders").update({ status: "Cancelled", cancel_reason: "Cancelled by the shop" }).in("id", orders.map((o) => o.id));
    if (error) { toast.error(error.message); return; }
    toast.success(`${codes} cancelled`);
    done();
  };

  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-t py-4 first:border-0">
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{who.name} · {codes}</p>
        <p className="text-muted-foreground">{orders.map((o) => o.items?.title).join(", ")} · total {pkr(total)}</p>
        <p className="mt-1">
          {first.payment_reference
            ? <>Transaction ID <b className="font-mono">{first.payment_reference}</b></>
            : <span className="text-muted-foreground">No transaction ID yet{first.hold_expires_at && `, held until ${new Date(first.hold_expires_at).toLocaleString()}`}</span>}
        </p>
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); verify(); }}>
        <label className="text-xs font-semibold">
          Advance received (Rs.)
          <Input type="number" min={0} max={total} required value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-36" />
        </label>
        <Button disabled={busy}>Confirm payment</Button>
        <Button asChild variant="outline"><a href={waLink(who.phone ?? "", orderMessage({ name: who.name ?? "", code: codes, status: "Pending" }))} target="_blank" rel="noreferrer">WhatsApp</a></Button>
        <Confirm title={`Cancel ${codes}?`} detail="The items go back on sale." action="Cancel order" onConfirm={cancel}>
          <Button type="button" variant="ghost">Cancel order</Button>
        </Confirm>
      </form>
    </div>
  );
}
