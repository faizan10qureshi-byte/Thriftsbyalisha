import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ShopSettings = {
  delivery_fee: number; advance_per_item: number; hold_hours: number;
  wallet_number: string; wallet_name: string; bank_name: string; bank_account: string;
  bank_title: string; whatsapp_number: string; instagram_handle: string;
};

/** Used until the settings table exists or loads. Payment details stay empty so nobody pays a placeholder. */
export const DEFAULT_SETTINGS: ShopSettings = {
  delivery_fee: 250, advance_per_item: 500, hold_hours: 24, wallet_number: "", wallet_name: "",
  bank_name: "", bank_account: "", bank_title: "", whatsapp_number: "", instagram_handle: "thriftsbyalisha",
};

export const hasPaymentDetails = (s: ShopSettings) => Boolean(s.wallet_number || s.bank_account);

export const settingsQuery = () =>
  queryOptions({
    queryKey: ["shop-settings"],
    staleTime: 60_000,
    queryFn: async (): Promise<ShopSettings> => {
      const { data, error } = await supabase.from("shop_settings").select("*").maybeSingle();
      if (error || !data) return DEFAULT_SETTINGS;
      return data;
    },
  });
