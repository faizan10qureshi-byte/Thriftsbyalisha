import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { z } from "zod";
import { useMemo } from "react";
import { SiteLayout } from "@/components/site/SiteLayout";
import { ProductCard } from "@/components/site/ProductCard";
import { SectionTitle } from "@/components/site/bits";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { itemsQuery } from "@/lib/items";
import { supabase } from "@/integrations/supabase/client";
import { pkr } from "@/lib/format";

// Filters live in the address so a filtered rail can be shared, for example from an Instagram story.
const searchSchema = z.object({
  category: z.enum(["clothing", "shoes"]).optional(),
  collection: z.string().optional().catch(undefined),
  q: z.coerce.string().optional().catch(undefined),
  size: z.coerce.string().optional().catch(undefined),
  max: z.number().optional().catch(undefined),
  sold: z.boolean().optional().catch(undefined),
});

export const Route = createFileRoute("/shop")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Shop thrifted clothing & shoes — thriftsbyalisha" },
      { name: "description", content: "Browse one-of-a-kind thrifted dresses, tops, jeans, sneakers and heels. Filter by size and price in PKR." },
      { property: "og:title", content: "Shop — thriftsbyalisha" },
      { property: "og:description", content: "Browse this week's thrifted pieces." },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(itemsQuery()),
  component: Shop,
});

function Shop() {
  const { data } = useSuspenseQuery(itemsQuery());
  const search = Route.useSearch();
  const { category, collection = "", q = "", size = "", max = 5000, sold: showSold = false } = search;
  const navigate = useNavigate({ from: "/shop" });
  const set = (patch: Partial<z.infer<typeof searchSchema>>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false });
  const collections = useQuery({ queryKey: ["collections"], queryFn: async () => { const { data, error } = await supabase.from("collections").select("id,name").order("name"); if (error) throw error; return data ?? []; } });

  const sizes = useMemo(() => [...new Set(data.filter((i) => !category || i.category === category).map((i) => i.size))].sort(), [data, category]);
  const list = data.filter((i) =>
    (!category || i.category === category) &&
    (!collection || i.collection_id === collection) &&
    (!size || i.size === size) &&
    i.sell_price <= max &&
    (showSold || i.status !== "Sold") &&
    (!q || `${i.title} ${i.subcategory ?? ""}`.toLowerCase().includes(q.toLowerCase())),
  );

  const chip = (active: boolean) =>
    `min-h-10 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"}`;

  return (
    <SiteLayout>
      <div className="mx-auto max-w-6xl px-4 py-10">
        <SectionTitle as="h1" title={category === "shoes" ? "Shoes" : category === "clothing" ? "Clothing" : "Shop everything"} />
        <div className="mt-6 space-y-4 rounded-[1.5rem] border bg-card p-5 shadow-soft">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => set({ q: e.target.value || undefined })} aria-label="Search pieces" type="search" name="q" autoComplete="off" placeholder="Search floral, denim, heels…" className="h-11 rounded-full pl-10" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!category} className={chip(!category)} onClick={() => set({ category: undefined, size: undefined })}>All</button>
            <button type="button" aria-pressed={category === "clothing"} className={chip(category === "clothing")} onClick={() => set({ category: "clothing", size: undefined })}>Clothing</button>
            <button type="button" aria-pressed={category === "shoes"} className={chip(category === "shoes")} onClick={() => set({ category: "shoes", size: undefined })}>Shoes</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Size</span>
            <button type="button" aria-pressed={!size} className={chip(!size)} onClick={() => set({ size: undefined })}>Any</button>
            {sizes.map((s) => <button type="button" key={s} aria-pressed={size === s} className={chip(size === s)} onClick={() => set({ size: s })}>{s}</button>)}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Up to {pkr(max)}</span>
            <Slider value={[max]} min={1000} max={5000} step={100} aria-label="Highest price" onValueChange={(v) => set({ max: v[0] === 5000 ? undefined : v[0] })} className="max-w-xs" />
            <label className="ml-auto flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showSold} onChange={(e) => set({ sold: e.target.checked || undefined })} className="accent-primary" /> Show sold pieces
            </label>
          </div>
        </div>
        <label className="mt-5 block text-sm">Collection<select aria-label="Collection" value={collection} onChange={e => set({ collection: e.target.value || undefined })} className="ml-3 h-10 rounded-md border bg-background px-3"><option value="">All collections</option>{collections.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <p className="mt-6 text-sm text-muted-foreground">{list.length} pieces</p>
        <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 lg:grid-cols-4">
          {list.map((it) => <ProductCard key={it.id} item={it} />)}
        </div>
        {list.length === 0 && <p className="py-16 text-center font-display text-2xl italic text-muted-foreground">Nothing matches yet — try loosening the filters.</p>}
      </div>
    </SiteLayout>
  );
}
