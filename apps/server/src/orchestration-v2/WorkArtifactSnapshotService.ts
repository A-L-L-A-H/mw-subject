import { ProjectId, ThreadId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

export class WorkArtifactSnapshotError extends Schema.TaggedError<WorkArtifactSnapshotError>()(
  "WorkArtifactSnapshotError",
  {
    operation: Schema.Literals([
      "read-documents",
      "store-snapshots",
      "prune-snapshots",
      "list-snapshots",
    ]),
    cause: Schema.Defect(),
  },
) {}

export interface WorkArtifactSnapshotSummary {
  readonly id: string;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
  readonly path: string;
  readonly createdAt: string;
}

const MAX_SNAPSHOTS_PER_PROJECT = 50;
const MAX_DOCUMENT_BYTES = 512 * 1024;
const MAX_WALK_DEPTH = 4;

export class WorkArtifactSnapshotService extends Context.Service<
  WorkArtifactSnapshotService,
  {
    /**
     * Stores the current contents of the work project's `docs/*.md` files as
     * snapshots for this turn, then prunes the project to the newest
     * {@link MAX_SNAPSHOTS_PER_PROJECT} snapshots. Returns how many were stored.
     */
    readonly capture: (input: {
      readonly projectId: ProjectId;
      readonly threadId: ThreadId;
      readonly workspaceRoot: string;
      readonly createdAt: string;
    }) => Effect.Effect<number, WorkArtifactSnapshotError>;
    /** Newest-first snapshot summaries for one document path. */
    readonly listByPath: (input: {
      readonly projectId: ProjectId;
      readonly path: string;
      readonly limit?: number;
    }) => Effect.Effect<ReadonlyArray<WorkArtifactSnapshotSummary>, WorkArtifactSnapshotError>;
    /** The stored contents of one snapshot, or null when it does not exist. */
    readonly getContent: (
      snapshotId: string,
    ) => Effect.Effect<string | null, WorkArtifactSnapshotError>;
  }
>()("t3/orchestration-v2/WorkArtifactSnapshotService") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;
  const toPosix = (relativePath: string): string => relativePath.split(path.sep).join("/");

  const collectDocuments = Effect.fn("WorkArtifactSnapshotService.collectDocuments")(
    function* (docsDir: string) {
      const documents: Array<{ readonly relativePath: string; readonly contents: string }> = [];
      const walk = (directory: string, depth: number): Effect.Effect<void> =>
        Effect.gen(function* () {
          const names = yield* fileSystem.readDirectory(directory).pipe(
            Effect.orElseSucceed((): ReadonlyArray<string> => []),
          );
          for (const name of names.toSorted()) {
            if (name.startsWith(".")) continue;
            const fullPath = path.join(directory, name);
            const info = yield* fileSystem.stat(fullPath).pipe(Effect.option);
            if (info._tag === "None") continue;
            if (info.value.type === "Directory") {
              if (depth < MAX_WALK_DEPTH) yield* walk(fullPath, depth + 1);
              continue;
            }
            if (!name.toLowerCase().endsWith(".md")) continue;
            if ((info.value.size ?? 0) > MAX_DOCUMENT_BYTES) continue;
            const contents = yield* fileSystem.readFileString(fullPath).pipe(Effect.option);
            if (contents._tag === "None") continue;
            documents.push({
              relativePath: toPosix(path.relative(docsDir, fullPath)),
              contents: contents.value,
            });
          }
        });
      yield* walk(docsDir, 0);
      return documents;
    });

  const capture: WorkArtifactSnapshotService["Service"]["capture"] = Effect.fn(
    "WorkArtifactSnapshotService.capture",
  )(function* (input) {
    const docsDir = path.join(input.workspaceRoot, "docs");
    const documents = yield* collectDocuments(docsDir).pipe(
      Effect.mapError((cause) => new WorkArtifactSnapshotError({ operation: "read-documents", cause })),
    );
    if (documents.length === 0) return 0;
    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          for (const document of documents) {
            yield* sql`
              INSERT INTO work_artifact_snapshots (id, project_id, thread_id, path, content, created_at)
              VALUES (
                ${yield* random.uuidV4()},
                ${input.projectId},
                ${input.threadId},
                ${`docs/${document.relativePath}`},
                ${document.contents},
                ${input.createdAt}
              )
            `;
          }
          yield* sql`
            DELETE FROM work_artifact_snapshots
            WHERE project_id = ${input.projectId}
              AND id NOT IN (
                SELECT id FROM work_artifact_snapshots
                WHERE project_id = ${input.projectId}
                ORDER BY created_at DESC, path ASC, id ASC
                LIMIT ${MAX_SNAPSHOTS_PER_PROJECT}
              )
          `;
        }),
      )
      .pipe(
        Effect.mapError((cause) => new WorkArtifactSnapshotError({ operation: "store-snapshots", cause })),
      );
    return documents.length;
  });

  const listByPath: WorkArtifactSnapshotService["Service"]["listByPath"] = Effect.fn(
    "WorkArtifactSnapshotService.listByPath",
  )(function* (input) {
    const rows = yield* sql<{
      readonly id: string;
      readonly project_id: string;
      readonly thread_id: string;
      readonly path: string;
      readonly created_at: string;
    }>`
      SELECT id, project_id, thread_id, path, created_at
      FROM work_artifact_snapshots
      WHERE project_id = ${input.projectId} AND path = ${input.path}
      ORDER BY created_at DESC, id DESC
      LIMIT ${input.limit ?? 20}
    `.pipe(
      Effect.mapError((cause) => new WorkArtifactSnapshotError({ operation: "list-snapshots", cause })),
    );
    return rows.map((row) => ({
      id: row.id,
      projectId: ProjectId.make(row.project_id),
      threadId: ThreadId.make(row.thread_id),
      path: row.path,
      createdAt: row.created_at,
    }));
  });

  const getContent: WorkArtifactSnapshotService["Service"]["getContent"] = Effect.fn(
    "WorkArtifactSnapshotService.getContent",
  )(function* (snapshotId) {
    const rows = yield* sql<{ readonly content: string }>`
      SELECT content FROM work_artifact_snapshots WHERE id = ${snapshotId}
    `.pipe(
      Effect.mapError((cause) => new WorkArtifactSnapshotError({ operation: "list-snapshots", cause })),
    );
    return rows[0]?.content ?? null;
  });

  return WorkArtifactSnapshotService.of({ capture, listByPath, getContent });
});

export const layer = Layer.effect(WorkArtifactSnapshotService, make);
