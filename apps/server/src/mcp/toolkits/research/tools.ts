import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as WebFetchService from "../../../research/WebFetchService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const WebFetchTool = Tool.make("web_fetch", {
  description:
    "Fetch a public web page by URL and return its readable text, with scripts and markup stripped. Use for research: read an article, docs page, or announcement you found or the user linked. For pages that need JavaScript, login, or clicks, use the preview_* browser tools instead. Private or loopback addresses are refused.",
  parameters: Schema.Struct({
    url: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096)).annotate({
      description: "Absolute http(s) URL.",
    }),
    maxChars: Schema.optional(
      Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50_000 })).annotate({
        description: "Maximum characters of text to return. Default 20000.",
      }),
    ),
  }),
  success: Schema.Struct({
    url: Schema.String,
    title: Schema.optional(Schema.String),
    text: Schema.String,
    truncated: Schema.Boolean,
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [McpInvocationContext.McpInvocationContext, WebFetchService.WebFetchService],
})
  .annotate(Tool.Title, "Fetch web page")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const ResearchToolkit = Toolkit.make(WebFetchTool);
