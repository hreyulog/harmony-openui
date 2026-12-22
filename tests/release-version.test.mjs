// SPDX-License-Identifier: LicenseRef-MITNC-1.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function readManifest(path) {
  return JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
}

test('release manifests agree on the SDK and demo application version', () => {
  const { version } = readManifest('openui/oh-package.json5');
  for (const path of ['package.json', 'oh-package.json5', 'demo/oh-package.json5']) {
    assert.equal(readManifest(path).version, version, path);
  }
  assert.equal(readManifest('AppScope/app.json5').app.versionName, version, 'AppScope/app.json5');
});
