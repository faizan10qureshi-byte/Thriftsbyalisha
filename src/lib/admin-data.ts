import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "./fetch-all";

export function useAdminItems() {
  return useQuery({
    queryKey: ["admin", "items"],
    queryFn: async () => {
      const [items, costs] = await Promise.all([
        fetchAll((a, b) => supabase.from("items").select("*").order("created_at", { ascending: false }).order("id").range(a, b)),
        fetchAll((a, b) => supabase.from("item_costs").select("item_id,cost_price").order("item_id").range(a, b)),
      ]);
      const map = new Map(costs.map((c) => [c.item_id, c.cost_price]));
      return items.map((i) => ({ ...i, cost_price: map.get(i.id) ?? 0 }));
    },
  });
}

export function useAdminOrders() {
  return useQuery({
    queryKey: ["admin", "orders"],
    queryFn: () => fetchAll((a, b) => supabase.from("orders").select("*, customers(id,name,phone,city), items(id,title,category,photos)").order("order_date", { ascending: false }).order("id").range(a, b)),
  });
}

export function useAdminLeads() {
  return useQuery({
    queryKey: ["admin", "leads"],
    queryFn: () => fetchAll((a, b) => supabase.from("leads").select("*, customers(name,phone,instagram_handle), items(title)").order("first_contact_at", { ascending: false }).order("id").range(a, b)),
  });
}

export function useAdminCustomers() {
  return useQuery({
    queryKey: ["admin", "customers"],
    queryFn: () => fetchAll((a, b) => supabase.from("customers").select("*").order("created_at", { ascending: false }).order("id").range(a, b)),
  });
}

export function useAdminExpenses(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["admin", "expenses"],
    queryFn: () => fetchAll((a, b) => supabase.from("expenses").select("*").order("date", { ascending: false }).order("id").range(a, b)),
  });
}

export function useRefreshAdmin() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["admin"] });
}

/** Revenue counts confirmed orders that were not cancelled or returned. */
export const countsAsSale = (status: string) => !["Pending", "Cancelled", "Returned"].includes(status);

export function weekKey(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}
