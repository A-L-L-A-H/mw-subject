import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS work_artifact_snapshots (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL REFERENCES projection_projects(project_id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL,
      path TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    ) WITHOUT ROWID
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS work_artifact_snapshots_project_path_created_idx
    ON work_artifact_snapshots(project_id, path, created_at)
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS work_artifact_snapshots_project_created_idx
    ON work_artifact_snapshots(project_id, created_at)
  `;
});
