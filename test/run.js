const H=require('./harness.js');const {els,pad,writes,sleep,click}=H;
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('PASS',m)}else{fail++;console.log('FAIL',m)}};
const hex=a=>a.map(b=>b.toString(16).padStart(2,'0').toUpperCase()).join('');
(async()=>{
  // load the page script
  new Function(H.code)();
  const log=()=>els.log.textContent;
  // ---- band connect ----
  const band=H.mkDevice('FB-72ED');band.onWrite=(u,d)=>H.v2reply(band,d);H.next=band;
  click('connect');await sleep(150);
  ok(els.bstate&&els.bstate.textContent==='Connected','band connects');
  const bw=writes.filter(w=>w.dev==='FB-72ED');
  ok(Buffer.from(bw[0].d).toString()==='usetheforce...band','band unlock string written first');
  ok(hex(bw[1].d)==='8D0A110000E4D8','version packet bytes correct');
  ok(/firmware 6\.25\.9836/.test(els.binfo.textContent),'band firmware parsed from byte-by-byte reply');
  // real stream packet from the 18:53 log (has escapes? no) -> pitch 13.8
  const pkt='8D0018 02FF415D4E85C0EA6309C16278D4BDF1F06FBE8386103F738750C2000000C0800000C170000050D8'.replace(/ /g,'');
  const C2='00010002-574f-4f20-5370-6865726f2121';
  const feed=()=>{for(const b of Buffer.from(pkt,'hex'))band.char(C2).notify([b])};
  feed();ok(els.pitch.textContent==='14°'&&els.samples.textContent===1,'real stream packet decoded (pitch 14°)');
  // ---- Fix 1: reconnect must not double processing ----
  band.gatt.disconnect();await sleep(20);H.next=band;click('connect');await sleep(150);
  const before=els.samples.textContent;feed();
  ok(els.samples.textContent===before+1,'after reconnect one packet counts once (fix 1)');
  ok((log().match(/Band: disconnected/g)||[]).length===1,'one disconnect logged, not duplicated');
  // escaped packet: data containing 0x8D must be escaped as AB 05
  // ---- droid BB-9E ----
  const gb=H.mkDevice('GB-9987');gb.onWrite=(u,d)=>H.v2reply(gb,d);H.next=gb;
  click('dconnect');await sleep(200);
  ok(els.dstate.textContent==='Connected'&&/BB-9E/.test(els.dinfo.textContent),'BB-9E connects and is recognised');
  const dw=()=>writes.filter(w=>w.dev==='GB-9987'&&w.uuid===C2).map(w=>w.d);
  // Fix 4: pointerup without pointerdown sends nothing
  let n0=dw().length;pad[2].dispatchEvent(new Event('pointerup'));pad[2].dispatchEvent(new Event('pointercancel'));await sleep(50);
  ok(dw().length===n0,'stray pointerup/cancel on an arrow sends no stop (fix 4)');
  // press right (90) and release: drive 60@90 then stop @90
  const pe=t=>{const e=new Event(t);e.pointerId=1;e.preventDefault=()=>{};return e};
  pad[2].dispatchEvent(pe('pointerdown'));await sleep(30);pad[2].dispatchEvent(pe('pointerup'));await sleep(50);
  const drv=dw().filter(d=>d[2]===0x16&&d[3]===0x07);const last2=drv.slice(-2).map(d=>[d[5],(d[6]<<8)|d[7]]);
  ok(JSON.stringify(last2)==='[[60,90],[0,90]]','arrow press drives at 90°, release stops at 90°');
  // Fix 2: stop button keeps the current heading (simulate heading changed by a program)
  els.pcode.value='async function startProgram(){ await roll(137, 50, 0.05); }';
  click('prun');await sleep(400);
  click('stop');await sleep(50);
  const lastDrive=dw().filter(d=>d[2]===0x16&&d[3]===0x07).pop();
  ok(((lastDrive[6]<<8)|lastDrive[7])===137&&lastDrive[5]===0,'Stop keeps heading 137° instead of snapping back (fix 2)');
  // Fix 6: spin timing with 30 ms Bluetooth writes
  H.writeDelay=30;els.pcode.value='async function startProgram(){ await spin(360, 1); }';
  let t0=Date.now();click('prun');while(els.prun.disabled!==false||Date.now()-t0<50)await sleep(20);
  const took=(Date.now()-t0)/1000;ok(took>0.9&&took<1.35,'spin(360,1) takes ~1 s (took '+took.toFixed(2)+' s) (fix 6)');
  H.writeDelay=5;
  // Fix 5a: speak never reports end -> program still finishes
  H.speechEnds=false;els.pcode.value='async function startProgram(){ await speak("hi", true); setMainLed({r:1,g:2,b:3}); }';
  t0=Date.now();click('prun');while(els.prun.disabled!==false||Date.now()-t0<50)await sleep(20);
  const lit=dw().some(d=>d[2]===0x1A&&d[3]===0x0E&&d[7]===1&&d[8]===2&&d[9]===3);
  ok(lit&&Date.now()-t0<3500,'speak without an end event times out and the program continues (fix 5)');
  // Fix 5b: Stop interrupts a long speak
  els.pcode.value='async function startProgram(){ await speak("'+'long '.repeat(60)+'", true); setMainLed({r:9,g:9,b:9}); }';
  t0=Date.now();click('prun');await sleep(200);click('pstop');while(els.prun.disabled!==false)await sleep(20);
  const stopped=Date.now()-t0<800&&!dw().some(d=>d[7]===9&&d[8]===9);ok(stopped&&/Program stopped/.test(log()),'Stop cuts speech and halts the program (fix 5)');
  // Animation proxy still works
  els.pcode.value='async function startProgram(){ await Animation.BB9E.Positive.Greetings.play(); }';
  click('prun');await sleep(150);click('pstop');await sleep(150);
  ok(dw().some(d=>d[2]===0x17&&d[3]===0x05&&d[5]===0&&d[6]===11),'Animation.BB9E.Positive.Greetings.play() sends animation 11');
  // code error shows message, doesn't crash
  els.pcode.value='async function startProgram( { ';click('prun');await sleep(50);
  ok(/Code error/.test(els.perr.textContent),'syntax error shown under the code box');
  // ---- Force control: guided setup and live display ----
  const pose=(p,r,g=0)=>{const d=new DataView(new ArrayBuffer(36));[p,r,0,0,0,0,g,0,0].forEach((v,i)=>d.setFloat32(i*4,v,false));
    const b=[0x00,0x18,0x02,0xFF,...new Uint8Array(d.buffer)];b.push(0xFF-(b.reduce((x,y)=>x+y,0)&0xFF));
    const o=[0x8D];for(const x of b)[0x8D,0xD8,0xAB].includes(x)?o.push(0xAB,x&0x77):o.push(x);o.push(0xD8);band.char(C2).notify(o)};
  const hold=async(p,r,ms=750,g=0)=>{for(let t=Date.now();Date.now()-t<ms;){pose(p,r,g);await sleep(50)}};
  const drives=()=>dw().filter(d=>d[2]===0x16&&d[3]===0x07);
  const nd=drives().length;
  els.fswap.checked=false;click('fsetup');
  await hold(5,170,300,200);ok(/Hold your arm still/.test(els.fguide.textContent),'setup waits while the arm is moving');
  await hold(5,170);ok(/FORWARD/.test(els.fguide.textContent),'setup asks for forward once still');
  await hold(5,-155);ok(/Return/.test(els.fguide.textContent),'forward learned across the ±180° wrap');
  await hold(5,170);ok(/RIGHT/.test(els.fguide.textContent),'setup asks for right after levelling');
  await hold(5,-155);ok(/same motion/.test(els.fguide.textContent),'same motion for right is refused');
  await hold(5,170);await hold(-30,170);
  ok(/Done/.test(els.fguide.textContent)&&els.fswap.checked&&!els.finvp.checked&&els.finvr.checked,'setup learns axes and directions');
  ok(drives().length===nd,'droid never moves during setup');
  click('fgo');await hold(20,175,150,200);
  ok(els.fnow.textContent==='Hold still…'&&drives().length===nd,'Start waits for a still arm');
  await hold(20,175,150);ok(els.fnow.textContent==='Holding still'&&drives().pop()[5]===0,'Start makes the current position neutral');
  await hold(20,-155,150);ok(els.fnow.textContent==='Forward'&&drives().pop()[5]>0&&drives().pop()[8]===0,'learned forward drives forward');
  await hold(-15,-155,150);ok(els.fnow.textContent==='Forward + turning right','live display shows both motions');
  const h0=parseInt(els.fhead.textContent);await hold(-15,175,300);
  ok(els.fnow.textContent==='Turning right'&&((parseInt(els.fhead.textContent)-h0+360)%360)>10,'learned right turns the heading clockwise');
  await hold(55,145,150);ok(els.fnow.textContent==='Backward + turning left'&&drives().pop()[8]===1,'opposite motions go backward and left');
  click('fgo');await sleep(50);ok(els.fnow.textContent==='Off'&&drives().pop()[5]===0,'stopping Force control stops the droid');
  // Fix 3: disconnect sends stop before cutting the link
  click('ddisc');await sleep(100);
  const lastW=writes.filter(w=>w.dev==='GB-9987').pop();
  ok(lastW.d[2]===0x16&&lastW.d[3]===0x07&&lastW.d[5]===0&&lastW.t<=gb.disconnectedAt,'Disconnect sends stop first, then disconnects (fix 3)');
  // ---- BB-8 (older protocol) ----
  const bb=H.mkDevice('BB-1234');bb.onWrite=(u,d)=>{if(u==='22bb746f-2ba1-7554-2d6f-726568705327')H.v1reply(bb,d)};H.next=bb;
  click('dconnect');await sleep(200);
  const w8=writes.filter(w=>w.dev==='BB-1234');
  ok(Buffer.from(w8[0].d).toString()==='011i3','BB-8 unlock 011i3 written');
  ok(/BB-8/.test(els.dinfo.textContent)&&/firmware 4\.5/.test(els.dinfo.textContent),'BB-8 version reply reassembled from 2 chunks');
  pad[0].dispatchEvent(pe('pointerdown'));await sleep(30);
  const r8=writes.filter(w=>w.dev==='BB-1234'&&w.uuid==='22bb746f-2ba1-7554-2d6f-726568705327').pop().d;
  const chk=0xFF-(r8.slice(2,-1).reduce((a,b)=>a+b,0)&0xFF);
  ok(r8[0]===0xFF&&r8[1]===0xFF&&r8[2]===2&&r8[3]===0x30&&r8[5]===6&&r8[6]===60&&r8[r8.length-1]===chk,'BB-8 roll packet: FF FF 02 30 seq 06 … checksum ok');
  pad[0].dispatchEvent(pe('pointerup'));await sleep(30);
  ok(!/error|failed/i.test(log().split('BB-1234').pop()||''),'no errors logged for BB-8 session');
  console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e);process.exit(2)});
