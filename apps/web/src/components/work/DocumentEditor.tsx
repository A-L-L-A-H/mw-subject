import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { executeAtomQuery, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { msg, T } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { Button } from "../ui/button";
import { DocumentHistory } from "./DocumentHistory";
import { parseTasks, setTaskDone } from "./tasks.md";

/**
 * Markdown editor for one work document. Saving re-reads the file first: if it
 * changed on disk since it was opened (for example the agent edited it), the
 * user must confirm before overwriting.
 */
export function DocumentEditor(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly path: string;
  readonly onSaved?: () => void;
  readonly onClose?: () => void;
}) {
  const [contents, setContents] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const baseline = useRef("");
  const loadSerial = useRef(0);

  useEffect(() => {
    const serial = ++loadSerial.current;
    setContents(null);
    setDraft("");
    setConflict(null);
    setError(null);
    void (async () => {
      const result = await executeAtomQuery(
        appAtomRegistry,
        projectEnvironment.readFile({
          environmentId: props.environmentId,
          input: { cwd: props.cwd, relativePath: props.path, allowMissing: true },
        }),
        { reportFailure: false, reportDefect: false },
      );
      if (loadSerial.current !== serial) return;
      if (!result || result._tag === "Failure") {
        setError(thrownErrorMessage(result?.cause, m) ?? m(msg("Could not read this document.")));
        return;
      }
      baseline.current = result.value.contents;
      setDraft(result.value.contents);
      setContents(result.value.contents);
    })();
  }, [props.cwd, props.environmentId, props.path, reloadKey]);

  const isDirty = contents !== null && draft !== baseline.current;

  const write = async (text: string = draft) => {
    setSaving(true);
    setError(null);
    const result = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.writeFile,
      {
        environmentId: props.environmentId,
        input: { cwd: props.cwd, relativePath: props.path, contents: text },
      },
      { reportFailure: false },
    );
    setSaving(false);
    if (result._tag === "Failure") {
      setError(thrownErrorMessage(result.cause, m) ?? m(msg("Could not save this document.")));
      return;
    }
    baseline.current = text;
    setContents(text);
    setConflict(null);
    props.onSaved?.();
  };

  const save = async (text: string = draft) => {
    if (saving) return;
    // Re-read before writing so an edit made since opening is not silently lost.
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.readFile({
        environmentId: props.environmentId,
        input: { cwd: props.cwd, relativePath: props.path, allowMissing: true },
      }),
      { reportFailure: false, reportDefect: false },
    );
    if (!result || result._tag === "Failure") {
      setError(thrownErrorMessage(result?.cause, m) ?? m(msg("Could not read this document.")));
      return;
    }
    const onDisk = result.value.contents;
    if (onDisk !== baseline.current && onDisk !== text) {
      baseline.current = onDisk;
      setConflict(onDisk);
      return;
    }
    await write(text);
  };

  const isTasksDocument = props.path === "docs/tasks.md";
  const tasks = isTasksDocument && contents !== null ? parseTasks(draft) : null;

  const toggleTask = (index: number, done: boolean) => {
    const next = setTaskDone(draft, index, done);
    if (next === draft) return;
    setDraft(next);
    void save(next);
  };

  return (
    <div className="flex min-h-0 flex-col border-t border-border">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{props.path}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {props.onClose !== undefined ? (
            <Button size="sm" variant="ghost" onClick={props.onClose}>
              <T>Close</T>
            </Button>
          ) : null}
          <Button size="sm" disabled={!isDirty || saving} onClick={() => void save()}>
            {saving ? <T>Saving...</T> : <T>Save</T>}
          </Button>
        </span>
      </div>
      {error ? (
        <p role="alert" className="px-3 py-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {contents === null && error === null ? (
        <p className="px-3 py-2 text-xs text-muted-foreground">
          <T>Loading document...</T>
        </p>
      ) : (
        <>
          {tasks !== null && tasks.length > 0 ? (
            <ul className="space-y-1 px-3 py-2">
              {tasks.map((task, index) => (
                <li key={index} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={task.done}
                    disabled={saving}
                    onChange={(event) => toggleTask(index, event.target.checked)}
                    aria-label={task.text}
                  />
                  <span className={task.done ? "text-muted-foreground line-through" : undefined}>
                    {task.text}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <textarea
            aria-label={m(msg("Document contents"))}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={12}
            spellCheck={false}
            className="max-h-80 min-h-24 w-full resize-y bg-transparent px-3 py-2 font-mono text-sm outline-none"
          />
        </>
      )}
      {contents !== null ? (
        <DocumentHistory
          environmentId={props.environmentId}
          cwd={props.cwd}
          path={props.path}
          onRestored={() => setReloadKey((key) => key + 1)}
        />
      ) : null}
      {conflict !== null ? (
        <div role="alertdialog" aria-label={m(msg("This document changed on disk"))} className="space-y-2 border-t border-border px-3 py-2">
          <p className="text-xs text-destructive">
            <T>This document changed since you opened it. Saving will overwrite those changes.</T>
          </p>
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words border border-border p-2 text-xs">
            {conflict}
          </pre>
          <div className="flex gap-1.5">
            <Button size="sm" variant="destructive" disabled={saving} onClick={() => void write()}>
              <T>Overwrite</T>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConflict(null)}>
              <T>Keep editing</T>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
