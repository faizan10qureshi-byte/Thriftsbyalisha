import { Link } from "@tanstack/react-router";
import { Heart } from "lucide-react";
import { useState } from "react";
import { useCart } from "@/lib/cart";
import { photoUrl, pkr } from "@/lib/format";

export type ShopItem = {
  id: string; title: string; size: string; sell_price: number; photos: string[]; status: string; category: string;
};

export function ProductCard({ item }: { item: ShopItem }) {
  const { saved, toggleSaved } = useCart();
  const isSaved = saved.includes(item.id);
  const [pop, setPop] = useState(0);
  return (
    <div className="card-lift group relative">
      <Link to="/item/$id" params={{ id: item.id }} className="block rounded-2xl">
        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-muted">
          <img src={photoUrl(item.photos[0])} alt={item.title} loading="lazy" width={768} height={960} className="photo-zoom h-full w-full object-cover" />
          {item.status !== "Available" && (
            <span className="absolute left-3 top-3 rounded-full bg-card/95 px-3 py-1 text-xs font-bold">{item.status}</span>
          )}
        </div>
        <h3 className="mt-3 line-clamp-1 text-xl font-semibold">{item.title}</h3>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-base">
          <span className="font-bold tabular-nums text-primary">{pkr(item.sell_price)}</span>
          <span className="text-sm text-muted-foreground">Size {item.size}</span>
        </div>
      </Link>
      <button
        type="button"
        aria-label={`Save ${item.title}`}
        aria-pressed={isSaved}
        onClick={() => { toggleSaved(item.id); setPop((p) => p + 1); }}
        className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full bg-card/95 transition-colors hover:bg-card"
      >
        <Heart aria-hidden key={pop} className={`h-5 w-5 ${pop ? "animate-heart" : ""} ${isSaved ? "fill-rose text-rose" : "text-foreground"}`} />
      </button>
    </div>
  );
}
