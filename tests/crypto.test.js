require('./shim');
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
vm.runInThisContext(fs.readFileSync(require('path').join(__dirname,'..','gas','Crypto.gs'),'utf8') + ';globalThis.Crypto_=Crypto_;');
const C = Crypto_;
const assert = require('assert');
(async () => {
  // AES known vector (FIPS-197 AES-256)
  // GCM test case 16 style: compare with node for random inputs
  for (let t = 0; t < 200; t++) {
    const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
    const pt = crypto.randomBytes(Math.floor(Math.random()*300)), aad = crypto.randomBytes(Math.floor(Math.random()*40));
    const ours = C.aesGcmEncrypt(new Uint8Array(key), new Uint8Array(iv), new Uint8Array(pt), new Uint8Array(aad));
    const web = Buffer.from(await crypto.webcrypto.subtle.encrypt({name:'AES-GCM', iv, additionalData: aad}, await crypto.webcrypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), pt));
    assert.strictEqual(Buffer.from(ours).toString('hex'), web.toString('hex'), 'enc mismatch at '+t);
    const dec = C.aesGcmDecrypt(new Uint8Array(key), new Uint8Array(iv), new Uint8Array(web), new Uint8Array(aad));
    assert.strictEqual(Buffer.from(dec).toString('hex'), pt.toString('hex'));
  }
  // tamper
  const k = new Uint8Array(32), iv = new Uint8Array(12);
  const ct = C.aesGcmEncrypt(k, iv, C.utf8Encode('hello'), new Uint8Array(0)); ct[0]^=1;
  assert.throws(() => C.aesGcmDecrypt(k, iv, ct, new Uint8Array(0)));
  // utf8 / b64
  const str = '工時 2027 😀 冠霖、玟伃';
  assert.strictEqual(C.utf8Decode(C.utf8Encode(str)), str);
  assert.strictEqual(Buffer.from(C.utf8Encode(str)).toString(), str);
  for (let n = 0; n < 50; n++) { const b = crypto.randomBytes(n); assert.strictEqual(C.b64Encode(b), b.toString('base64')); assert.strictEqual(Buffer.from(C.b64Decode(b.toString('base64'))).toString('hex'), b.toString('hex')); }
  // DH with node BigInt client
  const s = C.dhGenerate();
  const P = BigInt('0x'+'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3BE39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA051015728E5A8AACAA68FFFFFFFFFFFFFFFF');
  const dh = crypto.createDiffieHellman(Buffer.from(P.toString(16),'hex'), Buffer.from([2]));
  const cpub = dh.generateKeys();
  const sharedServer = C.dhShared(s.priv, cpub.toString('base64'));
  const sharedClient = dh.computeSecret(Buffer.from(s.pubB64,'base64'));
  assert.strictEqual(Buffer.from(sharedServer).toString('hex'), sharedClient.toString('hex').padStart(512,'0'));
  // perf
  const big = new Uint8Array(1024*1024); let t0 = Date.now();
  C.aesGcmEncrypt(new Uint8Array(32), new Uint8Array(12), big, new Uint8Array(0));
  console.log('1MB encrypt ms', Date.now()-t0);
  console.log('ALL CRYPTO TESTS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
