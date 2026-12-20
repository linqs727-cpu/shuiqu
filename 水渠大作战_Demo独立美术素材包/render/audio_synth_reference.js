// Reference H5 implementation; depends on P.soundEnabled, DOM, and Web Audio. Native game should use WAV/audio adapter.
// Original, offline pixel-game sound design. No downloaded audio, music or network calls.
// AudioContext is created/resumed only following a user gesture. No autoplay.
const SFX=(()=>{
 let audio=null,master=null,noiseBuffer=null,water=null,muted=false,resuming=null,generation=0;
 const active=new Set(),recent=new Map();
 const available=()=>typeof P!=='undefined'&&P.soundEnabled!==false&&!document.hidden;
 const PLAY_VOLUME=.45;
 function unlock(){
  if(!available())return;
  try{
   if(!audio){
    const AC=typeof window!=='undefined'&&(window.AudioContext||window.webkitAudioContext);
    if(!AC)return;
    audio=new AC();master=audio.createGain();master.gain.value=PLAY_VOLUME;
    const limiter=audio.createDynamicsCompressor();
    limiter.threshold.value=-16;limiter.knee.value=12;limiter.ratio.value=4;limiter.attack.value=.004;limiter.release.value=.15;
    master.connect(limiter);limiter.connect(audio.destination);
    noiseBuffer=audio.createBuffer(1,Math.ceil(audio.sampleRate*2),audio.sampleRate);
    const data=noiseBuffer.getChannelData(0);let seed=9137;
    for(let i=0;i<data.length;i++){seed=(seed*1664525+1013904223)>>>0;data[i]=(seed/4294967296)*2-1}
   }
   if((audio.state==='suspended'||audio.state==='interrupted')&&!resuming){
    resuming=audio.resume().catch(()=>{}).finally(()=>{resuming=null});
   }
  }catch(e){/* Audio never blocks gameplay. */}
 }
 function ready(){return !!audio&&!!master&&!muted&&available()&&audio.state==='running'}
 function source(node){active.add(node);node.onended=()=>{active.delete(node);try{node.disconnect()}catch(e){}};return node}
 function cleanup(node,...links){const ended=node.onended;node.onended=()=>{ended?.();for(const link of links){try{link.disconnect()}catch(e){}}}}
 function tone(t,from,to,dur,amp=.1,type='triangle',attack=.006){
  const o=source(audio.createOscillator()),g=audio.createGain();o.type=type;
  o.frequency.setValueAtTime(from,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,to),t+dur);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(amp,t+attack);
  g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  o.connect(g);g.connect(master);cleanup(o,g);o.start(t);o.stop(t+dur+.015);
 }
 function noise(t,dur,amp,fc=1000,type='bandpass',q=.8,fade=.006){
  const n=source(audio.createBufferSource()),f=audio.createBiquadFilter(),g=audio.createGain();
  n.buffer=noiseBuffer;f.type=type;f.frequency.value=fc;f.Q.value=q;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(amp,t+fade);
  g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  n.connect(f);f.connect(g);g.connect(master);cleanup(n,f,g);n.start(t,Math.random()*.8);n.stop(t+dur+.015);
 }
 function bell(t,hz,d=.23,a=.13){
  tone(t,hz,hz*.994,d,a,'sine');
  tone(t,hz*2.01,hz*2,d*.65,a*.28,'sine');
 }
 // Each cue is short, tactile and deliberately different from the others.
 const cues={
  click(t){noise(t,.035,.075,1450,'bandpass',1.2);tone(t,520,310,.055,.065)},
  select(t){tone(t,440,540,.075,.067);tone(t+.035,660,660,.075,.04,'sine')},
  place(t){noise(t,.075,.13,680,'lowpass',.7);tone(t,198,108,.09,.18);tone(t+.035,470,360,.055,.067,'triangle')},
  undo(t){tone(t,300,490,.09,.1);tone(t+.045,620,820,.095,.09);noise(t,.045,.035,1600)},
  discard(t){noise(t,.15,.11,1300,'bandpass',.8);tone(t+.065,280,115,.10,.11);},
  invalid(t){tone(t,183,140,.10,.09,'triangle');noise(t,.035,.055,530,'lowpass')},
  start(t){bell(t,392,.15,.10);bell(t+.09,523.25,.2,.13);bell(t+.18,659.25,.22,.11)},
  flowStart(t){noise(t,.15,.09,800,'bandpass',.65);tone(t,180,120,.13,.11);bell(t+.06,587.33,.17,.08)},
  // Warm, brief marimba-like success and a gentler, lower-pitched failure cue.
  win(t,stars=1){[523.25,659.25,783.99].forEach((hz,i)=>bell(t+i*.095,hz,.29,.14));bell(t+.32,1046.5,.36,.12);if(stars>=2)bell(t+.43,1318.51,.32,.08);if(stars===3){bell(t+.52,1567.98,.35,.085);tone(t+.50,523.25,523.25,.35,.05,'triangle')}},
  fail(t){bell(t,392,.19,.105);bell(t+.15,329.63,.22,.09);bell(t+.31,261.63,.36,.085)},
  coin(t){bell(t,1046.5,.13,.13);bell(t+.085,1567.98,.23,.12);bell(t+.15,2093,.22,.065)},
  gift(t){[587.33,739.99,880,1174.66].forEach((hz,i)=>bell(t+i*.075,hz,.24,.095))},
  clock(t){tone(t,660,640,.07,.075,'sine');noise(t,.04,.04,1300,'bandpass')},
  time(t){bell(t,523.25,.18,.1);bell(t+.095,783.99,.21,.105);bell(t+.19,1046.5,.25,.08)},
  bomb(t){noise(t,.31,.25,450,'lowpass',.8,.003);noise(t+.035,.15,.078,1250,'bandpass');tone(t,115,42,.25,.14,'triangle')},
  turn(t){noise(t,.065,.07,1250);tone(t,320,510,.075,.08);tone(t+.08,510,440,.10,.09)},
  shuffle(t){for(let i=0;i<4;i++){noise(t+i*.045,.07,.07,1100+i*270);tone(t+i*.045,240+i*70,180+i*60,.045,.045)}bell(t+.22,698.46,.14,.07)},
  hint(t){bell(t,783.99,.18,.09);bell(t+.10,987.77,.26,.10)},
  cross(t){cues.place(t);bell(t+.08,659.25,.17,.09);bell(t+.15,880,.18,.07)},
  revive(t){[329.63,440,523.25,659.25,880].forEach((hz,i)=>bell(t+i*.085,hz,.24,.11));},
 };
 function play(name,detail){
  if(!cues[name]||!available())return;
  if(!ready()){
   // A browser may finish resuming sound just after the first click handler.
   if(resuming){const stamp=performance.now(),epoch=generation;resuming.then(()=>{if(epoch===generation&&performance.now()-stamp<350&&ready())play(name,detail)})}
   return;
  }
  try{
   const now=audio.currentTime,interval=name==='invalid'?.16:name==='click'?.055:name==='place'?.045:.06;
   if(now-(recent.get(name)??-100)<interval)return;
   recent.set(name,now);cues[name](now+.008,detail);
  }catch(e){/* Ignore unavailable/busy audio hardware. */}
 }
 // A sustained, quietly bubbling flow accompanies (and ends with) the actual water animation.
 function startWater(seconds){
  stopWater();if(!ready())return;
  try{
   const t=audio.currentTime+.008,end=t+Math.max(.3,Math.min(3.1,seconds));
   const n=source(audio.createBufferSource()),f=audio.createBiquadFilter(),g=audio.createGain();
   const lfo=source(audio.createOscillator()),lfoDepth=audio.createGain();
   n.buffer=noiseBuffer;n.loop=true;f.type='bandpass';f.Q.value=.65;f.frequency.value=1075;
   lfo.type='sine';lfo.frequency.value=2.8;lfoDepth.gain.value=265;lfo.connect(lfoDepth);lfoDepth.connect(f.frequency);
   g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.105,t+.12);
   g.gain.setValueAtTime(.105,Math.max(t+.13,end-.17));g.gain.linearRampToValueAtTime(.0001,end);
   n.connect(f);f.connect(g);g.connect(master);cleanup(n,f,g);cleanup(lfo,lfoDepth);n.start(t);lfo.start(t);n.stop(end+.025);lfo.stop(end+.025);
   water={n,lfo,g};
   for(let i=0;i<Math.ceil(seconds/.25);i++){
    const when=t+.09+i*.24;if(when+.13>end)break;
    tone(when,340+(i%4)*120,620+(i%4)*95,.12,.035,'sine');
   }
  }catch(e){}
 }
 function stopWater(){
  if(!water||!audio)return;const w=water;water=null;
  try{const t=audio.currentTime;w.g.gain.cancelScheduledValues(t);w.g.gain.setTargetAtTime(.0001,t,.018);w.n.stop(t+.065);w.lfo.stop(t+.065)}catch(e){}
 }
 function halt(){
  generation++;stopWater();for(const n of active){try{n.stop()}catch(e){}}active.clear();recent.clear();
 }
 function applySetting(){
  muted=P.soundEnabled===false;
  if(muted){halt();if(master)master.gain.value=0}
  else{unlock();if(master)master.gain.value=PLAY_VOLUME}
 }
 return {unlock,play,startWater,stopWater,halt,applySetting};
})();
const ITEM_CUE={time:'time',bomb:'bomb',cross:'cross',hammer:'undo',rotate:'turn',cart:'shuffle',compass:'hint',shi:'bomb',ten:'cross',real:'turn'};
// Delegated click feedback keeps newly rendered village/shop/modal buttons covered.
// Board/actions/items get their own meaningful sound only when the action actually occurs.
function uiSound(e){
 SFX.unlock();
 const b=e.target?.closest?.('button');if(!b||b.disabled)return;
 if(b.matches('.cellbtn,.act,.item,#skillButton,#currentSlot,#settingSound,#expandBag,#testCoins,[data-buy]'))return;
 SFX.play('click');
}
document.addEventListener('pointerup',SFX.unlock,true);
document.addEventListener('keydown',SFX.unlock,true);
document.addEventListener('click',uiSound,true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)SFX.halt()});

const W=260,bx=59;let H=264,by=47;
let tile=30,boardW=180;
