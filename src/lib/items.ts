import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "./fetch-all";

const COLS = "id,title,category,subcategory,size,measurements,condition_notes,description,photos,sell_price,status,created_at,collection_id";

export const itemsQuery = () =>
  queryOptions({
    queryKey: ["items"],
    queryFn: async () => {
      return fetchAll((a, b) => supabase.from("items").select(COLS).order("created_at", { ascending: false }).order("id").range(a, b));
    },
  });

export const itemQuery = (id: string) =>
  queryOptions({
    queryKey: ["item", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select(COLS).eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
