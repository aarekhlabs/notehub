# Tasks and dependencies

## Fields on a task

Checkbox, due date, start date (Project management on), repeat, details (markdown), checklist, dependencies, people, tags, custom fields.

## Dates

- A task has a **due** date and, with Project management on, a **start** date. A start after the due date shows a warning, and the Gantt chart swaps them for drawing.
- A task with one date is a one-day bar in the Gantt chart.
- Overdue tasks are red in lists, the board and the calendar.

## Checklist

- Steps inside a task, up to 300 characters each. They are not tasks and do not appear in task lists.
- Ticking the last step does not complete the task.
- Progress (2/5) shows in lists, the board and the Gantt bar.
- Drag the handle, or Alt+Up and Alt+Down, to reorder. Deleting a step offers Undo.

## Dependencies

| Kind | Target can be | Meaning |
| --- | --- | --- |
| Blocked by | a task | cannot finish until the other task is done |
| Waiting for | a task | expects it first, but is not stopped |

**Refused:** a dependency on itself; a duplicate; a loop (A blocked by B while B depends on A); dependencies on anything other than tasks. Associate a task with meeting notes using Linked items, not a dependency.

**Behaviour:** a link is stored once and shown from both sides. A task with an open blocker shows Blocked, and one with an open waiting-for shows Waiting; both clear when the other task is done. Completing a blocked task asks first, or is refused if Settings > General > Completing a blocked task is **Not allowed**. A blocker due after the task it blocks gets a "due before it" warning. Dependencies are not copied to the next occurrence of a repeating task, and deleting a task removes its dependencies.

## Repeating tasks

- Daily, weekly (choose weekdays), monthly or yearly, every 1 to 99, ending never, on a date or after a number of times.
- A repeating task must have a due date (today is set if empty).
- Completing a task on or before its due date creates the next one from the **due date**, not the completion day.
- If the due date passes while the task is open, the next one is created automatically. After a long time away, only the next future date is created.
- Monthly repeats keep the day and use the last day of shorter months. Yearly repeats keep month and day.
- The next occurrence copies title, details, list, tags, people and attached documents, and a fresh unticked checklist.
- Repeating tasks do not appear in the Gantt chart.

## Best practices

- Give every planned task a start and a due date, and put it in the list that is its phase.
- Use **Blocked by** for hard order, **Waiting for** for things you expect from someone else.
- Keep checklists to the steps of one task. If a step needs its own date or person, make it a task.
- Use repeat for routines, not for projects.

## Common mistakes

- Using a dependency between a task and a note. Dependencies connect tasks only; use Linked items for notes.
- Completing a late repeating task and expecting another one. The next occurrence already exists.
