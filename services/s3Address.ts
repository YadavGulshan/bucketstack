export type S3AddressResult<T> =
  | { ok: true; account: T; prefix: string }
  | { ok: false; reason: 'invalid-uri' | 'unknown-bucket' };

export function resolveS3Address<T extends { bucketName: string }>(
  value: string,
  accounts: T[],
): S3AddressResult<T> {
  const match = value.trim().match(/^s3:\/\/([^/]+)(?:\/(.*))?$/i);
  if (!match) return { ok: false, reason: 'invalid-uri' };

  const account = accounts.find((candidate) => candidate.bucketName === match[1]);
  if (!account) return { ok: false, reason: 'unknown-bucket' };

  const path = (match[2] || '').replace(/^\/+|\/+$/g, '');
  return { ok: true, account, prefix: path ? `${path}/` : '' };
}
