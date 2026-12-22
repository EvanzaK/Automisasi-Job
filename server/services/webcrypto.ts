import { webcrypto } from 'node:crypto';

export const subtleCrypto: Crypto =
  typeof globalThis.crypto !== 'undefined' ? globalThis.crypto : (webcrypto as unknown as Crypto);
