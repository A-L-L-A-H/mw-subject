import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { executeAtomQuery, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, WorkArtifactSnapshot } from "@t3tools/contracts";
import { HistoryIcon } from "lucide-react";
import { msg, T } from "gt-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { Button } from "../ui/button";

function formatSnapshotTime(createdAt: string): string {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? createdAt : date.toLocaleString();
}

/**
 * Snapshot history for one work document. Restoring asks for confirmation,
 * then writes the snapshot contents back through the normal file write.
 */
export function DocumentHistory(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly path: string;
  readonly onRestored?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [snapshots, setSnapshots] = useState<ReadonlyArray<WorkArtifactSnapshot> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const loadSerial = useRef(0);

  const loadSnapshots = useCallback(async () => {
    const serial = ++loadSerial.current;
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.listWorkArtifactSnapshots({
        environmentId: props.environmentId,
        input: { cwd: props.cwd, path: props.path, limit: 20 },
      }),
      { reportFailure: false, reportDefect: false },
    );
    if (loadSerial.current !== serial) return;
    if (!result || result._tag === "Failure") {
      setError(
        thrownErrorMessage(result?.cause, m) ?? m(msg("Could not list document history.")),
      );
      return;
    }
    setError(null);
    setSnapshots(result.value.snapshots);
  }, [props.cwd, props.environmentId, props.path]);

  useEffect(() => {
    if (open) void loadSnapshots();
  }, [loadSnapshots, open]);

  const restore = async (snapshotId: string) => {
    setRestoringId(snapshotId);
    setError(null);
    const fetched = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.getWorkArtifactSnapshot({
        environmentId: props.environmentId,
        input: { snapshotId },
      }),
      { reportFailure: false, reportDefect: false },
    );
    if (!fetched || fetched._tag === "Failure") {
      setRestoringId(null);
      setError(
        thrownErrorMessage(fetched?.cause, m) ?? m(msg("Could not read this snapshot.")),
      );
      return;
    }
    const contents = fetched.value.contents;
    if (contents === null) {
      setRestoringId(null);
      setError(m(msg("This snapshot is no longer available.")));
      return;
    }
    const written = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.writeFile,
      {
        environmentId: props.environmentId,
        input: { cwd: props.cwd, relativePath: props.path, contents },
      },
      { reportFailure: false },
    );
    setRestoringId(null);
    if (written._tag === "Failure") {
      setError(thrownErrorMessage(written.cause, m) ?? m(msg("Could not restore this document.")));
      return;
    }
    setPendingId(null);
    props.onRestored?.();
    void loadSnapshots();
  };

  return (
    <div className="border-t border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-1.5 px-3 py-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase hover:text-foreground"
      >
        <HistoryIcon aria-hidden className="size-3.5" />
        <T>History</T>
      </button>
      {open ? (
        <div className="px-3 pb-2">
          {error ? (
            <p role="alert" className="py-1 text-xs text-destructive">
              {error}
            </p>
          ) : snapshots === null ? (
            <p className="py-1 text-xs text-muted-foreground">
              <T>Loading history...</T>
            </p>
          ) : snapshots.length === 0 ? (
            <p className="py-1 text-xs text-muted-foreground">
              <T>No snapshots yet. A snapshot is saved after each agent turn on this document.</T>
            </p>
          ) : (
            <ul className="space-y-1">
              {snapshots.map((snapshot) => (
                <li key={snapshot.id} className="text-sm">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {formatSnapshotTime(snapshot.createdAt)}
                    </span>
                    {pendingId === snapshot.id ? null : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={restoringId !== null}
                        onClick={() => setPendingId(snapshot.id)}
                      >
                        <T>Restore</T>
                      </Button>
                    )}
                  </div>
                  {pendingId === snapshot.id ? (
                    <div className="flex items-center gap-1.5 py-1">
                      <span className="min-w-0 flex-1 text-xs">
                        <T>Replace the current contents with this version?</T>
                      </span>
                      <Button
                        size="sm"
                        disabled={restoringId !== null}
                        onClick={() => void restore(snapshot.id)}
                      >
                        {restoringId === snapshot.id ? <T>Restoring...</T> : <T>Confirm restore</T>}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={restoringId !== null}
                        onClick={() => setPendingId(null)}
                      >
                        <T>Cancel</T>
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
