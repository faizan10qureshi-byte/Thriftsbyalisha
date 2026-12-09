import { createFileRoute } from "@tanstack/react-router";
import { AddTask, TaskRows } from "@/components/admin/TaskList";
import { PageHead } from "@/components/admin/ui";
import { HangerLoader } from "@/components/site/bits";
import { today, useTasks } from "@/lib/crm-data";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/_authenticated/admin/tasks")({
  head: () => pageHead("Follow-ups", "Who to get back to, and when.", true),
  component: Tasks,
});

function Tasks() {
  const tasks = useTasks();
  if (tasks.isLoading) return <HangerLoader />;
  if (tasks.isError) return <p role="alert">Follow-ups could not load.</p>;
  const all = tasks.data ?? [];
  const open = all.filter((t) => !t.done);
  const now = today();
  const groups = [
    { title: "Overdue", rows: open.filter((t) => t.due_date < now) },
    { title: "Today", rows: open.filter((t) => t.due_date === now) },
    { title: "Coming up", rows: open.filter((t) => t.due_date > now) },
    { title: "Recently done", rows: all.filter((t) => t.done).slice(-10).reverse() },
  ];
  return (
    <div className="max-w-3xl">
      <PageHead title="Follow-ups" sub="Add one here, or from a customer's page." />
      <AddTask />
      {groups.map((g) => g.rows.length > 0 && (
        <section key={g.title} className="mt-8">
          <h2 className="text-2xl font-semibold">{g.title} <span className="text-base text-muted-foreground">({g.rows.length})</span></h2>
          <TaskRows tasks={g.rows} />
        </section>
      ))}
      {!open.length && <p className="mt-8 text-muted-foreground">Nothing waiting on you.</p>}
    </div>
  );
}
