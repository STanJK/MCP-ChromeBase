// Only the extension worker imports this module. The two stores are never synced.
import {validId} from './tunnel.mjs';
const utf8 = new TextEncoder();
export const ref = 'core/tunnel-main/control-plane-api-key';
export const requireThat = (test, message) => { if (!test) throw new UserError(message); };
export class UserError extends Error {}

export function database() {
  let opened;
  async function operation(store, key, mode, value) {
    opened ??= new Promise((resolve,reject) => {
      const req = indexedDB.open('chromebase-v2',1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('secrets');
        req.result.createObjectStore('settings');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = await opened;
    return new Promise((resolve,reject) => {
      const tx = db.transaction(store,mode === 'get' ? 'readonly' : 'readwrite');
      const bucket = tx.objectStore(store);
      const req = mode === 'put' ? bucket.put(value,key) : bucket[mode](key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  const area = store => ({
    get:key=>operation(store,key,'get'),
    put:(key,value)=>operation(store,key,'put',value),
    remove:key=>operation(store,key,'delete')
  });
  return {settings:area('settings'), secrets:area('secrets')};
}

const random = n => crypto.getRandomValues(new Uint8Array(n));
const attributes = ({id,expires,version}) =>
  utf8.encode(JSON.stringify([ref,id,expires,version]));

export function vault(store, now = Date.now) {
  let transient;
  async function current() {
    const record = transient ?? await store.get(ref);
    if (record && record.expires <= now()) {
      await clear();
      return;
    }
    return record;
  }
  async function clear() {
    await store.remove(ref);
    transient = undefined;
  }
  function validate({id,key,expires}) {
    requireThat(validId(id) && typeof key === 'string' && /^[!-~]{1,1024}$/.test(key),'请检查 Tunnel ID 与运行密钥');
    requireThat(Number.isSafeInteger(expires) && expires > now(),'请设置未来的本地失效时间');
  }
  async function save({id,key,expires,persist}) {
    validate({id,key,expires});
    const record = {id,expires,version:crypto.randomUUID(),iv:random(12)};
    record.deviceKey = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    record.ciphertext = await crypto.subtle.encrypt({
      name:'AES-GCM',iv:record.iv,additionalData:attributes(record)
    },record.deviceKey,utf8.encode(key));
    if (persist === true) {
      await store.put(ref,record);
      transient = undefined;
    } else {
      await store.remove(ref);
      transient = record;
    }
    return metadata();
  }
  async function metadata() {
    const r = await current();
    return r ? {ref,id:r.id,expires:r.expires,version:r.version,persist:!transient} : null;
  }
  async function open(binding) {
    const r = await current();
    requireThat(r && binding.ref === ref && binding.id === r.id &&
      binding.version === r.version && binding.expires === r.expires,'凭据已更换或已失效');
    const bytes = new Uint8Array(await crypto.subtle.decrypt({
      name:'AES-GCM',iv:r.iv,additionalData:attributes(r)
    },r.deviceKey,r.ciphertext));
    try { return new TextDecoder().decode(bytes); }
    finally { bytes.fill(0); }
  }
  return {save,metadata,open,clear,validate};
}

// Local management unlock, independent of the runtime key and session lifetime.
export async function authenticate(store,password,{existingOnly=false}={}) {
  requireThat(typeof password === 'string' && password.length >= 8 && password.length <= 256,
    '管理口令需要 8–256 个字符');
  const prior = await store.get('admin');
  requireThat(!existingOnly || prior,'请先设置管理口令');
  const salt = prior?.salt ?? random(16);
  const material = await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey']);
  const auth = await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},
    material,{name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']);
  const message = utf8.encode('chromebase-management-v1');
  if (prior) {
    requireThat(await crypto.subtle.verify('HMAC',auth,prior.verifier,message),'管理口令不正确');
  } else {
    await store.put('admin',{salt,verifier:await crypto.subtle.sign('HMAC',auth,message)});
  }
}
