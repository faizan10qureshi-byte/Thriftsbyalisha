/** 0300-1234567 → 923001234567, the form wa.me expects. */
export function waNumber(phone: string) {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("92")) return d;
  return d.startsWith("0") ? `92${d.slice(1)}` : d;
}
export const waLink = (phone: string, text = "") =>
  `https://wa.me/${waNumber(phone)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export const orderMessage = (o: { name: string; code: string; status: string; item?: string | undefined; courier?: string | null; tracking?: string | null; balance?: number }) => {
  const hi = `Hi ${first(o.name)}, `;
  const what = o.item ? ` (${o.item})` : "";
  if (o.status === "Pending") return `${hi}we're waiting for the advance on order ${o.code}${what}. Please send us the transaction ID once paid.`;
  if (o.status === "Confirmed") return `${hi}your order ${o.code}${what} is confirmed. We'll message you when it ships.`;
  if (o.status === "Packed") return `${hi}your order ${o.code}${what} is packed and ready for the courier.`;
  if (o.status === "Shipped") return `${hi}your order ${o.code}${what} has shipped${o.courier ? ` with ${o.courier}` : ""}${o.tracking ? `, tracking ${o.tracking}` : ""}.${o.balance ? ` Cash on delivery: Rs. ${o.balance.toLocaleString("en-PK")}.` : ""}`;
  if (o.status === "Delivered") return `${hi}hope you love your order ${o.code}${what}! You can leave a review on our Track order page.`;
  return `${hi}about your order ${o.code}${what}: `;
};
export const bagMessage = (name: string) => `Hi ${first(name)}, you left something in your bag at thriftsbyalisha. Each piece is one of a kind, so tell us if you'd like us to hold it for you.`;
export const dropMessage = (name: string, url: string) => `Hi ${first(name)}, new pieces just dropped at thriftsbyalisha: ${url}`;
