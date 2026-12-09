import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { today } from "@/lib/crm-data";
import { Confirm } from "./Confirm";

export type Task = {
  id: string; title: string; due_date: string; done: boolean; customer_id: string | null;
  customers?: { id: string; name: string; phone: string } | null;
};

export function TaskRows({ tasks }: { tasks: Task[] }) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["admin"] });
  const run = async (action: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await action;
    if (error) toast.error(error.message);
    else done();
  };
  return (
    <ul>
      {tasks.map((t) => (
        <li key={t.id} className="flex items-center gap-3 border-b py-2 text-sm">
          <input type="checkbox" className="h-4 w-4 shrink-0" checked={t.done} aria-label={`Done: ${t.title}`}
            onChange={() => run(supabase.from("crm_tasks").update({ done: !t.done }).eq("id", t.id))} />
          <span className={`min-w-0 flex-1 break-words ${t.done ? "text-muted-foreground line-through" : ""}`}>
            {t.title}
            {t.customers && <> · <Link to="/admin/customers/$id" params={{ id: t.customers.id }} className="underline">{t.customers.name}</Link></>}
          </span>
          <span className={`shrink-0 tabular-nums ${!t.done && t.due_date < today() ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
            {new Date(`${t.due_date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
          </span>
          <Confirm title="Delete this follow-up?" detail={t.title} action="Delete" onConfirm={() => run(supabase.from("crm_tasks").delete().eq("id", t.id))}>
            <Button size="icon" variant="ghost" aria-label={`Delete: ${t.title}`}><Trash2 aria-hidden /></Button>
          </Confirm>
        </li>
      ))}
    </ul>
  );
}

export function AddTask({ customerId }: { customerId?: string }) {
  const qc = useQueryClient();
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const { error } = await supabase.from("crm_tasks").insert({
          title: String(f.get("title")).trim(), due_date: String(f.get("due")), customer_id: customerId ?? null,
        });
        if (error) { toast.error(error.message); return; }
        form.reset();
        qc.invalidateQueries({ queryKey: ["admin"] });
      }}
    >
      <Input name="title" required maxLength={200} aria-label="Follow-up" placeholder="e.g. Ask about the denim jacket…" className="min-w-52 flex-1" />
      <Input name="due" type="date" required defaultValue={today()} aria-label="Due date" className="w-40" />
      <Button>Add follow-up</Button>
    </form>
  );
}
