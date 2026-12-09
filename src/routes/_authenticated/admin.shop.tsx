import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PageHead } from "@/components/admin/ui";
import { HangerLoader } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { pageHead } from "@/lib/page-head";
import { hasPaymentDetails, settingsQuery, type ShopSettings } from "@/lib/settings";

export const Route = createFileRoute("/_authenticated/admin/shop")({
  head: () => pageHead("Shop settings", "Payment details, delivery fee and order holds.", true),
  component: ShopSettingsPage,
});

type Field = { name: keyof ShopSettings; label: string; help?: string; type?: "number"; min?: number; max?: number };
const GROUPS: { title: string; fields: Field[] }[] = [
  { title: "How customers pay the advance", fields: [
    { name: "wallet_number", label: "JazzCash / Easypaisa number" },
    { name: "wallet_name", label: "Wallet account name" },
    { name: "bank_name", label: "Bank name" },
    { name: "bank_account", label: "Bank account or IBAN" },
    { name: "bank_title", label: "Bank account title" },
  ] },
  { title: "Fees and holds", fields: [
    { name: "delivery_fee", label: "Delivery fee (Rs.)", type: "number", min: 0, max: 10000 },
    { name: "advance_per_item", label: "Advance per item (Rs.)", type: "number", min: 0, max: 100000 },
    { name: "hold_hours", label: "Hold unpaid orders for (hours)", type: "number", min: 1, max: 720, help: "An order with no transaction ID is cancelled after this and the item goes back on sale." },
  ] },
  { title: "Contact", fields: [
    { name: "whatsapp_number", label: "Shop WhatsApp number", help: "Shown in the footer and About page. Leave empty to hide it." },
    { name: "instagram_handle", label: "Instagram username (without @)" },
  ] },
];

function ShopSettingsPage() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const settings = useQuery(settingsQuery());

  if (!isAdmin) return <p>Only an owner can change shop settings.</p>;
  if (!settings.data) return <HangerLoader />;
  const s = settings.data;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const patch = Object.fromEntries(
      GROUPS.flatMap((g) => g.fields).map(({ name, type }) => {
        const raw = String(f.get(name) ?? "").trim();
        return [name, type === "number" ? Number(raw) : raw];
      }),
    );
    setBusy(true);
    const { data, error } = await supabase.from("shop_settings").update(patch as Partial<ShopSettings>).eq("id", true).select("id");
    setBusy(false);
    if (error || !data?.length) {
      toast.error(error?.message ?? "Settings were not saved. Check the database update has been applied.");
      return;
    }
    toast.success("Settings saved");
    qc.invalidateQueries({ queryKey: ["shop-settings"] });
  };

  return (
    <div className="max-w-2xl">
      <PageHead title="Shop settings" />
      {!hasPaymentDetails(s) && (
        <p role="alert" className="mb-6 rounded-md bg-warning/20 p-4 text-sm">
          No payment account is set, so checkout tells customers you will message them. Add a wallet or bank account below.
        </p>
      )}
      <form onSubmit={save} className="space-y-8">
        {GROUPS.map((group) => (
          <fieldset key={group.title} className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-xl font-semibold">{group.title}</legend>
            {group.fields.map((field) => (
              <div key={field.name}>
                <Label htmlFor={field.name}>{field.label}</Label>
                <Input id={field.name} name={field.name} type={field.type ?? "text"} min={field.min} max={field.max}
                  required={field.type === "number"} defaultValue={String(s[field.name])} className="mt-1" />
                {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
              </div>
            ))}
          </fieldset>
        ))}
        <Button disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
      </form>
    </div>
  );
}
