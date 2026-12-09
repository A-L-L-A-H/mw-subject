import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as WorkArtifactSnapshots from "./WorkArtifactSnapshotService.ts";

const projectId = ProjectId.make("project:snapshot-test");
const threadId = ThreadId.make("thread:snapshot-test");

const layer = WorkArtifactSnapshots.layer.pipe(
  Layer.provideMerge(SqlitePersistence.layerMemory),
  Layer.provideMerge(NodeServices.layer),
  Layer.provideMerge(NodeCrypto.layer),
);

const at = (second: number) => `2026-12-10T00:00:${String(second).padStart(2, "0")}.000Z`;

const setup = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const workspaceRoot = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-snapshots-" });
  yield* sql`
    INSERT INTO projection_projects (
      project_id, title, has_custom_title, workspace_root, kind,
      default_model_selection_json, default_thread_env_mode, auto_pull,
      favicon_path, project_icon_json, scripts_json, tracked_folders_json,
      pinned_at, archived_at, created_at, updated_at, deleted_at
    ) VALUES (
      ${projectId}, 'Work', 0, ${workspaceRoot}, 'work',
      NULL, NULL, 0, NULL, NULL, '[]', '[]',
      NULL, NULL, ${at(0)}, ${at(0)}, NULL
    )
  `;
  const writeDocument = (relativePath: string, contents: string) =>
    Effect.gen(function* () {
      const target = path.join(workspaceRoot, relativePath);
      yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
      yield* fileSystem.writeFileString(target, contents);
    });
  return { workspaceRoot, writeDocument };
});

it.effect("capture stores document contents; list and get return them newest first", () =>
  Effect.gen(function* () {
    const { workspaceRoot, writeDocument } = yield* setup;
    const snapshots = yield* WorkArtifactSnapshots.WorkArtifactSnapshotService;
    yield* writeDocument("docs/plan.md", "# v1\n");
    yield* writeDocument("docs/nested/notes.md", "notes\n");
    yield* writeDocument("README.md", "not a snapshot\n");

    const stored = yield* snapshots.capture({ projectId, threadId, workspaceRoot, createdAt: at(1) });
    expect(stored).toBe(2);

    const firstList = yield* snapshots.listByPath({ projectId, path: "docs/plan.md" });
    expect(firstList).toHaveLength(1);
    expect(firstList[0]?.path).toBe("docs/plan.md");
    expect(yield* snapshots.getContent(firstList[0]?.id ?? "")).toBe("# v1\n");

    yield* writeDocument("docs/plan.md", "# v2\n");
    yield* snapshots.capture({ projectId, threadId, workspaceRoot, createdAt: at(2) });

    const secondList = yield* snapshots.listByPath({ projectId, path: "docs/plan.md" });
    expect(secondList).toHaveLength(2);
    expect(yield* snapshots.getContent(secondList[0]?.id ?? "")).toBe("# v2\n");
    expect(yield* snapshots.getContent(secondList[1]?.id ?? "")).toBe("# v1\n");
    expect(yield* snapshots.getContent("missing")).toBeNull();
  }).pipe(Effect.provide(layer)),
);

it.effect("capture prunes a project to the newest 50 snapshots", () =>
  Effect.gen(function* () {
    const { workspaceRoot, writeDocument } = yield* setup;
    const snapshots = yield* WorkArtifactSnapshots.WorkArtifactSnapshotService;
    for (let index = 1; index <= 55; index += 1) {
      yield* writeDocument("docs/plan.md", `# v${index}\n`);
      yield* snapshots.capture({
        projectId,
        threadId,
        workspaceRoot,
        createdAt: `2026-12-10T00:${String(index).padStart(2, "0")}:00.000Z`,
      });
    }
    const list = yield* snapshots.listByPath({ projectId, path: "docs/plan.md", limit: 100 });
    expect(list).toHaveLength(50);
    expect(yield* snapshots.getContent(list[0]?.id ?? "")).toBe("# v55\n");
    expect(yield* snapshots.getContent(list[list.length - 1]?.id ?? "")).toBe("# v6\n");
  }).pipe(Effect.provide(layer)),
);

it.effect("migration 135 creates the work_artifact_snapshots table", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const columns = yield* sql<{ readonly name: string }>`
      PRAGMA table_info(work_artifact_snapshots)
    `;
    expect(columns.map((column) => column.name)).toEqual([
      "id",
      "project_id",
      "thread_id",
      "path",
      "content",
      "created_at",
    ]);
  }).pipe(Effect.provide(layer)),
);
