// SPDX-License-Identifier: LicenseRef-MITNC-1.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const generated = new URL('../openui/src/main/ets/generated/', import.meta.url);
const read = file => readFileSync(new URL(file, generated));
const sha256 = content => createHash('sha256').update(content).digest('hex');

test('both language profiles import a common module and record the shipped JS hashes', () => {
  const language = JSON.parse(read('provenance.json'));
  const mapped = JSON.parse(read('mapped-provenance.json'));
  const first = read('OpenUiLangRuntime.js');
  const second = read('OpenUiMappedRuntime.js');
  assert.equal(sha256(first), language.runtimeSha256);
  assert.equal(sha256(second), mapped.runtimeSha256);
  assert.deepEqual(language.sharedModules, mapped.sharedModules);
  assert.ok(language.sharedModules.some(({ file }) =>
    first.includes('./' + file) && second.includes('./' + file)), 'expected shared runtime code');
  for (const module of language.sharedModules) {
    assert.equal(sha256(read(module.file)), module.sha256, module.file);
  }
});
