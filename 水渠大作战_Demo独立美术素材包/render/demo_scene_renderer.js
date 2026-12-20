// Extracted directly from the latest user's playable Demo, with a DOM-free adapter.
// All coordinates and drawing colors are retained. The optional clean background skips frame/source.
function createDemoRenderer({canvas,baseCanvas,imageMap,signFont="6px sans-serif"}) {
 const img=imageMap; let S={};const W=260,bx=59;let H=264,by=47,tile=30,boardW=180,ctx=canvas.getContext('2d');
 function key(r,c){return r+','+c}
 function configure({index=1,n=6,sourceRow=2,height=264,terrain={},pipes={},wet=[]}={}){
  S={index,level:{n,sourceRow},terrain,pipes,wet:new Set(wet)};
  H=height;tile=Math.floor(180/n);boardW=tile*n;by=Math.floor((H-boardW)/2)-6;
  canvas.width=W;canvas.height=H;baseCanvas.width=W;baseCanvas.height=H;
  ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;return layout();
 }
 function layout(){return {width:W,height:H,boardX:bx,boardY:by,tileSize:tile,rows:S.level.n,cols:S.level.n,boardWidth:boardW,sourceRow:S.level.sourceRow,sourceCenterY:by+S.level.sourceRow*tile+tile/2};}
function rng(seed){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}}
function imgFit(c,k,x,y,w,h){let im=img[k];if(!im)return;let nw=im.naturalWidth||im.width,nh=im.naturalHeight||im.height;if(!nw||!nh)return;let scale=Math.min(w/nw,h/nh),iw=Math.round(nw*scale),ih=Math.round(nh*scale);c.drawImage(im,Math.round(x+(w-iw)/2),Math.round(y+(h-ih)/2),iw,ih)}
function fill(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h)}
function pixelPlant(c,x,y,color='#66823e'){fill(c,'#435a35',x,y+2,1,3);fill(c,color,x-2,y,2,2);fill(c,color,x+1,y-1,2,2);fill(c,'#9bb255',x,y-2,1,3)}
function rock(c,x,y,s){const p=(a,b)=>[x+Math.round(a*s),y+Math.round(b*s)];function poly(points,color){c.fillStyle=color;c.beginPath();points.forEach(([a,b],i)=>{let [px,py]=p(a,b);i?c.lineTo(px,py):c.moveTo(px,py)});c.closePath();c.fill()}poly([[.11,.69],[.14,.27],[.36,.12],[.72,.12],[.92,.36],[.86,.78],[.56,.91],[.25,.83]],'#4b4d43');poly([[.2,.6],[.22,.29],[.39,.18],[.67,.18],[.81,.36],[.72,.59],[.45,.7]],'#a39d87');poly([[.2,.6],[.45,.7],[.72,.59],[.81,.36],[.82,.73],[.55,.81],[.28,.75]],'#777669');poly([[.22,.29],[.39,.18],[.67,.18],[.55,.33],[.29,.42]],'#c1b8a0');fill(c,'#93977b',x+Math.floor(s*.48),y+Math.floor(s*.43),Math.max(1,Math.floor(s*.10)),2)}
function buildBase(options={}){
 const c=baseCanvas.getContext('2d');c.imageSmoothingEnabled=false;let rand=rng(56+S.index*23);
 fill(c,'#79984d',0,0,W,H);
 const grass=['#73904a','#809f54','#688b44','#91ab5a','#62823d'];
 for(let i=0;i<5200;i++){let x=Math.floor(rand()*W),y=Math.floor(rand()*H);fill(c,grass[Math.floor(rand()*grass.length)],x,y,1+Math.floor(rand()*3),1+Math.floor(rand()*2))}
 // irregular pale footpath behind the plot
 for(let y=0;y<H;y++){let left=19+Math.round(5*Math.sin(y/25));fill(c,'#8a844d',left-2,y,16,1);fill(c,'#bea36e',left,y,12,1);fill(c,'#cbb781',left+2,y,8,1)}
 for(let x=0;x<W;x++){let y=H-25+Math.round(4*Math.sin(x/31));fill(c,'#988654',x,y-1,1,13);fill(c,'#c6aa77',x,y+1,1,9);fill(c,'#e0c48e',x,y+3,1,4)}
 for(let i=0;i<130;i++){let x=Math.floor(rand()*W),y=H-22+Math.round(4*Math.sin(x/31)+rand()*6);fill(c,i%2?'#ad9668':'#d5bc8a',x,y,1,1)}
 // border forest and cottage accents from supplied sprites
 for(const [x,y,s] of [[-13,-10,54],[24,-8,48],[66,-18,43],[203,-14,57],[235,13,35],[-18,H-65,47],[232,H-40,45],[2,H-31,34]]){fill(c,'#5c763e',x+6,y+s-9,s-12,5);imgFit(c,'tree',x,y,s,s)}
 imgFit(c,'house',113,-7,46,44);
 if(H>300){
  imgFit(c,'tree',3,by-58,46,46);imgFit(c,'tree',210,by-55,43,43);
  // small kitchen garden above the main plot
  fill(c,'#6a593a',90,by-38,81,25);fill(c,'#a78652',92,by-36,77,21);
  for(let j=0;j<3;j++){fill(c,'#7d5d39',94,by-34+j*6,73,4);for(let xx=97;xx<165;xx+=7)pixelPlant(c,xx,by-32+j*6,'#8fb05b')}
  // orchard and stone trail below the playing field
  let ly=by+boardW+21;
  imgFit(c,'tree',58,ly,38,38);imgFit(c,'tree',98,ly+8,32,32);imgFit(c,'tree',205,ly,35,35);
  for(let xx=140;xx<196;xx+=8)rock(c,xx,ly+16+Math.floor(Math.sin(xx)*3),6);
 }
 for(let i=0;i<90;i++){let x=Math.floor(rand()*W),y=Math.floor(rand()*H);if(x>bx-7&&x<bx+boardW+7&&y>by-7&&y<by+boardW+7)continue;if(i%4===0)pixelPlant(c,x,y);else if(i%7===0){fill(c,'#eee2a1',x,y,2,2);fill(c,'#deac55',x+1,y+1,1,1)}}
 if(options.frame!==false) drawFrame(c); if(options.source!==false) drawSource(c);
 // bottom decorative raised terrain and well away from grid
 imgFit(c,'spring',60,H-26,22,22);imgFit(c,'high',178,H-26,22,20);imgFit(c,'dry',202,H-20,13,13);rock(c,42,H-34,13);
}
function drawPipe(c,mask,x,y,s,wet=false,phase=0,pre=false){
 const cx=x+Math.floor(s/2),cy=y+Math.floor(s/2),outer=Math.max(7,Math.floor(s*.42)),inner=Math.max(3,Math.floor(s*.23)),o=Math.floor(outer/2),i=Math.floor(inner/2);
 function piece(w,color){let h=Math.floor(w/2);fill(c,color,cx-h,cy-h,w,w);if(mask&1)fill(c,color,cx-h,y,w,cy-y+1);if(mask&2)fill(c,color,cx,cy-h,x+s-cx,w);if(mask&4)fill(c,color,cx-h,cy,w,y+s-cy);if(mask&8)fill(c,color,x,cy-h,cx-x+1,w)}
 piece(outer+2,'#513d2b');piece(outer,'#966136');piece(outer-3,'#d4aa70');piece(inner+2,'#72502e');piece(inner,wet?'#369ab2':'#55442e');
 if(wet){piece(Math.max(1,inner-2),'#79d5e0');let t=phase%Math.max(1,Math.floor(s/2));if(mask&1)fill(c,'#c6f2e5',cx,Math.max(y,cy-i-t),1,3);if(mask&2)fill(c,'#d2f8ef',Math.min(x+s-3,cx+t),cy,3,1);if(mask&4)fill(c,'#c6f2e5',cx,Math.min(y+s-3,cy+t),1,3);if(mask&8)fill(c,'#d2f8ef',Math.max(x,cx-t),cy,3,1)}
 if(pre){fill(c,'#403c2b',x+s-6,y+2,4,4);fill(c,'#dad4ab',x+s-5,y+3,2,2)}
}
function draw(phase=0){
 if(!S.level)return;ctx.imageSmoothingEnabled=false;ctx.drawImage(baseCanvas,0,0);
 let n=S.level.n,rnd=rng(504+S.index);
 for(let r=0;r<n;r++)for(let col=0;col<n;col++){let k=key(r,col),x=bx+col*tile,y=by+r*tile,t=S.terrain[k],wet=S.wet.has(k);
  fill(ctx,wet?'#577b49':'#a27648',x,y,tile,tile);
  fill(ctx,wet?'#7e9c57':'#c1965e',x+1,y+1,tile-2,tile-2);
  // ordered tilled rows with texture
  for(let j=3;j<tile-2;j+=5){fill(ctx,wet?'#638448':'#ad7c4b',x+2,y+j,tile-4,1);fill(ctx,wet?'#8ca968':'#d7aa6a',x+2,y+j+1,tile-4,1)}
  for(let q=0;q<Math.floor(tile*1.5);q++){let xx=x+2+Math.floor(rnd()*(tile-4)),yy=y+2+Math.floor(rnd()*(tile-4));fill(ctx,wet?(q%2?'#547640':'#a1b969'):(q%2?'#a67949':'#e0b576'),xx,yy,1,1)}
  if(t==='tree'||t==='house'){fill(ctx,'#718f4e',x+1,y+1,tile-2,tile-2);imgFit(ctx,t,x+1,y+1,tile-2,tile-2)}
  else if(t==='rock'){rock(ctx,x+2,y+2,tile-4)}
  else if(wet){pixelPlant(ctx,x+4,y+4,'#b6cf71');pixelPlant(ctx,x+tile-5,y+tile-7,'#a8c265')}
  const p=S.pipes[k];if(p)drawPipe(ctx,p.mask,x,y,tile,wet,phase,p.source==='pre')
 }
}

