import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, MessageCircle, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/admin/Confirm";
import { PageHead } from "@/components/admin/ui";
import { HangerLoader } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { downloadCsv } from "@/lib/csv";
import { fetchAll } from "@/lib/fetch-all";
import { pageHead } from "@/lib/page-head";
import { bagMessage, dropMessage, waLink, waNumber } from "@/lib/whatsapp";

export const Route = createFileRoute("/_authenticated/admin/marketing")({
  head: () => pageHead("Marketing", "Unfinished bags, new-drop list and reviews.", true),
  component: Marketing,
});

function Marketing() {
  return (
    <div className="max-w-3xl">
      <PageHead title="Marketing" sub="Messages open in WhatsApp with the text filled in. You press send." />
      <Tabs defaultValue="bags">
        <TabsList>
          <TabsTrigger value="bags">Unfinished bags</TabsTrigger>
          <TabsTrigger value="list">New-drop list</TabsTrigger>
          <TabsTrigger value="reviews">Reviews</TabsTrigger>
        </TabsList>
        <TabsContent value="bags"><Bags /></TabsContent>
        <TabsContent value="list"><DropList /></TabsContent>
        <TabsContent value="reviews"><Reviews /></TabsContent>
      </Tabs>
    </div>
  );
}

function Bags() {
  const qc = useQueryClient();
  const bags = useQuery({
    queryKey: ["admin", "open-bags"],
    queryFn: async () => {
      const { data, error } = await supabase.from("saved_bags").select("id,name,phone,item_ids,updated_at,contacted_at")
        .eq("state", "open").order("updated_at", { ascending: false }).limit(100);
      if (error) throw error;
      const ids = [...new Set(data.flatMap((b) => b.item_ids))];
      const items = ids.length ? (await supabase.from("items").select("id,title,status").in("id", ids)).data ?? [] : [];
      const byId = new Map(items.map((i) => [i.id, i]));
      const hourAgo = Date.now() - 3_600_000;
      return data
        .filter((b) => new Date(b.updated_at).getTime() < hourAgo)
        .map((b) => ({ ...b, available: b.item_ids.flatMap((id) => { const i = byId.get(id); return i?.status === "Available" ? [i.title] : []; }) }))
        .filter((b) => b.available.length > 0);
    },
  });
  if (bags.isLoading) return <HangerLoader />;
  if (bags.isError) return <p role="alert">Bags could not load.</p>;

  const mark = async (id: string) => {
    const { error } = await supabase.from("saved_bags").update({ contacted_at: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["admin", "open-bags"] });
  };

  return (
    <>
      <p className="my-3 text-sm text-muted-foreground">Shoppers who asked you to save their bag, with pieces still for sale and no order after an hour.</p>
      <ul>
        {bags.data!.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3 text-sm">
            <span className="min-w-0">
              <b>{b.name}</b> · {b.phone}
              <span className="block text-muted-foreground">{b.available.join(", ")}</span>
              {b.contacted_at && <span className="block text-xs">Messaged {new Date(b.contacted_at).toLocaleDateString()}</span>}
            </span>
            <Button asChild variant={b.contacted_at ? "ghost" : "outline"} size="sm">
              <a href={waLink(b.phone, bagMessage(b.name))} target="_blank" rel="noreferrer" onClick={() => mark(b.id)}><MessageCircle aria-hidden />{b.contacted_at ? "Message again" : "Message"}</a>
            </Button>
          </li>
        ))}
      </ul>
      {!bags.data!.length && <p className="text-sm text-muted-foreground">No bags to follow up.</p>}
    </>
  );
}

function DropList() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["admin", "subscribers"],
    queryFn: () => fetchAll((a, b) => supabase.from("subscribers").select("*").order("created_at", { ascending: false }).order("phone").range(a, b)),
  });
  if (list.isLoading) return <HangerLoader />;
  if (list.isError) return <p role="alert">The list could not load.</p>;
  const people = list.data ?? [];
  const url = `${window.location.origin}/shop`;

  return (
    <>
      <p className="my-3 text-sm text-muted-foreground">
        {people.length} {people.length === 1 ? "person" : "people"} asked to hear about new drops. For many at once, copy the numbers into a WhatsApp broadcast list.
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={!people.length}
          onClick={() => navigator.clipboard.writeText(people.map((p) => `+${waNumber(p.phone)}`).join("\n")).then(() => toast.success("Numbers copied"), () => toast.error("Could not copy"))}>
          <Copy aria-hidden />Copy numbers
        </Button>
        <Button variant="outline" size="sm" disabled={!people.length} onClick={() => downloadCsv("new-drop-list", people)}><Download aria-hidden />Export CSV</Button>
      </div>
      <ul>
        {people.map((p) => (
          <li key={p.phone} className="flex items-center justify-between gap-3 border-b py-2 text-sm">
            <span className="min-w-0 break-words"><b>{p.name}</b> · {p.phone}</span>
            <span className="flex shrink-0">
              <Button asChild size="icon" variant="ghost"><a aria-label={`Message ${p.name}`} href={waLink(p.phone, dropMessage(p.name, url))} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /></a></Button>
              <Confirm title={`Remove ${p.name}?`} detail="Use this when someone asks to stop getting messages." action="Remove" onConfirm={async () => {
                const { error } = await supabase.from("subscribers").delete().eq("phone", p.phone);
                if (error) toast.error(error.message);
                else qc.invalidateQueries({ queryKey: ["admin", "subscribers"] });
              }}>
                <Button size="icon" variant="ghost" aria-label={`Remove ${p.name}`}><Trash2 aria-hidden /></Button>
              </Confirm>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Reviews() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState("");
  const reviews = useQuery({
    queryKey: ["admin", "reviews"],
    queryFn: () => fetchAll((a, b) => supabase.from("reviews").select("*").order("created_at", { ascending: false }).order("id").range(a, b)),
  });
  if (reviews.isLoading) return <HangerLoader />;
  if (reviews.isError) return <p role="alert">Reviews could not load.</p>;

  const setApproved = async (id: string, approved: boolean) => {
    setBusy(id);
    const { error } = await supabase.from("reviews").update({ approved }).eq("id", id);
    setBusy("");
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
  };

  return (
    <>
      <p className="my-3 text-sm text-muted-foreground">Only customers with a delivered order can leave one. Approved reviews show on the home page.</p>
      <ul>
        {reviews.data!.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 border-b py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 font-semibold">{r.display_name}<Star className="h-4 w-4 fill-gold text-gold" aria-hidden />{r.rating}/5</p>
              <p className="break-words">{r.body || <span className="text-muted-foreground">No written comment</span>}</p>
            </div>
            <Button size="sm" variant={r.approved ? "ghost" : "default"} disabled={busy === r.id} onClick={() => setApproved(r.id, !r.approved)}>
              {r.approved ? "Hide" : "Approve"}
            </Button>
          </li>
        ))}
      </ul>
      {!reviews.data!.length && <p className="text-sm text-muted-foreground">No reviews yet.</p>}
    </>
  );
}
