// A sample project plan to try the Gantt chart and the calendar: a folder "Project plan" with five phases, dated tasks, checklists and dependencies.
// Dates are relative to today, so the plan always sits around the present. Built with the app's normal calls, so it works the same in the app and the preview.
(function () {
  const NH = window.NH,
    U = NH.util,
    ui = NH.ui,
    api = NH.api;

  NH.sampleProject = async () => {
    try {
      await NH.store.refreshMeta();
      const have = NH.store.state.lists.find(
        (l) => l.parent_id == null && l.kind === 'folder' && l.name === 'Project plan'
      );

      if (have) {
        await NH.store.saveSettings({ projectsEnabled: true, ganttRoot: have.id });
        ui.toast(NH.tr('"Project plan" already exists'));
        NH.router.go('gantt');
        return;
      }

      const d = (n) => U.addDays(U.dayKey(), n);
      const folder = await api.lists.create({ name: 'Project plan', kind: 'folder' });
      const phase = {};

      for (const n of ['Plan', 'Design', 'Build', 'Test', 'Launch'])
        phase[n] = (await api.lists.create({ name: n, kind: 'list', parentId: folder.id })).id;

      // [key, phase, title, start, due, done, checklist]
      const T = [
        ['scope', 'Plan', 'Define scope and goals', -14, -10, 1],
        ['budget', 'Plan', 'Draft the budget', -12, -8, 1],
        ['approve', 'Plan', 'Approve the plan', -6, -6, 1],
        ['wire', 'Design', 'Wireframes', -5, -1, 1],
        [
          'visual',
          'Design',
          'Visual design',
          -1,
          5,
          0,
          [
            ['Colors and type', 1],
            ['Components', 0],
            ['Page layouts', 0]
          ]
        ],
        ['review', 'Design', 'Design review', 5, 6, 0],
        ['env', 'Build', 'Set up the environment', -3, -1, 1],
        [
          'core',
          'Build',
          'Core features',
          2,
          14,
          0,
          [
            ['Accounts', 0],
            ['Search', 0],
            ['Settings', 0],
            ['Notifications', 0]
          ]
        ],
        ['integ', 'Build', 'Integrations', 14, 20, 0],
        ['admin', 'Build', 'Admin screens', 14, 22, 0],
        ['tplan', 'Test', 'Write the test plan', 12, 18, 0],
        ['func', 'Test', 'Functional testing', 22, 27, 0],
        ['bugs', 'Test', 'Fix bugs', 27, 31, 0],
        ['rel', 'Launch', 'Release checklist', 31, 33, 0],
        ['live', 'Launch', 'Go live', 34, 34, 0],
        ['post', 'Launch', 'Post-launch review', 35, 37, 0]
      ];
      const id = {};

      for (const [k, ph, title, s, e, done, chk] of T) {
        const it = await api.items.create({ type: 'task', title, listId: phase[ph], due: d(e) });
        id[k] = it.id;
        await api.items.update(it.id, { start: d(s) });

        for (const [text, dn] of chk || []) await api.checklist.add(it.id, text, { done: !!dn });

        if (done) await api.items.update(it.id, { done: true });
      }

      // Not scheduled yet: they show under the chart. One repeating task: it is left out of the chart.
      await api.items.create({
        type: 'task',
        title: NH.tr('Decide on the hosting provider'),
        listId: phase.Plan
      });
      await api.items.create({ type: 'task', title: NH.tr('Collect launch feedback'), listId: phase.Launch });
      const wk = await api.items.create({
        type: 'task',
        title: NH.tr('Weekly status update'),
        listId: phase.Plan,
        due: d(5)
      });
      await api.items.update(wk.id, {
        recur: {
          freq: 'weekly',
          interval: 1,
          anchor: +d(5).slice(8, 10),
          month: +d(5).slice(5, 7) - 1,
          days: [new Date(d(5) + 'T00:00:00').getDay()]
        }
      });
      // task, blocked by
      const D = [
        ['wire', 'approve'],
        ['env', 'approve'],
        ['approve', 'scope'],
        ['approve', 'budget'],
        ['visual', 'wire'],
        ['review', 'visual'],
        ['core', 'env'],
        ['core', 'wire'],
        ['integ', 'core'],
        ['admin', 'core'],
        ['func', 'integ'],
        ['func', 'admin'],
        ['func', 'tplan'],
        ['bugs', 'func'],
        ['rel', 'bugs'],
        ['live', 'rel'],
        ['post', 'live']
      ];

      for (const [a, b] of D) await api.deps.add({ taskId: id[a], targetId: id[b], kind: 'blocked_by' });

      await NH.store.saveSettings({ projectsEnabled: true, ganttRoot: folder.id });
      await NH.store.refreshMeta();
      ui.toast(NH.tr('Added the "Project plan" folder. It is on the Gantt and the Calendar.'));
      NH.router.go('gantt');
    } catch (e) {
      ui.fail(e);
    }
  };
})();
