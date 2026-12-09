import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { subscribe } from "@/lib/growth.functions";
import { PK_PHONE } from "@/lib/format";

export function SubscribeForm() {
  const join = useServerFn(subscribe);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (done) return <p role="status" className="text-sm">You're on the list. We'll message you when new pieces drop.</p>;

  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const phone = String(f.get("phone")).trim();
        if (!PK_PHONE.test(phone)) {
          toast.error("Phone should look like 0300-1234567");
          return;
        }
        setBusy(true);
        try {
          await join({ data: { name: String(f.get("name")), phone } });
          setDone(true);
        } catch {
          toast.error("Could not add you to the list. Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="font-semibold">New-drop alerts on WhatsApp</p>
      <Input name="name" required minLength={2} maxLength={80} aria-label="Your name" placeholder="Your name" autoComplete="name" />
      <div className="flex gap-2">
        <Input name="phone" required type="tel" aria-label="Your WhatsApp number" placeholder="0300-1234567" autoComplete="tel" />
        <Button disabled={busy}>Join</Button>
      </div>
      <p className="text-xs text-muted-foreground">Message the shop any time to be removed.</p>
    </form>
  );
}