function drawFrame(c){
 // frame: posts and old timber
 fill(c,'#4c5836',bx-5,by-5,boardW+10,boardW+10);fill(c,'#89603b',bx-3,by-3,boardW+6,boardW+6);fill(c,'#b98c52',bx-2,by-2,boardW+4,boardW+4);
 // small bottom fence along cultivated field
 for(let x=bx-4;x<=bx+boardW+4;x+=12){fill(c,'#5c432e',x,by+boardW+5,3,10);fill(c,'#b3834e',x,by+boardW+4,2,8)}
 fill(c,'#795533',bx-4,by+boardW+7,boardW+9,2);fill(c,'#a87742',bx-4,by+boardW+6,boardW+9,1);
}
function drawSource(c){
 // outside reservoir: permanent water source, no grid cell consumed
 const sy=by+S.level.sourceRow*tile+tile/2;fill(c,'#4e5437',2,sy-17,54,36);imgFit(c,'pool',3,sy-20,46,40);
 fill(c,'#603f2e',43,sy-5,bx-43,10);fill(c,'#c79959',43,sy-4,bx-43,8);fill(c,'#285970',43,sy-2,bx-43,4);fill(c,'#72c9d5',43,sy-1,bx-43,2);
 // labels outside playfield via tiny wooden sign
 fill(c,'#674a30',13,sy+21,3,10);fill(c,'#694d32',4,sy+14,24,10);fill(c,'#e6c68c',5,sy+15,22,7);c.fillStyle='#573d29';c.font=signFont;c.textAlign='center';c.fillText('水源',16,sy+21);
}

 function updateState({terrain,pipes,wet}={}){if(terrain)S.terrain=terrain;if(pipes)S.pipes=pipes;if(wet)S.wet=new Set(wet);}
 return {configure,layout,buildBase,draw,drawFrame,drawSource,drawPipe,pixelPlant,rock,updateState};
}
if(typeof module!=='undefined') module.exports={createDemoRenderer};
