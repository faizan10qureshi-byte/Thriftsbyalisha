import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { HangerLoader } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAdminLeads } from "@/lib/admin-data";
import { isLeadStale, LEAD_STATUSES, timeAgo } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";

const SHOWN = 30;

export function LeadsBoard() {
  const leads = useAdminLeads();
  const qc = useQueryClient();
  if (leads.isLoading) return <HangerLoader />;
  if (leads.isError) return <p role="alert">Leads could not load.</p>;

  const move = async (id: string, status: string) => {
    const { error } = await supabase.from("leads").update({ status }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["admin"] });
  };

  return (
    <div className="flex snap-x gap-3 overflow-x-auto pb-4">
      {LEAD_STATUSES.map((status) => {
        const column = (leads.data ?? []).filter((l) => l.status === status);
        return (
          <section key={status} aria-label={status} className="w-64 shrink-0 snap-start rounded-2xl bg-muted p-3">
            <h2 className="mb-2 text-xl font-semibold">{status} <span className="text-sm text-muted-foreground">({column.length})</span></h2>
            <ul className="space-y-2">
              {column.slice(0, SHOWN).map((l) => (
                <li key={l.id} className="rounded-xl border bg-card p-3 text-sm">
                  <Link to="/admin/leads/$id" params={{ id: l.id }} className="font-semibold hover:text-primary">{l.customers?.name ?? "Website visitor"}</Link>
                  <p className="text-muted-foreground">{l.items?.title ?? l.source}</p>
                  <p className={`text-xs ${isLeadStale(l) ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
                    {timeAgo(l.last_reply_at ?? l.first_contact_at)}{isLeadStale(l) && " · needs a reply"}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <select aria-label={`Move ${l.customers?.name ?? "lead"}`} className="h-8 flex-1 rounded-md border bg-background px-1 text-xs" value={l.status} onChange={(e) => move(l.id, e.target.value)}>
                      {LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                    {l.customers?.phone && (
                      <Button asChild size="icon" variant="ghost" className="h-8 w-8"><a aria-label={`WhatsApp ${l.customers.name}`} href={waLink(l.customers.phone)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /></a></Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {column.length > SHOWN && <p className="mt-2 text-xs text-muted-foreground">Showing the latest {SHOWN}. See the list view for the rest.</p>}
          </section>
        );
      })}
    </div>
  );
}
