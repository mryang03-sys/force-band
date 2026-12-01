// Fake DOM + fake Web Bluetooth to exercise index.html's script in Node
const fs=require('fs');
const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const els={};
function mkEl(id){const t=new EventTarget();Object.assign(t,{id,value:'',textContent:'',disabled:false,dataset:{},style:{},checked:false,
  classList:{s:new Set(),toggle(c,on){on===undefined?(this.s.has(c)?this.s.delete(c):this.s.add(c)):(on?this.s.add(c):this.s.delete(c))},add(c){this.s.add(c)},remove(c){this.s.delete(c)},contains(c){return this.s.has(c)}},
  querySelectorAll:()=>[],setPointerCapture(){},closest(){return null},scrollTop:0,scrollHeight:0});
  let ih='';Object.defineProperty(t,'innerHTML',{get:()=>ih,set:v=>{ih=v}});return t}
const defaults={rate:'250',spd:'60',thr:'400',fthr:'800',fmax:'80',fdz:'12',fanim:'11',pcode:''};
global.document={getElementById:id=>els[id]||(els[id]=Object.assign(mkEl(id),{value:defaults[id]??''})),
  querySelectorAll:sel=>sel.includes('.pad')?pad:[]};
const pad=[0,270,90,180].map(h=>{const b=mkEl('pad'+h);b.dataset.h=String(h);return b});
global.localStorage={getItem:()=>null,setItem(){}};
let speechEnds=false;
global.SpeechSynthesisUtterance=function(t){this.t=t};
global.speechSynthesis={spoken:[],speak(u){this.spoken.push(u.t);if(speechEnds)setTimeout(()=>u.onend&&u.onend(),20)},cancel(){this.cancelled=(this.cancelled||0)+1}};
// ---- fake devices ----
const writes=[];let WRITE_DELAY=5;
function sum(a){return a.reduce((x,y)=>x+y,0)}
function mkChar(dev,uuid){const c=new EventTarget();c.uuid=uuid;
  c.notify=bytes=>{c.value=new DataView(new Uint8Array(bytes).buffer);c.dispatchEvent(new Event('characteristicvaluechanged'))};
  c.startNotifications=async()=>{};
  c.writeValueWithResponse=async d=>{d=Array.from(d);writes.push({dev:dev.name,uuid,d,t:Date.now()});await new Promise(r=>setTimeout(r,WRITE_DELAY));dev.onWrite&&dev.onWrite(uuid,d)};
  return c}
function mkDevice(name){const dev=new EventTarget();dev.name=name;const chars={};
  dev.char=u=>chars[u]||(chars[u]=mkChar(dev,u));
  dev.gatt={connected:false,async connect(){this.connected=true;return this},disconnect(){this.connected=false;dev.disconnectedAt=Date.now();dev.dispatchEvent(new Event('gattserverdisconnected'))},
    async getPrimaryService(s){if(s==='battery_service')throw new Error('no battery');return{getCharacteristic:async u=>dev.char(u)}}};
  return dev}
let nextDevice=null;
Object.defineProperty(globalThis,'navigator',{value:{bluetooth:{requestDevice:async()=>nextDevice},clipboard:{writeText:async()=>{}}},configurable:true,writable:true});
// v2 auto-replies: ok response, one byte per notification (like the real band)
function v2reply(dev,d){const C2='00010002-574f-4f20-5370-6865726f2121';if(dev.name.startsWith('BB-'))return;
  if(d[0]!==0x8D)return;const body=d.slice(1,-2);const [flags,did,cid,seq]=body;const extra=did===0x11?[0,6,0,25,0x26,0x6C]:[];
  const r=[0x09,did,cid,seq,0,...extra];r.push(0xFF-(sum(r)&0xFF));for(const b of [0x8D,...r,0xD8])dev.char(C2).notify([b])}
function v1reply(dev,d){const RSP='22bb746f-2ba6-7554-2d6f-726568705327';const seq=d[4];const data=d[2]===0&&d[3]===2?[1,2,3,4,5,6,7,8]:[];
  const r=[0,seq,data.length+1,...data];r.push(0xFF-(sum(r)&0xFF));const all=[0xFF,0xFF,...r];
  dev.char(RSP).notify(all.slice(0,4));dev.char(RSP).notify(all.slice(4))}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const click=(id,type='click')=>els[id].dispatchEvent(new Event(type));
module.exports={code,els,pad,writes,mkDevice,v2reply,v1reply,sleep,click,set next(d){nextDevice=d},get next(){return nextDevice},set speechEnds(v){speechEnds=v},set writeDelay(v){WRITE_DELAY=v}};
