import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load as yamlLoad } from 'js-yaml';
import Ajv from 'ajv';

const schema = JSON.parse(fs.readFileSync(new URL('../node_modules/@forge/manifest/out/schema/manifest-schema.json', import.meta.url), 'utf8'));
const manifest = yamlLoad(fs.readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));

test('manifest validates against the official Forge schema', () => {
  const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: false });
  const validate = ajv.compile(schema);
  const ok = validate(manifest);
  assert.ok(ok, JSON.stringify(validate.errors?.slice(0, 5), null, 2));
});

test('every referenced function, action and resource exists', () => {
  const m = manifest.modules;
  const functions = new Set(m.function.map(f => f.key));
  const actions = new Set(m.action.map(a => a.key));
  const resources = new Set(manifest.resources.map(r => r.key));
  for (const a of m.action) assert.ok(functions.has(a.function), `action ${a.key} -> ${a.function}`);
  for (const p of m['jira:issuePanel']) {
    assert.ok(functions.has(p.resolver.function));
    assert.ok(resources.has(p.resource));
  }
  for (const agent of m['rovo:agent']) for (const a of agent.actions) assert.ok(actions.has(a));
  for (const tool of m['rovo:mcp'][0].tools) assert.ok(actions.has(tool));
  for (const r of manifest.resources) assert.ok(fs.existsSync(new URL(`../${r.path}`, import.meta.url)), r.path);
});

test('handlers named in the manifest are exported by src/index.js', () => {
  const src = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  for (const f of manifest.modules.function) {
    const name = f.handler.split('.')[1];
    assert.match(src, new RegExp(`export (const|async function|function) ${name}\\b`), name);
  }
});
