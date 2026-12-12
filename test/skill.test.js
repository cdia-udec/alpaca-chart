import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const skill = readFileSync(new URL('../skills/alpaca-chart/SKILL.md', import.meta.url), 'utf8');

test('the agent skill states the version being released', () => {
  const front = skill.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(front, 'SKILL.md needs YAML frontmatter');
  assert.match(front[1], /^name: alpaca-chart$/m);
  assert.match(front[1], /^description: .{50,1024}$/m);
  const declared = front[1].match(/version: "([^"]+)"/)?.[1];
  assert.equal(declared, pkg.version, 'bump metadata.version in skills/alpaca-chart/SKILL.md');
  // The body compares against the same version: every mention must match.
  const mentioned = [...skill.matchAll(/\b0\.\d+\.\d+\b/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(mentioned)], [pkg.version]);
});

// AGENTS.md goes into an agent's system prompt (and llms.txt): every byte costs
// every call. The long tail of options belongs in docs/, not here.
const AGENTS_BUDGET = 9000;
const guides = {
  'AGENTS.md': readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8'),
  'docs/es/agents.md': readFileSync(new URL('../docs/es/agents.md', import.meta.url), 'utf8'),
};

test('the guide for agents stays within its byte budget', () => {
  for (const [name, text] of Object.entries(guides)) {
    const bytes = Buffer.byteLength(text, 'utf8');
    assert.ok(bytes <= AGENTS_BUDGET, `${name} is ${bytes} bytes (budget ${AGENTS_BUDGET}): move niche options to docs/`);
  }
});

test('the guide for agents keeps the essentials and points to the full docs', () => {
  for (const [name, text] of Object.entries(guides)) {
    for (const must of ['safePlot', 'fix', 'title', 'locale', 'highlight', 'safeDashboard', 'sections', 'toolDefinition', 'schema']) {
      assert.ok(text.includes(must), `${name} should mention ${must}`);
    }
    assert.match(text, /cdia-udec\.github\.io\/alpaca-chart\/(es\/)?docs\//, `${name} should link the full docs`);
  }
});

test('every chart type stays discoverable from the guide for agents', async () => {
  const { TYPES } = await import('../src/infer.js');
  const types = TYPES;
  const listed = new Set([...guides['AGENTS.md'].matchAll(/`([a-z]+)`/g)].map((m) => m[1]));
  const missing = types.filter((t) => !listed.has(t));
  assert.deepEqual(missing, [], `types missing from AGENTS.md: ${missing.join(', ')}`);
});
