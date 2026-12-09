import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { HangerLoader, StatusPill } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { pkr } from "@/lib/format";
import { segmentsOf } from "@/lib/shop-rules";
import { dropMessage, waLink } from "@/lib/whatsapp";
import { AddTask, TaskRows } from "./TaskList";
import { PageHead, Stat } from "./ui";

export function CustomerDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });
  const record = useQuery({
    queryKey: ["admin", "detail", "customers", id],
    queryFn: async () => {
      const [customer, orders, leads, notes, tasks] = await Promise.all([
        supabase.from("customers").select("*").eq("id", id).single(),
        supabase.from("orders").select("id,code,status,price,order_date,items(title)").eq("customer_id", id).order("order_date", { ascending: false }),
        supabase.from("leads").select("id,status,source,note,first_contact_at,items(title)").eq("customer_id", id).order("first_contact_at", { ascending: false }),
        supabase.from("customer_notes").select("*").eq("customer_id", id).order("created_at", { ascending: false }),
        supabase.from("crm_tasks").select("*").eq("customer_id", id).order("due_date"),
      ]);
      if (customer.error) throw customer.error;
      if (orders.error) throw orders.error;
      return { customer: customer.data, orders: orders.data, leads: leads.data ?? [], notes: notes.data ?? [], tasks: tasks.data ?? [] };
    },
  });

  if (record.isLoading) return <HangerLoader />;
  if (record.isError || !record.data) {
    return <p role="alert">This customer could not be loaded. <Button asChild variant="outline"><Link to="/admin/customers">Back to customers</Link></Button></p>;
  }
  const { customer: c, orders, leads, notes, tasks } = record.data;
  const bought = orders.filter((o) => ["Confirmed", "Packed", "Shipped", "Delivered"].includes(o.status));
  const spent = bought.reduce((n, o) => n + o.price, 0);
  const segments = segmentsOf({ order_count: bought.length, total_spent: spent, last_order_at: bought[0]?.order_date ?? null });
  const first = c.name.split(" ")[0];
  const messages = [
    { label: "Say hello", text: `Hi ${first}, this is thriftsbyalisha. ` },
    { label: "New drop", text: dropMessage(c.name, `${window.location.origin}/shop`) },
    { label: "We miss you", text: `Hi ${first}, it's been a while! We've added new one-off pieces since your last order: ${window.location.origin}/shop` },
  ];

  const history = [
    ...orders.map((o) => ({
      key: o.id, at: o.order_date,
      body: <><Link to="/admin/orders/$id" params={{ id: o.id }} className="underline">Order {o.code}</Link> · {o.items?.title} · {pkr(o.price)} <StatusPill status={o.status} /></>,
    })),
    ...leads.map((l) => ({
      key: l.id, at: l.first_contact_at,
      body: <><Link to="/admin/leads/$id" params={{ id: l.id }} className="underline">Inquiry</Link> via {l.source}{l.items?.title && ` · ${l.items.title}`} <StatusPill status={l.status} /></>,
    })),
    ...notes.map((n) => ({ key: n.id, at: n.created_at, body: <span className="whitespace-pre-wrap break-words">Note: {n.body}</span> })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  return (
    <div className="max-w-3xl">
      <Button asChild variant="ghost" className="mb-4"><Link to="/admin/customers">← Back to customers</Link></Button>
      <PageHead title={c.name} sub={[c.phone, c.city, ...segments].filter(Boolean).join(" · ")} />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Orders" value={String(bought.length)} />
        <Stat label="Spent" value={pkr(spent)} />
        <Stat label="Last order" value={bought[0] ? new Date(bought[0].order_date).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—"} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {messages.map((m) => (
          <Button key={m.label} asChild variant="outline" size="sm"><a href={waLink(c.phone, m.text)} target="_blank" rel="noreferrer">WhatsApp: {m.label}</a></Button>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-2xl font-semibold">Follow-ups</h2>
        <AddTask customerId={c.id} />
        <TaskRows tasks={tasks} />
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-2xl font-semibold">History</h2>
        <form
          className="mb-3 flex flex-wrap items-start gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const body = String(new FormData(form).get("note")).trim();
            if (!body) return;
            const { error } = await supabase.from("customer_notes").insert({ customer_id: c.id, body });
            if (error) { toast.error(error.message); return; }
            form.reset();
            refresh();
          }}
        >
          <Textarea name="note" required maxLength={2000} aria-label="New note" placeholder="Add a note, e.g. prefers size M…" className="min-h-10 min-w-52 flex-1" />
          <Button>Save note</Button>
        </form>
        <ol>
          {history.map((h) => (
            <li key={h.key} className="flex gap-3 border-b py-3 text-sm">
              <time dateTime={h.at} className="w-20 shrink-0 text-muted-foreground">{new Date(h.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</time>
              <span className="min-w-0 flex-1">{h.body}</span>
            </li>
          ))}
        </ol>
        {!history.length && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-2xl font-semibold">Details</h2>
        <form
          key={c.tags.join()}
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const { error } = await supabase.from("customers").update({
              name: String(f.get("name")), city: String(f.get("city")), address: String(f.get("address")),
              instagram_handle: String(f.get("instagram")),
              tags: String(f.get("tags")).split(",").map((t) => t.trim()).filter(Boolean).slice(0, 20),
            }).eq("id", c.id);
            if (error) { toast.error(error.message); return; }
            toast.success("Saved");
            refresh();
          }}
        >
          {([["name", "Name", c.name], ["city", "City", c.city], ["address", "Delivery address", c.address], ["instagram", "Instagram", c.instagram_handle], ["tags", "Customer tags", c.tags.join(", ")]] as const).map(([name, label, value]) => (
            <Label key={name}>{label}
              <Input name={name} required={name === "name"} maxLength={250} defaultValue={value ?? ""} className="mt-1" />
              {name === "tags" && <span className="text-xs text-muted-foreground">Separate tags with commas, for example Loves denim, Size M.</span>}
            </Label>
          ))}
          <Button>Save customer</Button>
        </form>
      </section>
    </div>
  );
}
