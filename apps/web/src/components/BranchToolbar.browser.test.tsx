import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { RegistryContext } from "@effect/atom-react";
import { expect, it } from "vite-plus/test";

import "~/index.css";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { render } from "../../test/render";
import { BranchToolbar } from "./BranchToolbar";

const ENVIRONMENT_ID = EnvironmentId.make("env-work-test");
const PROJECT_ID = ProjectId.make("project-work-test");
const THREAD_ID = ThreadId.make("thread-work-test");

it("hides Git and branch controls for a work project", async () => {
  await using screen = await render(
    <RegistryContext.Provider value={appAtomRegistry}>
      <BranchToolbar
        environmentId={ENVIRONMENT_ID}
        threadId={THREAD_ID}
        projectId={PROJECT_ID}
        worktreePath={null}
        isServerThread={false}
        showGitControls
        projectKind="work"
        onEnvModeChange={() => undefined}
        envMode="local"
        startFromOrigin={false}
        onStartFromOriginChange={() => undefined}
        envLocked={false}
        onUsePreviousWorktree={() => undefined}
        addTargets={[]}
        onAddToMachine={() => undefined}
      />
    </RegistryContext.Provider>,
  );

  // The workspace-mode picker (Current checkout / New worktree) must not render.
  await expect
    .poll(() => screen.container.textContent?.includes("New worktree") ?? false)
    .toBe(false);
  expect(screen.container.textContent?.includes("Current checkout") ?? false).toBe(false);
});
