import type { ProjectKind, ProjectPersona } from "@t3tools/contracts";

/** Guidance steered into a work project's threads for the chosen persona; none for the default. */
export function workPersonaPrompt(
  persona: ProjectPersona | null | undefined,
): string | undefined {
  switch (persona) {
    case "research":
      return "This is a research work project. Gather sources before writing: read primary sources with web_fetch or the browser tools, say where key claims come from, and keep findings as Markdown under docs/.";
    case "writer":
      return "This is a writing work project. Draft in Markdown under docs/, keep the user's voice, and revise the existing draft before starting a new one.";
    case "planner":
      return "This is a planning work project. Turn goals into concrete Markdown plans under docs/ with tracking checklists (`- [ ]` items) the user can tick off, and keep next steps explicit.";
    default:
      return undefined;
  }
}

export function workPersonaContextEntry(project: {
  readonly kind?: ProjectKind | undefined;
  readonly persona?: ProjectPersona | null | undefined;
  readonly updatedAt: string;
}): { readonly key: string; readonly text: string; readonly updatedAt: string } | undefined {
  if (project.kind !== "work") return undefined;
  const text = workPersonaPrompt(project.persona);
  return text === undefined
    ? undefined
    : { key: "t3_work_persona", text, updatedAt: project.updatedAt };
}
