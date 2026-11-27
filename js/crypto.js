/**
 * crypto.js — 前端加密模組（Web Crypto API）
 *   - Diffie-Hellman 金鑰交換（RFC 3526 Group 14, 2048-bit），金鑰從不在網路上傳輸
 *   - AES-256-GCM 加解密
 *   - HMAC-SHA256 簽章
 * 導出的金鑰為不可匯出（non-extractable）的 CryptoKey，只存在記憶體中。
 */
(function () {
  'use strict';
  const subtle = window.crypto.subtle;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const P = BigInt('0x' +
    'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
    'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
    'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
    '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
    'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
    '15728E5A8AACAA68FFFFFFFFFFFFFFFF');
  const G = 2n;

  function randomBytes(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
  function toHex(b) { return Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); }
  function fromHex(h) { const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }
  function b64(bytes) {
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(s);
  }
  function unb64(str) { const s = atob(str); const o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }

  function modPow(base, exp, mod) {
    let r = 1n, b = base % mod, e = exp;
    while (e > 0n) { if (e & 1n) r = (r * b) % mod; e >>= 1n; b = (b * b) % mod; }
    return r;
  }
  function bigToBytes(n, len) { return fromHex(n.toString(16).padStart(len * 2, '0')); }

  /** 產生 DH 金鑰對：回傳 { priv(BigInt), pubB64 } */
  function dhGenerate() {
    const priv = BigInt('0x' + toHex(randomBytes(32)));
    return { priv, pubB64: b64(bigToBytes(modPow(G, priv, P), 256)) };
  }

  async function hmacRaw(keyBytes, msgBytes) {
    const k = await subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await subtle.sign('HMAC', k, msgBytes));
  }

  /** 由伺服器公鑰導出 Session 金鑰（與後端 Crypto_.deriveKeys 相同算法） */
  async function deriveSessionKeys(priv, serverPubB64, sessionId) {
    const peer = BigInt('0x' + toHex(unb64(serverPubB64)));
    if (peer <= 1n || peer >= P - 1n) throw new Error('伺服器金鑰無效');
    const shared = bigToBytes(modPow(peer, priv, P), 256);
    const prk = await hmacRaw(enc.encode('3dmove-timesheet-v1'), shared);
    const encRaw = await hmacRaw(prk, enc.encode('enc|' + sessionId));
    const macRaw = await hmacRaw(prk, enc.encode('mac|' + sessionId));
    const encKey = await subtle.importKey('raw', encRaw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    const macKey = await subtle.importKey('raw', macRaw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    encRaw.fill(0); macRaw.fill(0); shared.fill(0); prk.fill(0);
    return { encKey, macKey };
  }

  async function encryptJson(encKey, obj, aadStr) {
    const iv = randomBytes(12);
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aadStr) }, encKey, enc.encode(JSON.stringify(obj)));
    return { iv: b64(iv), payload: b64(new Uint8Array(ct)) };
  }

  async function decryptJson(encKey, ivB64, dataB64, aadStr) {
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(ivB64), additionalData: enc.encode(aadStr) }, encKey, unb64(dataB64));
    return JSON.parse(dec.decode(pt));
  }

  async function sign(macKey, str) {
    return toHex(new Uint8Array(await subtle.sign('HMAC', macKey, enc.encode(str))));
  }

  window.SecureCrypto = { dhGenerate, deriveSessionKeys, encryptJson, decryptJson, sign, unb64 };
})();
