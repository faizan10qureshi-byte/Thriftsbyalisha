/** Orders from one checkout share a payment, so staff handle them together. */
export function groupByCheckout<T extends { id: string; checkout_id: string | null }>(orders: T[]) {
  const groups = new Map<string, T[]>();
  for (const o of orders) {
    const key = o.checkout_id ?? o.id;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups.values()];
}

export type Delivery = { name?: string; phone?: string; address?: string; city?: string };

/** The address given at checkout wins over what is on the customer record today. */
export function deliveryOf(o: { delivery_details?: unknown; customers?: { name?: string | null; phone?: string | null; address?: string | null; city?: string | null } | null }): Delivery {
  const d = (o.delivery_details ?? {}) as Delivery;
  const c = o.customers;
  return {
    name: d.name ?? c?.name ?? "", phone: d.phone ?? c?.phone ?? "",
    address: d.address ?? c?.address ?? "", city: d.city ?? c?.city ?? "",
  };
}
