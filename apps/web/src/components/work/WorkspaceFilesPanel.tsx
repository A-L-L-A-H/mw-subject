import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ProjectEntry } from "@t3tools/contracts";
import { ChevronDownIcon, ChevronRightIcon, FileIcon, FolderIcon } from "lucide-react";
import { msg, T } from "gt-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { cn } from "~/lib/utils";

function entryName(path: string): string {
  const trimmed = path.replace(/\/+$/u, "");
  const slash = trimmed.lastIndexOf("/");
  return slash === -1 ? trimmed : trimmed.slice(slash + 1);
}

/**
 * Lists a work project's plain folder and previews files read-only. Work artifacts
 * are files here, so this panel replaces the diff surface for work threads.
 */
export function WorkspaceFilesPanel({
  environmentId,
  cwd,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}) {
  const [listings, setListings] = useState<ReadonlyMap<string, ReadonlyArray<ProjectEntry>>>(
    () => new Map(),
  );
  const [listError, setListError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [openDirectories, setOpenDirectories] = useState<ReadonlySet<string>>(
    () => new Set([""]),
  );
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [contents, setContents] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const readSerial = useRef(0);
  const loadSerial = useRef(0);

  const loadDirectory = useCallback(
    async (directoryPath: string) => {
      const serial = ++loadSerial.current;
      if (directoryPath === "") setIsLoading(true);
      const result = await executeAtomQuery(
        appAtomRegistry,
        projectEnvironment.listEntries({ environmentId, input: { cwd, directoryPath } }),
        { reportFailure: false, reportDefect: false },
      );
      if (loadSerial.current !== serial) return;
      if (directoryPath === "") setIsLoading(false);
      if (!result || result._tag === "Failure") {
        setListError(thrownErrorMessage(result?.cause, m) ?? m(msg("Could not list files.")));
        return;
      }
      setListError(null);
      setListings((previous) => new Map(previous).set(directoryPath, result.value.entries));
    },
    [cwd, environmentId],
  );

  useEffect(() => {
    void loadDirectory("");
  }, [loadDirectory]);

  const openFile = async (relativePath: string) => {
    const serial = ++readSerial.current;
    setSelectedPath(relativePath);
    setContents(null);
    setReadError(null);
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.readFile({
        environmentId,
        input: { cwd, relativePath, allowMissing: true },
      }),
      { reportFailure: false, reportDefect: false },
    );
    if (readSerial.current !== serial) return;
    if (!result || result._tag === "Failure") {
      setReadError(thrownErrorMessage(result?.cause, m) ?? m(msg("Could not read this file.")));
      return;
    }
    setContents(result.value.contents);
  };

  const toggleDirectory = (path: string) => {
    const next = new Set(openDirectories);
    if (next.has(path)) {
      next.delete(path);
    } else {
      next.add(path);
      if (!listings.has(path)) void loadDirectory(path);
    }
    setOpenDirectories(next);
  };

  const renderEntries = (directoryPath: string, depth: number): React.ReactNode => {
    const entries = listings.get(directoryPath);
    if (entries === undefined) {
      return (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          <T>Loading files...</T>
        </p>
      );
    }
    if (entries.length === 0) {
      return (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          <T>This folder is empty.</T>
        </p>
      );
    }
    return (
      <ul className="space-y-px">
        {entries.map((entry: ProjectEntry) => {
          const isDirectory = entry.kind === "directory";
          const isOpen = isDirectory && openDirectories.has(entry.path);
          return (
            <li key={entry.path}>
              <button
                type="button"
                onClick={() => {
                  if (isDirectory) toggleDirectory(entry.path);
                  else void openFile(entry.path);
                }}
                className={cn(
                  "flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm hover:bg-accent",
                  !isDirectory && selectedPath === entry.path && "bg-accent",
                )}
                style={{ paddingLeft: `${6 + depth * 14}px` }}
              >
                {isDirectory ? (
                  isOpen ? (
                    <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" />
                  ) : (
                    <ChevronRightIcon aria-hidden className="size-3.5 shrink-0" />
                  )
                ) : (
                  <span className="size-3.5 shrink-0" />
                )}
                {isDirectory ? (
                  <FolderIcon aria-hidden className="size-4 shrink-0" />
                ) : (
                  <FileIcon aria-hidden className="size-4 shrink-0" />
                )}
                <span className="min-w-0 truncate">{entryName(entry.path)}</span>
              </button>
              {isDirectory && isOpen ? renderEntries(entry.path, depth + 1) : null}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {listError ? (
          <p role="alert" className="px-2 py-1 text-xs text-destructive">
            {listError}
          </p>
        ) : isLoading && listings.get("") === undefined ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            <T>Loading files...</T>
          </p>
        ) : (
          renderEntries("", 0)
        )}
      </div>
      <div className="max-h-[45%] min-h-0 overflow-auto border-t border-border p-2">
        {selectedPath === null ? (
          <p className="px-1 py-1 text-xs text-muted-foreground">
            <T>Select a file to read it here.</T>
          </p>
        ) : readError ? (
          <p role="alert" className="px-1 py-1 text-xs text-destructive">
            {readError}
          </p>
        ) : contents === null ? (
          <p className="px-1 py-1 text-xs text-muted-foreground">
            <T>Loading file...</T>
          </p>
        ) : (
          <>
            <p className="px-1 pb-1 font-mono text-xs text-muted-foreground">{selectedPath}</p>
            <pre className="whitespace-pre-wrap break-words px-1 text-xs">{contents}</pre>
          </>
        )}
      </div>
    </div>
  );
}
