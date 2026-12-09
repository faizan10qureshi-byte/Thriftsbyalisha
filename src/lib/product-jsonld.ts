/** Structured data so search engines can show price and availability. */
export function productJsonLd(item: { title: string; description?: string | null; size: string; sell_price: number; status: string; photos: string[] }) {
  const json = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Product",
    name: item.title,
    description: item.description || `Thrifted ${item.title}, size ${item.size}.`,
    image: item.photos.filter((p) => p.startsWith("https://")),
    size: item.size,
    offers: {
      "@type": "Offer",
      price: item.sell_price,
      priceCurrency: "PKR",
      itemCondition: "https://schema.org/UsedCondition",
      availability: `https://schema.org/${item.status === "Available" ? "InStock" : "SoldOut"}`,
    },
  });
  // Item text is typed by staff; keep it from closing the script tag early.
  return json.replace(/</g, "\\u003c");
}
