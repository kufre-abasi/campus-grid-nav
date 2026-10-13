import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { backfillCampus, clearSpecCache } from "@/lib/auto-geocode";

type Job = {
  id: string;
  campusId: string;
  status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  phase: string;
  done: number;
  total: number;
  inserted: number;
  renumbered: number;
  attempts: number;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
};

const PHASE: Record<string, string> = {
  renumber: "Renumbering existing cells",
  insert: "Adding new cells",
  finalize: "Saving campus settings",
  done: "Done",
};

/** Background grid jobs with live progress, retry and cancel. */
export function GridJobsPanel({
  campusNames,
  refreshKey,
  onCompleted,
}: {
  campusNames: Record<string, string>;
  refreshKey: number;
  onCompleted?: () => void;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const seen = useRef<Record<string, string>>({});

  async function load() {
    const { data, error } = await supabase
      .from("grid_jobs")
      .select("id,campusId,status,phase,done,total,inserted,renumbered,attempts,error,createdAt,finishedAt")
      .order("createdAt", { ascending: false })
      .limit(10);
    if (error) return setErr(error.message);
    const list = (data ?? []) as Job[];
    for (const j of list) {
      const prev = seen.current[j.id];
      if (prev && prev !== "COMPLETED" && j.status === "COMPLETED") {
        clearSpecCache(j.campusId);
        backfillCampus(j.campusId).catch(() => undefined);
        onCompleted?.();
      }
      seen.current[j.id] = j.status;
    }
    setJobs(list);
  }

  useEffect(() => {
    load();
  }, [refreshKey]);

  const active = jobs.some((j) => j.status === "QUEUED" || j.status === "RUNNING");
  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [active]);

  async function act(fn: "retry_grid_job" | "cancel_grid_job", id: string) {
    setErr(null);
    const { error } = await supabase.rpc(fn, { p_job_id: id });
    if (error) setErr(error.message);
    await load();
  }

  if (!jobs.length) return null;
  return (
    <div className="rounded-lg border bg-card p-3 space-y-2">
      <h3 className="text-sm font-semibold">Grid update jobs</h3>
      <p className="text-xs text-muted-foreground">
        Large grid updates run in the background. You can leave this page; progress is saved as it goes.
      </p>
      {err && <p className="text-xs text-destructive">{err}</p>}
      {jobs.map((j) => {
        const pct = j.total ? Math.min(100, Math.round((j.done / j.total) * 100)) : j.status === "COMPLETED" ? 100 : 0;
        return (
          <div key={j.id} className="rounded-md border p-2 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{campusNames[j.campusId] ?? "Campus"}</span>
              <span
                className={
                  j.status === "FAILED"
                    ? "text-destructive"
                    : j.status === "COMPLETED"
                      ? "text-primary"
                      : "text-muted-foreground"
                }
              >
                {j.status === "QUEUED" ? "Waiting" : j.status.charAt(0) + j.status.slice(1).toLowerCase()}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={pct}>
              <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
              <span>
                {j.status === "RUNNING" || j.status === "QUEUED" ? PHASE[j.phase] ?? j.phase : null} {pct}% ·{" "}
                {j.done.toLocaleString()} / {j.total.toLocaleString()} cells
              </span>
              <span>
                {j.inserted.toLocaleString()} added · {j.renumbered.toLocaleString()} renumbered
              </span>
            </div>
            {j.error && <p className="text-destructive">{j.error}</p>}
            {j.status === "FAILED" && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => act("retry_grid_job", j.id)}>
                  Retry
                </Button>
                {j.done === 0 && (
                  <Button size="sm" variant="outline" onClick={() => act("cancel_grid_job", j.id)}>
                    Cancel
                  </Button>
                )}
              </div>
            )}
            {j.status === "QUEUED" && j.done === 0 && (
              <Button size="sm" variant="outline" onClick={() => act("cancel_grid_job", j.id)}>
                Cancel
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
