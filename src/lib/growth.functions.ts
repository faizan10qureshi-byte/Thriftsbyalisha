import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { normalizePhone } from "./format";
import { reviewSchema, subscribeSchema } from "./shop-rules";

export const submitReview = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => reviewSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id,status,customers!inner(phone)")
      .eq("code", data.code.toUpperCase())
      .maybeSingle();
    const phone = (order?.customers as { phone: string } | undefined)?.phone.replace(/\D/g, "");
    if (!order || phone !== data.phone.replace(/\D/g, "") || order.status !== "Delivered") {
      return { ok: false as const, error: "Reviews open once your order is delivered." };
    }
    const { error } = await supabaseAdmin.from("reviews").insert({
      order_id: order.id, display_name: data.name, rating: data.rating, body: data.body,
    });
    if (error) {
      return { ok: false as const, error: error.code === "23505" ? "You've already reviewed this order." : "Your review could not be saved." };
    }
    return { ok: true as const };
  });

export const subscribe = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => subscribeSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // An existing number is left untouched, so nobody can rename someone else's entry.
    const { error } = await supabaseAdmin
      .from("subscribers")
      .upsert({ phone: normalizePhone(data.phone), name: data.name }, { onConflict: "phone", ignoreDuplicates: true });
    if (error) throw new Error("Could not add you to the list. Please try again.");
    return { ok: true as const };
  });
