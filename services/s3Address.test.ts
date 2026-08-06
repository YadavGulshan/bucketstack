import assert from 'node:assert/strict';
import test from 'node:test';

const modulePath = './s3Address.ts';

test('resolves a canonical S3 folder URI to a saved connection', async () => {
  const addressModule = await import(modulePath).catch(() => ({}));
  assert.equal(typeof addressModule.resolveS3Address, 'function');

  const connections = [
    { id: 'first', bucketName: 'first-bucket' },
    { id: 'target', bucketName: 'target-bucket' },
  ];

  assert.deepEqual(
    addressModule.resolveS3Address('  s3://target-bucket/data/inputs  ', connections),
    { ok: true, account: connections[1], prefix: 'data/inputs/' },
  );
  assert.deepEqual(
    addressModule.resolveS3Address('s3://first-bucket', connections),
    { ok: true, account: connections[0], prefix: '' },
  );
});

test('rejects malformed URIs and buckets without a saved connection', async () => {
  const addressModule = await import(modulePath).catch(() => ({}));
  assert.equal(typeof addressModule.resolveS3Address, 'function');

  const connections = [{ id: 'saved', bucketName: 'saved-bucket' }];

  assert.deepEqual(addressModule.resolveS3Address('https://saved-bucket/path', connections), { ok: false, reason: 'invalid-uri' });
  assert.deepEqual(addressModule.resolveS3Address('s3://missing-bucket/path', connections), { ok: false, reason: 'unknown-bucket' });
});
