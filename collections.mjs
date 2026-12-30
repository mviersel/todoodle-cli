import { byTitle, dateKey, localDate, STATUSES } from './tasks.mjs';
import { change, load, titleOf } from './store.mjs';

export function validDay(day) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || dateKey(localDate(day)) !== day)
    throw Error('Expected a valid YYYY-MM-DD date');
  return day;
}

function named(data, title) {
  return data.collections?.find(c => c.title.toLowerCase() === title.toLowerCase());
}

export function collectionTitle(data, text, id) {
  const title = titleOf(text, 'collection');
  const existing = named(data, title);
  if (existing && existing.id !== id) throw Error('Collection already exists');
  return title;
}

export function createCollection(data, text, checklist = false) {
  const item = { id: crypto.randomUUID(), title: collectionTitle(data, text), checklist, entries: [] };
  (data.collections ??= []).push(item);
  return item;
}

export function addEntry(collection, text, day = dateKey()) {
  const entry = { id: crypto.randomUUID(), title: titleOf(text, 'collection entry'), day: validDay(day), notes: '' };
  collection.entries.unshift(entry);
  return entry;
}

export function orderedCollections(data) {
  return (data.collections ?? []).toSorted(byTitle);
}

// Older checklists stored only a checked flag.
function entryStatus(entry) {
  if (typeof entry.status === 'string' && Object.hasOwn(STATUSES, entry.status)) return entry.status;
  return entry.checked ? 'done' : 'todo';
}

function isChecked(entry) {
  return entryStatus(entry) === 'done';
}

export function updateEntryStatus(entry, key) {
  entry.status = key === '-' ? 'doing' : isChecked(entry) ? 'todo' : 'done';
  delete entry.checked;
}

export function orderedEntries(collection) {
  if (!collection.checklist) return collection.entries.toSorted(byTitle);
  return collection.entries.toSorted((a, b) =>
    Number(isChecked(b)) - Number(isChecked(a)) || byTitle(a, b));
}

export function entryCount(collection, entries = collection.entries) {
  const n = entries.length;
  if (collection.checklist) return `${entries.filter(isChecked).length}/${n} checked`;
  return `${n} ${n === 1 ? 'entry' : 'entries'}`;
}

export function entryLabel(collection, entry) {
  if (!collection.checklist) return entry.title;
  return `[${STATUSES[entryStatus(entry)].marker || ' '}] ${entry.title}`;
}

export function collectionCommand(cmd, args, options) {
  const [name, action, ...text] = args;
  const adding = cmd === 'collection' && action === 'add';
  if (options.checklist && !adding) throw Error('Use --checklist with collection NAME add TITLE');
  if (options.priority || options.tomorrow) throw Error('Collections do not support --priority or --tomorrow');
  if (!adding && options.date !== undefined) throw Error('Use --date with collection NAME add TITLE');
  if (cmd === 'collections') {
    if (args.length) throw Error('Use todoodle collection NAME');
    const rows = orderedCollections(load());
    if (options.json) return console.log(JSON.stringify(rows.map(c => ({
      title: c.title, count: c.entries.length,
      ...(c.checklist && { checklist: true, checked: c.entries.filter(isChecked).length }),
    })), null, 2));
    for (const row of rows) console.log(`${row.title}  ${entryCount(row)}`);
    if (!rows.length) console.log('No collections. Try todoodle collection "Books read" add "Dune"');
    return;
  }
  if (!name || (args.length > 1 && !adding)) throw Error('Use todoodle collection NAME [add TITLE]');
  const title = titleOf(name, 'collection');
  if (adding) {
    if (options.json) throw Error('--json requires a list command');
    const entry = change(data => {
      const collection = named(data, title) ?? createCollection(data, title, options.checklist);
      if (options.checklist && !collection.checklist) throw Error('Plain collection. Press C in Collections to switch it to a checklist.');
      return addEntry(collection, text.join(' '), options.date);
    });
    return console.log(`Added to ${title}: ${entry.title}`);
  }
  const collection = named(load(), title);
  if (!collection) throw Error(`No collection named ${title}`);
  const entries = orderedEntries(collection);
  if (options.json) return console.log(JSON.stringify(entries.map(entry => {
    const { checked, status, ...fields } = entry;
    return collection.checklist ? { ...fields, checked: isChecked(entry), status: entryStatus(entry) } : fields;
  }), null, 2));
  console.log(`${collection.title} · ${entryCount(collection)}`);
  for (const entry of entries) console.log(`${entry.day}  ${entryLabel(collection, entry)}${entry.notes ? '  ✎' : ''}`);
}
