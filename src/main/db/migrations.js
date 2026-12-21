// Ordered schema migrations. Append only; never edit an applied migration.
// The first entry is the schema the first public release (the beta) starts from. Development builds before it had their own
// steps; they were folded into this one because the database is only an index of the files and can be rebuilt from them.
module.exports = [
  `
  -- Lists and folders as a tree. Names are unique per parent (checked in code).
  CREATE TABLE lists (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'list' CHECK (kind IN ('list','folder')),
    name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    color TEXT,
    favorite INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  -- parent_id NULL = top level. alias 1 = shortcut to a list. Every node has exactly one real (alias 0) parent edge.
  CREATE TABLE list_edges (
    id INTEGER PRIMARY KEY,
    parent_id INTEGER REFERENCES lists(id) ON DELETE CASCADE,
    child_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    alias INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX uq_list_real_parent ON list_edges(child_id) WHERE alias = 0;
  CREATE UNIQUE INDEX uq_list_edge ON list_edges(parent_id, child_id);
  CREATE INDEX idx_list_edges_parent ON list_edges(parent_id);

  -- Items. Links and documents have no list (they use folder, a path such as Contracts/2026).
  -- url and source_title: a link's address and the title last read from its page. board_col, board_pos, card_color: Board view.
  -- recur holds a repeating task's rule as JSON; series_id ties its occurrences together, recur_n counts them, and spawned is 1
  -- once this occurrence has made the next one. start_at with due_at is a task's span on the Gantt chart. milestones is JSON
  -- [{ date, label }] (shared/milestones.js).
  CREATE TABLE items (
    id INTEGER PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('note','task','link','document','whiteboard','table')),
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    url TEXT,
    list_id INTEGER REFERENCES lists(id) ON DELETE SET NULL,
    done INTEGER NOT NULL DEFAULT 0,
    due_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source_title TEXT,
    title_checked_at TEXT,
    board_col TEXT,
    recur TEXT,
    series_id INTEGER,
    recur_n INTEGER NOT NULL DEFAULT 1,
    spawned INTEGER NOT NULL DEFAULT 0,
    board_pos REAL,
    card_color TEXT,
    start_at TEXT,
    folder TEXT,
    milestones TEXT
  );
  CREATE INDEX idx_items_list ON items(list_id);
  CREATE INDEX idx_items_type ON items(type);
  CREATE INDEX idx_items_due ON items(due_at);
  CREATE INDEX idx_items_updated ON items(updated_at);
  CREATE INDEX idx_items_recur ON items(recur) WHERE recur IS NOT NULL;

  -- Tags (with a label color, #rrggbb) and people. Tags remember when they were made and last added to something, for sorting.
  CREATE TABLE tags (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    favorite INTEGER NOT NULL DEFAULT 0,
    created_at TEXT,
    last_used_at TEXT,
    color TEXT
  );
  CREATE TABLE people (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE item_tags (
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, tag_id)
  );
  CREATE TABLE item_people (
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, person_id)
  );
  CREATE TABLE list_tags (
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (list_id, tag_id)
  );

  -- Linked items.
  CREATE TABLE links (
    src_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    dst_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'manual',
    PRIMARY KEY (src_id, dst_id)
  );
  CREATE INDEX idx_links_dst ON links(dst_id);

  -- A document row is a reference to a file, never the file itself.
  CREATE TABLE documents (
    item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
    storage_mode TEXT NOT NULL CHECK (storage_mode IN ('link','copy','vault')),
    path TEXT NOT NULL,
    original_path TEXT,
    file_name TEXT NOT NULL,
    mime TEXT,
    size INTEGER,
    sha256 TEXT,
    extracted_text TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','missing')),
    added_at TEXT NOT NULL
  );
  CREATE INDEX idx_documents_sha ON documents(sha256);

  -- Checklists (internal to a task) and task dependencies (one stored edge: task_id depends on target_id).
  CREATE TABLE task_checklist (
    id INTEGER PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    pos INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_checklist_task ON task_checklist(task_id, pos);
  CREATE TABLE task_deps (
    id INTEGER PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    target_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('blocked_by','waiting_for')),
    created_at TEXT NOT NULL,
    UNIQUE (task_id, target_id)
  );
  CREATE INDEX idx_task_deps_target ON task_deps(target_id);

  -- Custom fields: definitions, where they apply, and values (entity is item, person or node).
  CREATE TABLE field_defs (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    options TEXT,
    pos INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE field_targets (
    field_id INTEGER NOT NULL REFERENCES field_defs(id) ON DELETE CASCADE,
    target TEXT NOT NULL,
    PRIMARY KEY (field_id, target)
  );
  CREATE TABLE field_values (
    field_id INTEGER NOT NULL REFERENCES field_defs(id) ON DELETE CASCADE,
    entity TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (field_id, entity, entity_id)
  );

  -- Full-text search over items (rowid = items.id). extra holds document text, checklist lines, table cells, whiteboard text.
  CREATE VIRTUAL TABLE search_fts USING fts5(title, body, extra, tokenize = 'porter unicode61');
  -- Wiki pages are files, so wiki_index remembers each page's modified time and its row in wiki_fts; repos/wiki.js re-reads
  -- only pages whose time changed (outside edits included) before a search.
  CREATE VIRTUAL TABLE wiki_fts USING fts5(title, body, tokenize = 'porter unicode61');
  CREATE TABLE wiki_index (wiki TEXT NOT NULL, path TEXT NOT NULL, mtime REAL NOT NULL, row INTEGER NOT NULL, PRIMARY KEY (wiki, path));

  -- About the index itself, never written to the files. 'report' holds what the last rebuild could not load (JSON), so the
  -- next start rebuilds again and shows it until the files are fixed.
  CREATE TABLE index_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `
];
