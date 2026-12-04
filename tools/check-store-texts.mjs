#!/usr/bin/env node
/**
 * Prüft die AMO-Listingtexte gegen die Formularlimits:
 * Name 50 Zeichen, Summary 250 Zeichen, höchstens 10 Tags (klein, je ≤ 20 Zeichen).
 * Zusätzlich: Name muss dem Manifest entsprechen, Beschreibung darf nicht leer sein
 * und kein Markdown enthalten, das AMO als reiner Text anzeigen würde.
 */
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const listing = read('../store/amo/listing.md');
const manifest = JSON.parse(read('../extension/firefox/manifest.json'));

/** Sammelt die Codeblöcke je Überschrift (## …) ein. */
function blocks(markdown) {
  const found = new Map();
  let heading = '';
  let buffer = null;

  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      heading = line.slice(3).trim();
      buffer = null;
      continue;
    }
    if (line.trimStart().startsWith('```')) {
      if (buffer) {
        if (!found.has(heading)) found.set(heading, buffer.join('\n').trim());
        buffer = null;
      } else {
        buffer = [];
      }
      continue;
    }
    if (buffer) buffer.push(line);
  }

  return found;
}

function pick(parsed, needle) {
  for (const [heading, body] of parsed) {
    if (heading.toLowerCase().includes(needle.toLowerCase())) return { heading, body };
  }
  return null;
}

const parsed = blocks(listing);
const problems = [];
const rows = [];

const name = pick(parsed, 'add-on-name');
const summary = pick(parsed, 'zusammenfassung');
const description = pick(parsed, 'beschreibung');
const tags = pick(parsed, 'tags');
const privacy = pick(parsed, 'datenschutz');

if (!name) problems.push('Name fehlt');
else {
  rows.push(['Name', name.body.length, 50]);
  if (name.body.length > 50) problems.push(`Name ist ${name.body.length} statt max. 50 Zeichen`);
  if (name.body !== manifest.name) problems.push(`Name weicht vom Manifest ab: "${manifest.name}"`);
}

if (!summary) problems.push('Zusammenfassung fehlt');
else {
  rows.push(['Zusammenfassung', summary.body.length, 250]);
  if (summary.body.length > 250) {
    problems.push(`Zusammenfassung ist ${summary.body.length} statt max. 250 Zeichen`);
  }
}

if (!description) problems.push('Beschreibung fehlt');
else {
  rows.push(['Beschreibung', description.body.length, null]);
  if (description.body.length < 200) problems.push('Beschreibung ist sehr kurz');
  if (/^#{1,6} |\*\*|\[.+\]\(.+\)/m.test(description.body)) {
    problems.push('Beschreibung enthält Markdown, das AMO als reiner Text anzeigt');
  }
}

if (!tags) problems.push('Tags fehlen');
else {
  const list = tags.body.split(',').map((tag) => tag.trim()).filter(Boolean);
  rows.push([`Tags (${list.length})`, tags.body.length, null]);
  if (list.length > 10) problems.push(`${list.length} Tags, erlaubt sind 10`);
  for (const tag of list) {
    if (tag !== tag.toLowerCase()) problems.push(`Tag nicht klein geschrieben: ${tag}`);
    if (tag.length > 20) problems.push(`Tag länger als 20 Zeichen: ${tag}`);
    if (/\s/.test(tag)) problems.push(`Tag enthält Leerzeichen: ${tag}`);
  }
}

if (!privacy) problems.push('Datenschutzerklärung fehlt');
else rows.push(['Datenschutzerklärung', privacy.body.length, null]);

for (const [label, length, limit] of rows) {
  console.log(
    `${label.padEnd(28)} ${String(length).padStart(5)} Zeichen${limit ? ` / ${limit}` : ''}`,
  );
}

if (problems.length > 0) {
  console.error('\nProbleme:');
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

console.log('\nAlle Limits eingehalten. Name stimmt mit dem Manifest überein.');
