import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { FileTextIcon } from "lucide-react";
import { msg, T } from "gt-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { cn } from "~/lib/utils";

/** Display title for a document path: `docs/meeting-notes.md` -> "meeting notes". */
export function documentTitle(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/u, "");
  return name.replace(/[-_]+/gu, " ").trim() || name;
}

function isDocumentPath(path: string): boolean {
  return path.startsWith("docs/") && path.toLowerCase().endsWith(".md");
}

/**
 * Lists a work project's documents (`docs/*.md`) for the work right panel.
 * Selecting a document reports it via `onOpenDocument` and highlights the row;
 * the editor itself is rendered by the parent surface.
 */
export function DocumentsPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly selectedPath?: string | null;
  readonly onOpenDocument?: (path: string) => void;
  readonly onCloseDocument?: () => void;
  readonly children?: React.ReactNode;
}) {
  const [documents, setDocuments] = useState<ReadonlyArray<string> | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [internalSelectedPath, setInternalSelectedPath] = useState<string | null>(null);
  const loadSerial = useRef(0);

  const selectedPath = props.selectedPath !== undefined ? props.selectedPath : internalSelectedPath;

  const loadDocuments = useCallback(async () => {
    const serial = ++loadSerial.current;
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.searchEntries({
        environmentId: props.environmentId,
        input: { cwd: props.cwd, query: "", limit: 200, kind: "file" },
      }),
      { reportFailure: false, reportDefect: false },
    );
    if (loadSerial.current !== serial) return;
    if (!result || result._tag === "Failure") {
      setListError(thrownErrorMessage(result?.cause, m) ?? m(msg("Could not list documents.")));
      return;
    }
    setListError(null);
    setDocuments(
      result.value.entries.map((entry) => entry.path).filter(isDocumentPath).toSorted(),
    );
  }, [props.cwd, props.environmentId]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const openDocument = (path: string) => {
    if (props.selectedPath === undefined) setInternalSelectedPath(path);
    props.onOpenDocument?.(path);
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between px-3 pt-2 pb-1">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <T>Documents</T>
        </span>
        {selectedPath !== null && props.onCloseDocument !== undefined ? (
          <button
            type="button"
            onClick={props.onCloseDocument}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            <T>Close</T>
          </button>
        ) : null}
      </div>
      <div className="max-h-56 min-h-0 overflow-auto px-2 pb-2">
        {listError ? (
          <p role="alert" className="px-1 py-1 text-xs text-destructive">
            {listError}
          </p>
        ) : documents === null ? (
          <p className="px-1 py-1 text-xs text-muted-foreground">
            <T>Loading documents...</T>
          </p>
        ) : documents.length === 0 ? (
          <p className="px-1 py-1 text-xs text-muted-foreground">
            <T>No documents yet. Ask the agent to write one in docs/, or create one below.</T>
          </p>
        ) : (
          <ul className="space-y-px">
            {documents.map((path) => (
              <li key={path}>
                <button
                  type="button"
                  onClick={() => openDocument(path)}
                  className={cn(
                    "flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm hover:bg-accent",
                    selectedPath === path && "bg-accent",
                  )}
                >
                  <FileTextIcon aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{documentTitle(path)}</span>
                  <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
                    {path}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {props.children}
    </div>
  );
}
