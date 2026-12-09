import { Link } from "@tanstack/react-router";
import { Download, MessageCircle, Search } from "lucide-react";
import { useState } from "react";
import { HangerLoader } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCustomerOverview } from "@/lib/crm-data";
import { downloadCsv } from "@/lib/csv";
import { pkr } from "@/lib/format";
import { LAPSED_DAYS, SEGMENTS, segmentsOf, VIP_SPEND, type Segment } from "@/lib/shop-rules";
import { waLink } from "@/lib/whatsapp";
import { PageHead } from "./ui";

const PAGE = 25;
const SORTS = { spent: "Highest spend", recent: "Latest order", newest: "Newest customer" } as const;
const HELP: Record<Segment, string> = {
  All: "Everyone who has ordered, asked or been added.",
  VIP: `Spent ${pkr(VIP_SPEND)} or more.`,
  Repeat: "Bought more than once.",
  "No order yet": "Asked or signed up but has no confirmed order.",
  Lapsed: `No order for ${LAPSED_DAYS} days.`,
};

export function CustomersBoard() {
  const customers = useCustomerOverview();
  const [q, setQ] = useState("");
  const [segment, setSegment] = useState<Segment>("All");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("spent");
  const [page, setPage] = useState(0);

  if (customers.isLoading) return <HangerLoader />;
  if (customers.isError) {
    return <p role="alert">Customers could not load. <Button variant="ghost" onClick={() => customers.refetch()}>Try again</Button></p>;
  }

  const all = customers.data ?? [];
  const tags = [...new Set(all.flatMap((c) => c.tags))].sort();
  const needle = q.trim().toLowerCase();
  const rows = all
    .filter((c) => segment === "All" || segmentsOf(c).includes(segment))
    .filter((c) => !tag || c.tags.includes(tag))
    .filter((c) => !needle || [c.name, c.phone, c.city, c.instagram_handle].some((v) => v?.toLowerCase().includes(needle)))
    .sort((a, b) =>
      sort === "spent" ? b.total_spent - a.total_spent
      : sort === "recent" ? (b.last_order_at ?? "").localeCompare(a.last_order_at ?? "")
      : b.created_at.localeCompare(a.created_at));
  const shown = rows.slice(page * PAGE, (page + 1) * PAGE);

  return (
    <div>
      <PageHead title="Customers">
        <Button variant="outline" disabled={!rows.length} onClick={() => downloadCsv("customers", rows.map((c) => ({
          name: c.name, phone: c.phone, city: c.city, instagram: c.instagram_handle, tags: c.tags,
          orders: c.order_count, total_spent: c.total_spent, last_order: c.last_order_at?.slice(0, 10) ?? "",
        })))}><Download aria-hidden />Export CSV</Button>
      </PageHead>

      <div role="group" aria-label="Customer segment" className="mb-2 flex flex-wrap gap-2">
        {SEGMENTS.map((s) => (
          <Button key={s} size="sm" variant={segment === s ? "default" : "outline"} aria-pressed={segment === s} onClick={() => { setSegment(s); setPage(0); }}>
            {s} <span className="tabular-nums opacity-70">{s === "All" ? all.length : all.filter((c) => segmentsOf(c).includes(s)).length}</span>
          </Button>
        ))}
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{HELP[segment]}</p>

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Search customers" className="pl-9" placeholder="Name, phone, city or Instagram…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </div>
        {tags.length > 0 && (
          <select aria-label="Filter by tag" className="h-10 rounded-md border bg-background px-3 text-sm" value={tag} onChange={(e) => { setTag(e.target.value); setPage(0); }}>
            <option value="">All tags</option>
            {tags.map((t) => <option key={t}>{t}</option>)}
          </select>
        )}
        <select aria-label="Sort by" className="h-10 rounded-md border bg-background px-3 text-sm" value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>
          {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto border-y">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr><th className="py-3 pr-4">Customer</th><th className="py-3 pr-4">Orders</th><th className="py-3 pr-4">Spent</th><th className="py-3 pr-4">Last order</th><th className="py-3 pr-4">Tags</th><th><span className="sr-only">Message</span></th></tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} className="border-t">
                <td className="py-3 pr-4">
                  <Link to="/admin/customers/$id" params={{ id: c.id }} className="font-semibold hover:text-primary">{c.name}</Link>
                  <span className="block text-xs text-muted-foreground">{c.phone}{c.city && ` · ${c.city}`}</span>
                </td>
                <td className="py-3 pr-4 tabular-nums">{c.order_count}</td>
                <td className="py-3 pr-4 tabular-nums">{pkr(c.total_spent)}</td>
                <td className="py-3 pr-4">{c.last_order_at ? new Date(c.last_order_at).toLocaleDateString() : "—"}</td>
                <td className="py-3 pr-4">{c.tags.join(", ") || "—"}</td>
                <td className="py-3 text-right">
                  <Button asChild size="icon" variant="ghost"><a aria-label={`WhatsApp ${c.name}`} href={waLink(c.phone)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /></a></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="py-10 text-center text-muted-foreground">No customers match.</p>}
      </div>
      <div className="mt-5 flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{rows.length} customers · Page {page + 1}</span>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      </div>
    </div>
  );
}
