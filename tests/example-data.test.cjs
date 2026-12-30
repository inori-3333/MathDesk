const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const Core = require('../app/src/main/assets/core.js');
const questions = require('../examples/question-bank/seed.json');
const sources = require('../examples/question-bank/sources.json');

Core.validateState({ schema: 1, questions, sources, papers: [], basket: [] });
assert.equal(new Set(questions.map(question => question.id)).size, questions.length);
for (const question of questions) {
  Core.validate(question);
  if (question.sourcePath) assert(sources.some(source => source.path === question.sourcePath));
}
for (const source of sources) assert(existsSync(join(__dirname, '../examples/question-bank', source.path)));
assert.deepEqual(Core.filter(questions, { tag: '等差数列' }).map(question => question.id), ['example-sequence']);
assert.equal(Core.sample(questions, 2).length, 2);
console.log('PASS: example questions, source references, filtering and sampling');

// Keep the original dataset regression available in the local authoring workspace.
if (existsSync(join(__dirname, 'fixtures/seed-legacy.json'))) require('./core.test.cjs');
