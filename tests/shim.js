const crypto = require('crypto');
const s2b = a => Buffer.from(a.map(x => x & 255));
const b2s = b => Array.from(b).map(x => x > 127 ? x - 256 : x);
global.Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' },
  computeDigest: (alg, v) => b2s(crypto.createHash('sha256').update(typeof v === 'string' ? Buffer.from(v) : s2b(v)).digest()),
  computeHmacSha256Signature: (v, k) => b2s(crypto.createHmac('sha256', typeof k === 'string' ? Buffer.from(k) : s2b(k)).update(typeof v === 'string' ? Buffer.from(v) : s2b(v)).digest()),
  getUuid: () => crypto.randomUUID(),
};
