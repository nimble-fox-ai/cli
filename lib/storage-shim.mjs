
import { isChangedFile, readListed } from "./project.mjs";

export const storageSessionPrefix = "nf-storage-";
export const memoryStorageScript = "(()=>{const base=typeof Storage==='function'?Storage.prototype:Object.prototype;const make=()=>{const items=new Map(),hooks={changed(){},touched:false},touch=()=>{hooks.touched=true};const api=Object.create(base,{getItem:{value(key){touch();key=String(key);return items.has(key)?items.get(key):null}},setItem:{value(key,value){touch();key=String(key);value=String(value);if(items.get(key)!==value){items.set(key,value);hooks.changed()}}},removeItem:{value(key){touch();if(items.delete(String(key)))hooks.changed()}},clear:{value(){touch();if(items.size){items.clear();hooks.changed()}}},key:{value(index){touch();index=Math.trunc(Number(index))||0;return index>=0&&index<items.size?[...items.keys()][index]:null}},length:{get(){touch();return items.size}}});const named=key=>typeof key==='string';const storage=new Proxy(Object.create(api),{get(target,key,receiver){if(!named(key)||key in api)return Reflect.get(api,key,receiver);touch();return items.has(key)?items.get(key):undefined},set(target,key,value){if(!named(key))return Reflect.set(target,key,value);api.setItem(key,value);return true},has(target,key){return named(key)&&items.has(key)||key in api},deleteProperty(target,key){if(named(key))api.removeItem(key);return true},ownKeys(){touch();return[...items.keys()]},getOwnPropertyDescriptor(target,key){if(named(key)&&items.has(key))return{value:items.get(key),writable:true,enumerable:true,configurable:true}},defineProperty(target,key,descriptor){if(named(key)&&'value'in descriptor)api.setItem(key,descriptor.value);return true}});return{storage,items,hooks}};const install=name=>{try{window[name];return}catch{}const made=make();try{Object.defineProperty(window,name,{configurable:true,enumerable:true,get:()=>made.storage})}catch{return}return made};const local=install('localStorage');install('sessionStorage');if(local)local.hooks.changed=()=>{local.hooks.changed=()=>{};try{console.warn('Nimble Fox: localStorage is kept only until the page closes here, so what this game saves in it isn\\u2019t kept for the next visit.')}catch{}};})();";
export const keptBridgeStorageScript = "(()=>{const base=typeof Storage==='function'?Storage.prototype:Object.prototype;const make=()=>{const items=new Map(),hooks={changed(){},touched:false},touch=()=>{hooks.touched=true};const api=Object.create(base,{getItem:{value(key){touch();key=String(key);return items.has(key)?items.get(key):null}},setItem:{value(key,value){touch();key=String(key);value=String(value);if(items.get(key)!==value){items.set(key,value);hooks.changed()}}},removeItem:{value(key){touch();if(items.delete(String(key)))hooks.changed()}},clear:{value(){touch();if(items.size){items.clear();hooks.changed()}}},key:{value(index){touch();index=Math.trunc(Number(index))||0;return index>=0&&index<items.size?[...items.keys()][index]:null}},length:{get(){touch();return items.size}}});const named=key=>typeof key==='string';const storage=new Proxy(Object.create(api),{get(target,key,receiver){if(!named(key)||key in api)return Reflect.get(api,key,receiver);touch();return items.has(key)?items.get(key):undefined},set(target,key,value){if(!named(key))return Reflect.set(target,key,value);api.setItem(key,value);return true},has(target,key){return named(key)&&items.has(key)||key in api},deleteProperty(target,key){if(named(key))api.removeItem(key);return true},ownKeys(){touch();return[...items.keys()]},getOwnPropertyDescriptor(target,key){if(named(key)&&items.has(key))return{value:items.get(key),writable:true,enumerable:true,configurable:true}},defineProperty(target,key,descriptor){if(named(key)&&'value'in descriptor)api.setItem(key,descriptor.value);return true}});return{storage,items,hooks}};const install=name=>{try{window[name];return}catch{}const made=make();try{Object.defineProperty(window,name,{configurable:true,enumerable:true,get:()=>made.storage})}catch{return}return made};const local=install('localStorage');install('sessionStorage');if(local)Object.defineProperty(window,'__nimbleStorage',{configurable:true,value:{items:local.items,hooks:local.hooks}});})();";
export const keptStorageScript = "(()=>{const kept=window.__nimbleStorage;try{delete window.__nimbleStorage}catch{}if(!kept||parent===window)return;const to=parent,hex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),byte=>byte.toString(16).padStart(2,'0')).join('');const session='nf-storage-'+hex(12);let count=0;const post=(type,extra)=>{const requestId='nfs-'+hex(6)+'-'+count++;to.postMessage({type,protocol:1,session,requestId,...extra},'*');return requestId};const told=new Set(),warn=(key,text)=>{if(!told.has(key)){told.add(key);console.warn('Nimble Fox: '+text)}};const itemsOf=text=>{try{const value=JSON.parse(text);if(value&&typeof value==='object'&&!Array.isArray(value)&&value.nfLocalStorage===1&&value.items&&typeof value.items==='object'&&!Array.isArray(value.items)&&Object.values(value.items).every(item=>typeof item==='string'))return value.items}catch{}};let lease,seq=0,live=false,dirty=false,timer,writing;const stop=code=>{live=false;clearTimeout(timer);timer=undefined;if(code)warn('stop','localStorage is kept only until the page closes ('+code+').')};const send=flush=>{clearTimeout(timer);timer=undefined;if(!live||!dirty||writing&&!flush)return;const data=JSON.stringify({nfLocalStorage:1,items:Object.fromEntries(kept.items)});if(new TextEncoder().encode(data).length>524288){warn('size','localStorage holds more than 512 KiB, so its changes aren\\u2019t saved for the rest of this visit; the next one starts from its last save under the limit.');stop();return}dirty=false;seq++;const requestId=post(flush?'nf:save:flush':'nf:save:write',{lease,seq,schemaVersion:1,data});if(!flush)writing=requestId};const soon=(ms=500)=>{if(live&&dirty&&!timer&&!writing)timer=setTimeout(()=>send(false),ms)};let own=false;const owned=()=>warn('own','this game keeps its own save with nf:save, so localStorage is kept only until the page closes; keep what should last in that save (/docs/agents/saves).');let leaving=false,stays,queued=false;const flush=()=>{queued=false;send(true)};kept.hooks.changed=()=>{if(own)owned();dirty=true;if(!leaving)soon();else if(!queued){queued=true;queueMicrotask(flush)}};const hide=()=>{if(live&&dirty)send(true)},stay=()=>{clearTimeout(stays);leaving=false;soon()};addEventListener('beforeunload',()=>{leaving=true;clearTimeout(stays);stays=setTimeout(stay,0);hide()});addEventListener('pagehide',()=>{leaving=true;clearTimeout(stays);hide()});addEventListener('pageshow',stay);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')hide()});let holding=true,gating=true,answered=false,parsed=document.readyState!=='loading';const held=[],seen=new WeakSet(),caught=new Set();const runs=script=>{const type=(script.getAttribute('type')??'').trim().toLowerCase();return type===''||type==='module'||/^(text|application)\\/(x-)?(java|ecma)script$/.test(type)||/^text\\/(jscript|livescript|javascript1\\.[0-5])$/.test(type)};const hold=script=>{if(!holding||seen.has(script)||!(script instanceof HTMLScriptElement)||!runs(script))return false;seen.add(script);held.push({script,type:script.getAttribute('type')});script.setAttribute('type','text/nimble-held');return true};const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes){if(node.nodeType!==1)continue;if(node.localName==='script')hold(node);else for(const script of node.getElementsByTagName('script'))hold(script)}});observer.observe(document,{childList:true,subtree:true});addEventListener('beforescriptexecute',event=>{if(hold(event.target))event.preventDefault()},true);const state=Object.getOwnPropertyDescriptor(Document.prototype,'readyState').get;for(const type of['readystatechange','DOMContentLoaded','load'])addEventListener(type,event=>{if(!gating||!event.isTrusted||type==='load'&&event.target!==document)return;event.stopImmediatePropagation();caught.add(type==='readystatechange'?type+':'+state.call(document):type);if(type==='DOMContentLoaded'){parsed=true;go()}},true);const fake=value=>Object.defineProperty(document,'readyState',{configurable:true,get:()=>value});const module=entry=>(entry.type??'').trim().toLowerCase()==='module';const loose=entry=>entry.script.hasAttribute('async')&&(entry.script.hasAttribute('src')||module(entry));const deferred=entry=>module(entry)||entry.script.hasAttribute('src')&&entry.script.hasAttribute('defer');const ran=new Map();let ids=0;const settle=()=>{for(const resolve of ran.values())resolve();ran.clear()};const run=entry=>{const old=entry.script;if(!old.isConnected)return;const copy=document.createElement('script');for(const attribute of old.attributes)if(attribute.name!=='type')copy.setAttribute(attribute.name,attribute.value);if(entry.type!==null)copy.setAttribute('type',entry.type);const inline=module(entry)&&!copy.hasAttribute('src'),id=ids++;copy.text=inline?'queueMicrotask(()=>window.__nimbleStorageRan?.('+id+'));'+old.text:old.text;seen.add(copy);const waits=!loose(entry)&&(copy.hasAttribute('src')||module(entry));if(!loose(entry))copy.async=false;const done=waits?new Promise(resolve=>{let cap;const end=()=>{ran.delete(id);clearTimeout(cap);resolve()};if(inline){ran.set(id,end);cap=setTimeout(end,3000)}copy.addEventListener('load',end,{once:true});copy.addEventListener('error',end,{once:true})}):undefined;old.replaceWith(copy);return done};let onload=null;const back=()=>{if(onload)window.onload=onload;onload=null};const replay=async()=>{Object.defineProperty(window,'__nimbleStorageRan',{configurable:true,value:id=>ran.get(id)?.()});addEventListener('error',settle);if(document.body?.hasAttribute('onload')&&typeof window.onload==='function'){onload=window.onload;window.onload=null}try{fake('loading');for(const entry of held)if(loose(entry))run(entry);for(const entry of held)if(!loose(entry)&&!deferred(entry)){if(document.body?.contains(entry.script))back();await run(entry)}back();fake('interactive');for(const entry of held)if(!loose(entry)&&deferred(entry))await run(entry)}catch{}finally{back();delete document.readyState;gating=false;delete window.__nimbleStorageRan;removeEventListener('error',settle)}if(caught.has('readystatechange:interactive')){fake('interactive');document.dispatchEvent(new Event('readystatechange'));delete document.readyState}if(caught.has('DOMContentLoaded'))document.dispatchEvent(new Event('DOMContentLoaded',{bubbles:true}));if(caught.has('readystatechange:complete'))document.dispatchEvent(new Event('readystatechange'));if(caught.has('load'))dispatchEvent(new Event('load'))};const go=()=>{if(!holding||!answered||!parsed)return;holding=false;observer.disconnect();Promise.resolve().then(replay)};let loading=post('nf:save:load',{}),retried=false;const limit=setTimeout(()=>{answered=true;go()},2000);addEventListener('message',event=>{const message=event.data;if(!event.isTrusted||event.source!==to||!message||typeof message.type!=='string'||!message.type.startsWith('nf:save:'))return;if(message.session!==session){if(typeof message.session==='string'&&!message.session.startsWith('nf-storage-')){stop();if(!own){own=true;if(kept.items.size)owned()}}return}if(message.requestId===loading){if(message.type!=='nf:save:data'&&message.type!=='nf:save:error')return;if(message.type==='nf:save:error'&&message.code==='RATE_LIMITED'&&!retried){retried=true;loading=null;setTimeout(()=>{loading=post('nf:save:load',{})},Math.max(0,Number(message.retryAfterMs)||0));return}const first=!answered;clearTimeout(limit);answered=true;if(message.type==='nf:save:error')warn('load','the saved localStorage couldn\\u2019t be loaded, so this session\\u2019s changes are kept only until the page closes.');else if(kept.hooks.touched)warn('late','the saved localStorage came after the game had started, so this session\\u2019s changes are kept only until the page closes.');else{const items=message.data===null?{}:itemsOf(message.data);if(items){lease=message.lease;kept.items.clear();for(const key of Object.keys(items))kept.items.set(key,items[key]);live=true;soon()}}if(first)go();return}if(message.type==='nf:save:ack'){if(message.requestId===writing){writing=undefined;soon()}return}if(message.type==='nf:save:error'){if(message.requestId===writing)writing=undefined;if(message.code==='RATE_LIMITED'&&live){dirty=true;soon(Math.max(500,Number(message.retryAfterMs)||0))}else stop(message.code);return}if(message.type==='nf:save:status'&&message.state==='blocked')stop(message.code)});})();";

