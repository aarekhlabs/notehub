---
name: notehub-tips
description: Guided tips (balloons) in Note Hub. How steps work, how to add a tip for a new feature, ids, selectors, text keys, settings. Read whenever you add or change a visible feature.
---

# Guided tips

`components/tips.js` shows balloons that point at the screen, one after another, the first time a page or feature is seen. Each tip shows **once**; the shown ids are remembered in the app-wide setting `tips.seen`. A feature added later has a new id, so it appears once on its own.

## Rule for every new feature

If you add something a user can see and use (a page, a panel, a button that does something new, a setting that unlocks a feature), add a step for it in `STEPS`. Do this without being asked.

## A step

```js
{
  id: 'docs.bar',                 // area.name, unique, never changed or reused
  route: 'resource',              // view name, a list of names, or '*' for any page
  target: '.dbr-bar',             // CSS selector, or () => element
  side: 'bottom',                 // preferred side: right, bottom, left, top
  title: 'Documents and folders', // short, sentence case
  text: 'One or two sentences saying what it does and how to use it.'
}
```

- `route` is the router name (`dashboard`, `all`, `type`, `person`, `tag`, `list`, `resource`, `board`, `calendar`, `gantt`, `review`, `wiki`, `settings`). Use `'*'` for things that can appear on any page (tables, the sidebar).
- `target` must be something that exists when the feature is on screen. A step whose target is missing or off screen is skipped for now and shown when it appears. If you need a stable hook, add a class; do not target generated text.
- Order in the array is the order shown. Put page tips together under a comment for the page.
- Titles name the thing ("Sections", "Workspaces"). Text says what it is for and the one action to try. Maximum two sentences, no exclamation marks, no marketing words.
- `id` also builds the text keys `tip.<id>.title` and `tip.<id>.text`; they are registered automatically in the English strings, so language packs can translate them.

## Behavior (do not change without asking)

- The first launch asks "Take a quick tour?" (Start the tour, No thanks). Declining turns tips off.
- Each balloon has Next, Back (after the first), a step counter, "Skip this page" (marks this page's remaining steps seen) and "Turn off tips". Mouse only; no keyboard shortcuts.
- A tip appears only when no dialog or menu is open, and ends when the route changes.
- Settings > Guided tips: on or off, "Reset and show all tips again", count shown. Setting `tips` is app-wide (`GLOBAL` in `main/config.js`).

## Checklist for a feature

1. Step added with a new id.
2. Target is reachable on the page where the feature first shows.
3. Text reviewed for tone (see `notehub-copy-and-i18n`).
4. The feature is described in the user guide.
