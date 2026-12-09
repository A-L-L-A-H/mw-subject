import { EnvironmentId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { act, render } from "../../../test/render";

const store = vi.hoisted(() => ({
  files: new Map<string, string>(),
}));

vi.mock("~/state/projects", () => ({
  projectEnvironment: {
    readFile: (arg: unknown) => ({ __kind: "readFile", arg }),
    writeFile: { __kind: "writeFile" },
    listWorkArtifactSnapshots: (arg: unknown) => ({ __kind: "listSnapshots", arg }),
    getWorkArtifactSnapshot: (arg: unknown) => ({ __kind: "getSnapshot", arg }),
  },
}));

vi.mock("@t3tools/client-runtime/state/runtime", async (original) => {
  const actual = (await original()) as Record<string, unknown>;
  type FakeAtom = { readonly __kind: string; readonly arg: { readonly input: never } };
  const success = (value: unknown) => ({ _tag: "Success" as const, value });
  return {
    ...actual,
    executeAtomQuery: async (_registry: unknown, atom: FakeAtom) => {
      const input = atom.arg.input as { readonly relativePath?: string; readonly snapshotId?: string };
      switch (atom.__kind) {
        case "readFile": {
          const relativePath = input.relativePath ?? "";
          return success({
            relativePath,
            contents: store.files.get(relativePath) ?? "",
            byteLength: (store.files.get(relativePath) ?? "").length,
            truncated: false,
          });
        }
        case "listSnapshots":
          return success({ snapshots: [] });
        case "getSnapshot":
          return success({ snapshotId: input.snapshotId ?? "", contents: null });
        default:
          return success({});
      }
    },
    runAtomCommand: async (
      _registry: unknown,
      command: { readonly __kind?: string },
      payload: { readonly input: { readonly relativePath: string; readonly contents: string } },
    ) => {
      if (command.__kind === "writeFile") {
        store.files.set(payload.input.relativePath, payload.input.contents);
        return success({ relativePath: payload.input.relativePath });
      }
      return success({});
    },
  };
});

import { DocumentEditor } from "./DocumentEditor";

const ENVIRONMENT_ID = EnvironmentId.make("env-doc-editor-test");

function setup(initial: string) {
  store.files.clear();
  store.files.set("docs/plan.md", initial);
}

function button(container: HTMLElement, label: string) {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === label,
  );
  expect(match, `button ${label}`).toBeDefined();
  return match!;
}

async function renderEditor(onSaved: () => void) {
  return render(
    <DocumentEditor
      environmentId={ENVIRONMENT_ID}
      cwd="/work"
      path="docs/plan.md"
      onSaved={onSaved}
    />,
  );
}

it("opens a document, edits it, and saves through writeFile", async () => {
  setup("# Plan\n");
  const onSaved = vi.fn(() => undefined);
  await using screen = await renderEditor(onSaved);

  await expect
    .poll(() => screen.container.querySelector("textarea")?.value ?? null)
    .toBe("# Plan\n");

  const textarea = screen.container.querySelector("textarea")!;
  await userEvent.clear(textarea);
  await userEvent.type(textarea, "# Plan v2");
  await act(async () => {
    button(screen.container, "Save").click();
  });

  await expect.poll(() => store.files.get("docs/plan.md") ?? null).toBe("# Plan v2");
  expect(onSaved).toHaveBeenCalledTimes(1);
  expect(screen.container.textContent).not.toContain("changed since you opened it");
});

it("asks for confirmation before overwriting a file that changed on disk", async () => {
  setup("# v1\n");
  await using screen = await renderEditor(() => undefined);

  await expect
    .poll(() => screen.container.querySelector("textarea")?.value ?? null)
    .toBe("# v1\n");

  const textarea = screen.container.querySelector("textarea")!;
  await userEvent.clear(textarea);
  await userEvent.type(textarea, "# mine");
  // The agent rewrites the file after the editor opened it.
  store.files.set("docs/plan.md", "# agent edit\n");

  await act(async () => {
    button(screen.container, "Save").click();
  });

  await expect
    .poll(() => screen.container.textContent?.includes("changed since you opened it") ?? false)
    .toBe(true);
  expect(store.files.get("docs/plan.md")).toBe("# agent edit\n");

  await act(async () => {
    button(screen.container, "Overwrite").click();
  });
  await expect.poll(() => store.files.get("docs/plan.md") ?? null).toBe("# mine");
});