export function isStorageSave(data) {
  let value;
  try {
    value = JSON.parse(data);
  } catch {
    return false;
  }
  if (!value || typeof value !== "object" || Array.isArray(value) || value.nfLocalStorage !== 1) return false;
  const { items } = value;
  return Boolean(items) && typeof items === "object" && !Array.isArray(items) && Object.values(items).every((item) => typeof item === "string");
}
export const isStorageSession = (session) => typeof session === "string" && session.startsWith(storageSessionPrefix);

export const entryScripts = `<script>{${keptBridgeStorageScript}}</script><script>${keptStorageScript}</script>`;
export const memoryEntryScripts = `<script>{${memoryStorageScript}}</script>`;

const scanned = /\.(?:html?|m?js|cjs)$/i;
export async function usesLocalStorage(files) {
  const page = (path) => Number(/\.html?$/i.test(path));
  let left = 64 * 1024 ** 2;
  for (const [, file] of [...files].filter(([path]) => scanned.test(path)).sort(([a], [b]) => page(b) - page(a))) {
    let bytes;
    try {
      bytes = await readListed(file);
    } catch (failure) {
      if (isChangedFile(failure)) throw failure;
      continue;
    }
    if (bytes.byteLength > left) continue;
    left -= bytes.byteLength;
    if (bytes.includes("localStorage")) return true;
  }
  return false;
}

