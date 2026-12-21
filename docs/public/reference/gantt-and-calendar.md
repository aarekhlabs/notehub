# Gantt and Calendar

Both need Settings > Features > **Project management** (the Calendar itself is always there; spans and the Gantt row need the feature).

## How the Gantt chart is built

1. You pick a **root** list or folder.
2. Every list or folder under the root, at any depth, becomes a **phase**: a group row with a summary bar. The summary runs from the earliest start to the latest due date inside it and shows the average progress.
3. Tasks in a list become bars under their phase, sorted by start date.
4. Sibling phases are sorted by when they start, then by name.

## What gets a bar

| Task | In the chart |
| --- | --- |
| Start and due date | bar from start to due |
| One date only | one-day bar |
| No dates | listed under the chart as unscheduled |
| Repeating | left out and counted |
| Completed | hidden unless **Show completed** is on |
| In a shortcut list | drawn once, under the original list |

Lists with nothing to draw do not appear.

## Editing

Drag a bar to move it, or an edge to resize it. This changes the start and due dates. Click a bar to edit the task in the side panel. Click a phase to fold it, or open its list. Blocked by links are drawn as arrows. Zoom: Day, Week, Month.

## Calendar

The calendar has month, week and day views. Items carry dates, not times, so there is no hour grid: Week is seven tall day columns showing every item, and Day is a list grouped as Overdue (today only), Due, In progress, Milestones and Changed. Tasks with both dates are bars across the days; tasks with only a due date are single-day events. Notes sit on the day they were last updated, and whiteboards on the day they were last changed. Choose which types show in Settings > Calendar. When a month day has more events than fit, open its overflow popover to see the rest. Click an event to open it, or use a task checkbox or context menu to change completion.

## Export to Excel

**Export to Excel** on the Gantt page writes a styled `.xlsx` with three sheets: Plan (one row per phase and task), Gantt (one column per week, starting Monday) and Unscheduled. Dates, phase rows and task bars are formatted, and the header row stays frozen while scrolling. It follows Show completed. Repeating tasks are left out.

## Not supported

Sub-tasks, working days and holidays, baselines, critical path, resource levelling, and automatic rescheduling when a blocker moves.

## Best practices

- Folder = portfolio, list = project, nested list = phase. Do not put the project name in every phase name.
- Date every task you want to see. Use **Add a sample project plan** in Settings > Features to see a complete example.
- Set dependencies with Blocked by so the arrows show the order; the app warns when a blocker is due later.
- Keep one root per plan and change the root to look at another project.

## Common mistakes

- Expecting a repeating task or a task with no dates to show as a bar.
- Expecting a task directly in a folder to appear. Tasks live in lists.
- Moving a bar and expecting the blocked tasks to move with it.
