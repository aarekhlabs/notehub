// Every tool the assistant (and an external MCP client) can use.
//
// A tool is { name, description, risk, schema, summary(args), run(args) }:
//   risk     'read' (never changes anything), 'write' (changes data, can be undone) or 'risky' (deletes, or changes settings)
//   summary  one line in plain words, shown to the user in the chat and in the approval card
//   run      does the work and returns { result, undo?, settings? }. `undo` puts things back; `settings` is true when a
//            setting changed (so the window reloads its copy of the settings).
// Tools are task-shaped on purpose: few, with strict inputs. They go through the same repositories and the same rules
// (shared/table.js, names, limits) as the buttons in the app, so the assistant cannot do anything the app would refuse.
const readTools = require('./read');
const itemTools = require('./items');
const tableTools = require('./tables');
const systemTools = require('./system');
const whiteboardTools = require('./whiteboards');

module.exports = function createTools(env) {
  const tools = [...readTools(env), ...itemTools(env), ...tableTools(env), ...whiteboardTools(env), ...systemTools(env)];
  const names = new Set();

  for (const t of tools) {
    if (names.has(t.name)) throw new Error('Two AI tools are called ' + t.name);

    names.add(t.name);
  }

  return tools;
};
