import assert from 'node:assert/strict';
import test from 'node:test';

import { formatPreviewContent } from './filePreviewContent.ts';

test('formats valid JSON with two-space indentation', () => {
  assert.equal(
    formatPreviewContent('{"name":"BucketStack","enabled":true}', 'manifest.json', 'json'),
    '{\n  "name": "BucketStack",\n  "enabled": true\n}',
  );
});

test('leaves invalid JSON and non-JSON content unchanged', () => {
  assert.equal(formatPreviewContent('{invalid', 'manifest.json', 'json'), '{invalid');
  assert.equal(formatPreviewContent('{"compact":true}', 'notes.txt', 'text'), '{"compact":true}');
});
