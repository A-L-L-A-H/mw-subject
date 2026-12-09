import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { executeAtomQuery, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { FileTextIcon, PlusIcon } from "lucide-react";
import { msg, T } from "gt-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { m } from "~/i18n/messages";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { DocumentEditor } from "./DocumentEditor";

/** Display title for a document path: `docs/meeting-notes.md` -> "meeting notes". */
export function documentTitle(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/u, "");
  return name.replace(/[-_]+/gu, " ").trim() || name;
}

function isDocumentPath(path: string): boolean {
  return path.startsWith("docs/") && path.toLowerCase().endsWith(".md");
}

/** The `docs/` path for a new document name, or null when the name is not usable. */
export function newDocumentPath(name: string): string | null {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/\.md$/u, "")
    .replace(/[^a-z0-9-_]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return slug === "" ? null : `docs/${slug}.md`;
}

/**
 * Lists a work project's documents (`docs/*.md`) and edits the selected one.
 * Documents load again after a save or creation so agent edits show up.
 */
export function DocumentsPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}) {
  const [documents, setDocuments] = useState<ReadonlyArray<string> | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const loadSerial = useRef(0);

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

  const createDocument = async () => {
    const path = newDocumentPath(newName);
    if (path === null || (documents?.includes(path) ?? false)) {
      setCreateError(
        path !== null && (documents?.includes(path) ?? false)
          ? m(msg("A document with that name already exists."))
          : m(msg("Give the document a name using letters, numbers, dashes, or underscores.")),
      );
      return;
    }
    setCreateError(null);
    const result = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.writeFile,
      {
        environmentId: props.environmentId,
        input: { cwd: props.cwd, relativePath: path, contents: `# ${documentTitle(path)}\n` },
      },
      { reportFailure: false },
    );
    if (result._tag === "Failure") {
      setCreateError(thrownErrorMessage(result.cause, m) ?? m(msg("Could not create the document.")));
      return;
    }
    setCreating(false);
    setNewName("");
    setSelectedPath(path);
    void loadDocuments();
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between px-3 pt-2 pb-1">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <T>Documents</T>
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setCreating((current) => !current);
            setCreateError(null);
          }}
        >
          <PlusIcon aria-hidden className="size-3.5" />
          <T>New document</T>
        </Button>
      </div>
      {creating ? (
        <form
          className="space-y-1 px-3 pb-2"
          onSubmit={(event) => {
            event.preventDefault();
            void createDocument();
          }}
        >
          <div className="flex gap-1.5">
            <Input
              aria-label={m(msg("Document name"))}
              placeholder={m(msg("meeting-notes"))}
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              className="h-7 text-sm"
            />
            <Button type="submit" size="sm">
              <T>Create</T>
            </Button>
          </div>
          {createError ? (
            <p role="alert" className="text-xs text-destructive">
              {createError}
            </p>
          ) : null}
        </form>
      ) : null}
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
            <T>No documents yet. Use New document above, or ask the agent to write one in docs/.</T>
          </p>
        ) : (
          <ul className="space-y-px">
            {documents.map((path) => (
              <li key={path}>
                <button
                  type="button"
                  onClick={() => setSelectedPath(path)}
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
      {selectedPath !== null ? (
        <DocumentEditor
          environmentId={props.environmentId}
          cwd={props.cwd}
          path={selectedPath}
          onSaved={() => void loadDocuments()}
          onClose={() => setSelectedPath(null)}
        />
      ) : null}
    </div>
  );
}
