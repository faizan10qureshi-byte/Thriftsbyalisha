import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "./fetch-all";

export function useCustomerOverview() {
  return useQuery({
    queryKey: ["admin", "customer-overview"],
    queryFn: () => fetchAll((a, b) => supabase.from("customer_overview").select("*").order("total_spent", { ascending: false }).order("id").range(a, b)),
  });
}

export function useTasks() {
  return useQuery({
    queryKey: ["admin", "tasks"],
    queryFn: () => fetchAll((a, b) => supabase.from("crm_tasks").select("*, customers(id,name,phone)").order("due_date").order("id").range(a, b)),
  });
}

/** Today's date where the shop is being run, as stored in date columns. */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
