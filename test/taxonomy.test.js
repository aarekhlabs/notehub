const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const createTaxonomy = require('../src/main/repos/taxonomy');

function setup() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE people (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE items (id INTEGER PRIMARY KEY);
    CREATE TABLE item_people (
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      PRIMARY KEY (item_id, person_id)
    );
    CREATE TABLE field_values (
      field_id INTEGER NOT NULL,
      entity TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (field_id, entity, entity_id)
    );
  `);
  return { db, people: createTaxonomy(db).people };
}

test('people can be renamed without blank or duplicate names', (t) => {
  const { db, people } = setup();
  t.after(() => db.close());
  const person = people.create({ name: 'Morgan' });
  const other = people.create({ name: 'Riley' });

  assert.throws(() => people.update(person.id, { name: '  ' }), /Name is required/);
  assert.throws(() => people.update(other.id, { name: 'morgan' }), /already exists/);
  assert.strictEqual(people.update(person.id, { name: '  Casey  ' }).name, 'Casey');
});

test('deleting a person removes assignments and custom field values but keeps items', (t) => {
  const { db, people } = setup();
  t.after(() => db.close());
  const person = people.create({ name: 'Morgan' });
  db.prepare('INSERT INTO items(id) VALUES (1)').run();
  db.prepare('INSERT INTO item_people(item_id, person_id) VALUES (1, ?)').run(person.id);
  db.prepare("INSERT INTO field_values(field_id, entity, entity_id, value) VALUES (1, 'person', ?, 'note')").run(
    person.id
  );

  people.delete(person.id);

  assert.strictEqual(db.prepare('SELECT COUNT(*) AS count FROM people').get().count, 0);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS count FROM item_people').get().count, 0);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS count FROM field_values').get().count, 0);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS count FROM items').get().count, 1);
});