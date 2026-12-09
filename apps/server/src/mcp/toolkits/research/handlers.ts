import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as WebFetchService from "../../../research/WebFetchService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { ResearchToolkit } from "./tools.ts";

const handlers = {
  web_fetch: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      const webFetch = yield* WebFetchService.WebFetchService;
      return yield* webFetch.fetchUrl({
        url: input.url,
        ...(input.maxChars === undefined ? {} : { maxChars: input.maxChars }),
      });
    }).pipe(
      Effect.mapError(
        (error) =>
          new OrchestratorMcpFailure({
            code:
              error.reason === "network" || error.reason === "timeout"
                ? "orchestration_error"
                : "invalid_request",
            message: error.message,
          }),
      ),
    ),
  ),
} satisfies McpToolAccess.Handlers<typeof ResearchToolkit.tools>;

export const layer = McpToolAccess.toLayer(ResearchToolkit, handlers);
