import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { collectGuestDocuments } from "./GuestShareService.ts";
import { guestDocumentTitle } from "./guestView.ts";

const withWorkspace = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-guest-docs-" });
  yield* fileSystem.makeDirectory(path.join(root, "docs", "sub"), { recursive: true });
  yield* fileSystem.writeFileString(path.join(root, "docs", "plan.md"), "# The Plan\n\nDo it.\n");
  yield* fileSystem.writeFileString(
    path.join(root, "docs", "sub", "notes.md"),
    "Just notes, no heading.\n",
  );
  yield* fileSystem.writeFileString(path.join(root, "docs", ".hidden.md"), "# Secret\n");
  yield* fileSystem.writeFileString(path.join(root, "docs", "note.txt"), "# Not Markdown\n");
  yield* fileSystem.writeFileString(
    path.join(root, "docs", "big.md"),
    `# Big\n${"x".repeat(600 * 1024)}`,
  );
  return yield* collectGuestDocuments(root);
}).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.effect("collectGuestDocuments lists capped Markdown under docs with titles", () =>
  Effect.gen(function* () {
    const documents = yield* withWorkspace;
    assert.deepStrictEqual(
      documents.map((document) => ({ path: document.path, title: document.title })),
      [
        { path: "docs/plan.md", title: "The Plan" },
        { path: "docs/sub/notes.md", title: "notes" },
      ],
    );
    assert.include(documents[0]?.content ?? "", "Do it.");
  }),
);

it.effect("collectGuestDocuments returns nothing without a docs folder", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-guest-docs-empty-" });
    assert.deepStrictEqual(yield* collectGuestDocuments(path.join(root, "missing")), []);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("guestDocumentTitle prefers the first heading, then the file name", () =>
  Effect.succeed({
    heading: guestDocumentTitle("docs/a/b.md", "\n\n# Hello world ##\nbody"),
    plain: guestDocumentTitle("docs/readme.md", "no heading here"),
    later: guestDocumentTitle("docs/x.md", "intro\n# Later\n"),
  }).pipe(
    Effect.tap((titles) =>
      Effect.sync(() => {
        assert.strictEqual(titles.heading, "Hello world");
        assert.strictEqual(titles.plain, "readme");
        assert.strictEqual(titles.later, "x");
      }),
    ),
  ),
);
