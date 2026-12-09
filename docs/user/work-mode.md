# Work projects

A work project is a T3 Code project for documents and research instead of code. It points to a plain folder — no Git repository is created or required — so an agent can read, write, and organize files there without branches, worktrees, or pull requests getting in the way.

## Create a work project

Start a new project from the command palette or the sidebar, then choose **Work project** instead of **Code project** and give it a name. T3 Code creates the folder on the selected environment, ready for threads to work in.

On mobile, pick **Work project** in the project-type choice when adding a project.

A project's type is fixed when it is created. To work in Git instead, create a code project for that folder; to go back to plain files, create a work project.

## What is different

- **No Git setup.** The folder is plain files. Nothing is initialized, committed, or branched.
- **No branch or worktree choices.** Threads run directly in the project folder, so there is no checkout or worktree to pick.
- **No diff or pull-request surface.** Instead of changes, work threads get a **Workspace files** panel that lists the folder and previews files (such as Markdown documents) read-only.
- **Marked in the sidebar.** Work projects carry a **Work** badge so they are easy to tell apart from code projects.

## When to use one

Work projects suit open-ended work that lives in files rather than a repository:

- Research and reading: gather sources, notes, and summaries in one folder.
- Documents: drafts, briefs, and reports the agent writes and revises with you.
- Planning: outlines, decision records, and task lists kept as plain Markdown.
