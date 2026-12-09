import { useServerFn } from "@tanstack/react-start";
import { Star } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitReview } from "@/lib/growth.functions";

export function ReviewForm({ code, phone }: { code: string; phone: string }) {
  const send = useServerFn(submitReview);
  const [rating, setRating] = useState(5);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (done) return <p role="status" className="mt-6 border-t pt-4 text-sm">Thank you. Your review appears once the shop approves it.</p>;

  return (
    <form
      className="mt-6 space-y-3 border-t pt-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        try {
          const result = await send({ data: { code, phone, rating, name: String(f.get("name")), body: String(f.get("body")) } });
          if (result.ok) setDone(true);
          else toast.error(result.error);
        } catch {
          toast.error("Your review could not be sent. Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3 className="text-2xl font-semibold">How was your piece?</h3>
      <div role="group" aria-label="Rating" className="flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={rating === n} aria-label={`${n} out of 5`} onClick={() => setRating(n)} className="grid h-11 w-11 place-items-center">
            <Star className={`h-6 w-6 ${n <= rating ? "fill-gold text-gold" : "text-muted-foreground"}`} />
          </button>
        ))}
      </div>
      <div><Label htmlFor="review-name">First name</Label><Input id="review-name" name="name" required minLength={2} maxLength={40} autoComplete="given-name" className="mt-1" /></div>
      <div><Label htmlFor="review-body">Your review (optional)</Label><Textarea id="review-body" name="body" maxLength={600} className="mt-1" /></div>
      <Button disabled={busy}>{busy ? "Sending…" : "Send review"}</Button>
    </form>
  );
}