export function entryAt(bytes) {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
  if (text.startsWith("\xfe\xff") || text.startsWith("\xff\xfe")) return undefined;
  let at = text.startsWith("\xef\xbb\xbf") ? 3 : 0;
  for (;;) {
    at = after(space, text, at);
    const passed = text.startsWith("<!--", at) ? after(comment, text, at) : after(declaration, text, at);
    if (passed !== undefined) {
      at = passed;
      continue;
    }
    const tag = after(openTag, text, at);
    const end = tag === undefined ? undefined : tagEnd(text, tag);
    if (end === undefined) return at;
    if (text.slice(at + 1, at + 5).toLowerCase() === "head") return end;
    at = end;
  }
}
const space = /[\t\n\f\r ]*/y;
const comment = /<!--(?:-?>|[^]*?--!?>)/y;
const declaration = /<(?:[!?]|\/(?![a-z]))[^>]*>/iy;
const openTag = /<(?:html|head)(?=[\t\n\f\r />])/iy;
const between = /[\t\n\f\r /]*/y;
const attributeName = /=?[^\t\n\f\r />=]*/y;
const unquoted = /[^\t\n\f\r >]*/y;
function after(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.test(text) ? pattern.lastIndex : undefined;
}
function tagEnd(text, at) {
  for (;;) {
    at = after(between, text, at);
    if (at >= text.length) return undefined;
    if (text[at] === ">") return at + 1;
    at = after(space, text, after(attributeName, text, at));
    if (text[at] !== "=") continue;
    at = after(space, text, at + 1);
    if (text[at] === '"' || text[at] === "'") {
      const end = text.indexOf(text[at], at + 1);
      if (end < 0) return undefined;
      at = end + 1;
    } else at = after(unquoted, text, at);
  }
}
