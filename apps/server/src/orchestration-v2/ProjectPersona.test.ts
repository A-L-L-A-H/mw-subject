import { describe, expect, it } from "vite-plus/test";

import { workPersonaContextEntry, workPersonaPrompt } from "./ProjectPersona.ts";

describe("workPersonaPrompt", () => {
  it("returns guidance for research, writer, and planner personas", () => {
    expect(workPersonaPrompt("research")).toContain("research work project");
    expect(workPersonaPrompt("research")).toContain("web_fetch");
    expect(workPersonaPrompt("writer")).toContain("writing work project");
    expect(workPersonaPrompt("writer")).toContain("docs/");
    expect(workPersonaPrompt("planner")).toContain("planning work project");
    expect(workPersonaPrompt("planner")).toContain("- [ ]");
  });

  it("returns nothing for the default persona", () => {
    expect(workPersonaPrompt("default")).toBeUndefined();
    expect(workPersonaPrompt(null)).toBeUndefined();
    expect(workPersonaPrompt(undefined)).toBeUndefined();
  });
});

describe("workPersonaContextEntry", () => {
  const updatedAt = "2026-12-10T00:00:00.000Z";

  it("builds a context entry only for work projects with a persona", () => {
    expect(
      workPersonaContextEntry({ kind: "work", persona: "research", updatedAt }),
    ).toEqual({
      key: "t3_work_persona",
      text: workPersonaPrompt("research"),
      updatedAt,
    });
    expect(workPersonaContextEntry({ kind: "code", persona: "research", updatedAt })).toBeUndefined();
    expect(workPersonaContextEntry({ kind: "work", persona: "default", updatedAt })).toBeUndefined();
    expect(workPersonaContextEntry({ kind: "work", persona: null, updatedAt })).toBeUndefined();
  });
});
