import { useGSAP } from "@gsap/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, Instagram, Star } from "lucide-react";
import { useRef } from "react";
import hero from "@/assets/hero.jpg";
import satin from "@/assets/p-satin.jpg";
import heels from "@/assets/p-heels.jpg";
import { Button } from "@/components/ui/button";
import { SiteLayout } from "@/components/site/SiteLayout";
import { ProductCard } from "@/components/site/ProductCard";
import { SectionTitle } from "@/components/site/bits";
import { supabase } from "@/integrations/supabase/client";
import { itemsQuery } from "@/lib/items";
import { pkr } from "@/lib/format";
import { DEFAULT_SETTINGS, settingsQuery } from "@/lib/settings";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "thriftsbyalisha — Thrifted clothing & shoes in Pakistan" },
      { name: "description", content: "Hand-picked pre-loved dresses, denim, sneakers and heels from Islamabad's bazaars, delivered nationwide." },
      { property: "og:title", content: "thriftsbyalisha — Thrifted fashion boutique" },
      { property: "og:description", content: "One-of-a-kind thrifted pieces, delivered across Pakistan via TCS." },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(itemsQuery()),
  component: Home,
});

const CATEGORIES = [
  { label: "Clothing", img: satin, cat: "clothing" as const, sub: "Dresses, tops, denim and kurtis" },
  { label: "Shoes", img: heels, cat: "shoes" as const, sub: "Sneakers, heels, boots and flats" },
];

function Home() {
  const { data } = useSuspenseQuery(itemsQuery());
  const shop = useQuery(settingsQuery()).data ?? DEFAULT_SETTINGS;
  const reviews = useQuery({
    queryKey: ["reviews"],
    queryFn: async () =>
      (await supabase.from("reviews").select("id,display_name,rating,body,created_at").eq("approved", true).order("created_at", { ascending: false }).limit(3)).data ?? [],
  });
  const fresh = data.filter((i) => i.status === "Available").slice(0, 8);
  const page = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.to("[data-hero-photo]", { yPercent: 12, ease: "none", scrollTrigger: { trigger: "[data-hero]", start: "top top", end: "bottom top", scrub: true } });
        if (fresh.length) {
          gsap.from("[data-arrival]", { y: 40, autoAlpha: 0, duration: 0.7, ease: "power3.out", stagger: 0.07, scrollTrigger: { trigger: "[data-arrivals]", start: "top 85%", once: true } });
        }
      });
    },
    { scope: page },
  );

  const steps = [
    { title: "Pick your piece", text: "There is only one of each. Measurements and any flaws are on its page." },
    { title: "Send the advance", text: `${pkr(shop.advance_per_item)} per item holds it for you while we confirm.` },
    { title: "Pay the rest at your door", text: `Flat ${pkr(shop.delivery_fee)} delivery across Pakistan, balance in cash.` },
  ];

  return (
    <SiteLayout>
      <div ref={page}>
        <section data-hero className="relative isolate flex min-h-[calc(100svh-6.5rem)] items-end overflow-hidden md:items-center">
          <img data-hero-photo src={hero} alt="Pink and cream thrifted blouses laid out with pearls, dried roses and heels" width={1600} height={1008} fetchPriority="high" className="hero-photo absolute inset-0 -z-10 h-full w-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/45 to-black/10 md:bg-gradient-to-r md:from-black/75 md:via-black/45 md:to-transparent" />
          <div className="mx-auto w-full max-w-6xl px-4 py-12 text-white">
            <h1 className="hero-rise max-w-2xl text-balance text-5xl font-semibold leading-[1.02] md:text-7xl">Pre-loved pieces with a second story</h1>
            <p className="hero-rise mt-5 max-w-md text-lg text-white/90 [animation-delay:120ms]">Hand-picked from Islamabad's bazaars, steamed, measured and sent anywhere in Pakistan.</p>
            <div className="hero-rise mt-8 flex flex-wrap gap-3 [animation-delay:220ms]">
              <Button asChild size="lg"><Link to="/shop">Shop the drop <ArrowRight aria-hidden /></Link></Button>
              <Button asChild size="lg" variant="outline" className="border-white/60 bg-transparent text-white hover:bg-white/15 hover:text-white"><Link to="/about">Our story</Link></Button>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <SectionTitle title="Just in" />
            <Link to="/shop" className="link-draw text-sm font-bold text-primary">See everything</Link>
          </div>
          {fresh.length ? (
            <div data-arrivals className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-x-6">
              {fresh.map((it) => <div data-arrival key={it.id}><ProductCard item={it} /></div>)}
            </div>
          ) : (
            <p className="text-muted-foreground">The next drop is on its way.</p>
          )}
        </section>

        <section aria-label="Shop by category" className="mx-auto grid max-w-6xl gap-4 px-4 sm:grid-cols-2">
          {CATEGORIES.map((c) => (
            <Link key={c.label} to="/shop" search={{ category: c.cat }} className="card-lift group relative block overflow-hidden rounded-2xl">
              <img src={c.img} alt="" loading="lazy" width={768} height={960} className="photo-zoom aspect-[4/5] w-full object-cover" />
              <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/10 to-transparent p-6 text-white">
                <h2 className="text-4xl font-semibold">{c.label}</h2>
                <p className="text-sm text-white/90">{c.sub}</p>
              </div>
            </Link>
          ))}
        </section>

        <section className="mx-auto max-w-6xl px-4 py-20">
          <SectionTitle title="How buying works" />
          <ol className="mt-8 grid gap-8 sm:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="border-t pt-4">
                <span className="font-display text-3xl text-primary">{i + 1}</span>
                <h3 className="mt-2 text-2xl font-semibold">{s.title}</h3>
                <p className="mt-1 text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {reviews.data && reviews.data.length > 0 && (
          <section className="mx-auto max-w-6xl px-4 pb-12">
            <SectionTitle title="What buyers say" />
            <ul className="mt-8 grid gap-6 sm:grid-cols-3">
              {reviews.data.map((r) => (
                <li key={r.id} className="rounded-2xl border bg-card p-6">
                  <div role="img" aria-label={`${r.rating} out of 5`} className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={`h-4 w-4 ${n <= r.rating ? "fill-gold text-gold" : "text-muted-foreground"}`} />)}
                  </div>
                  {r.body && <p className="mt-3 break-words">{r.body}</p>}
                  <p className="mt-3 text-sm font-semibold text-muted-foreground">{r.display_name}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="mx-auto max-w-6xl px-4 text-center">
          <a href={`https://instagram.com/${shop.instagram_handle}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-semibold text-primary">
            <Instagram className="h-5 w-5" aria-hidden /> <span className="link-draw">New drops first on @{shop.instagram_handle}</span>
          </a>
        </p>
      </div>
    </SiteLayout>
  );
}
