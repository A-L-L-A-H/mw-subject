/**
 * Minimal checklist support for `docs/tasks.md`: lines like `- [ ] buy milk` /
 * `- [x] ship it`. Everything else in the file is preserved verbatim.
 */

export interface TaskItem {
  readonly text: string;
  readonly done: boolean;
}

const TASK_LINE = /^(\s*[-*]\s+\[)([ xX])(\]\s+)(.*)$/u;

export function parseTasks(markdown: string): ReadonlyArray<TaskItem> {
  const items: TaskItem[] = [];
  for (const line of markdown.split("\n")) {
    const match = TASK_LINE.exec(line);
    if (match !== null) {
      items.push({ text: match[4] ?? "", done: match[2] !== " " });
    }
  }
  return items;
}

/**
 * Returns the markdown with the `index`-th task's checkbox set to `done`.
 * Toggling twice restores the original text; non-task lines are untouched.
 */
export function setTaskDone(markdown: string, index: number, done: boolean): string {
  let taskIndex = -1;
  return markdown
    .split("\n")
    .map((line) => {
      const match = TASK_LINE.exec(line);
      if (match === null) return line;
      taskIndex += 1;
      if (taskIndex !== index) return line;
      return `${match[1] ?? ""}${done ? "x" : " "}${match[3] ?? ""}${match[4] ?? ""}`;
    })
    .join("\n");
}
