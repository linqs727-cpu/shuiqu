// ============================================================
// ScenePainter —— 十关差异化场景绘制器（移植自 Demo 第20版 chapter_renderer.js）
// 逻辑宽 260，由 GameRenderer 最近邻放大到 390；底图按关卡/高度缓存到 baseCanvas
// 支持 biome 场景、非农田 void、四向外部水池、泉眼、干裂田、土坎、奖励池
// 仅负责场景底图/田格/管件/水流/维修形状预览；交互与提示叠层由 GameRenderer 绘制
// ============================================================
function sourceEntries(l){return l.sources||[l.source||{side:'W',row:l.sourceRow,col:0}]}
function sceneGeometry(level,height){
 const vertical=sourceEntries(level).some(s=>s.side==='N'||s.side==='S');
 const max=level.bonusRow!=null?168:180;
 const tile=Math.floor(max/level.n),boardW=tile*level.n;
 const bx=level.id===1?59:Math.floor((260-boardW)/2);
 const H=Math.max(vertical?302:264,height||0);
 const by=Math.floor((H-boardW)/2)-(vertical?0:6);
 return {width:260,height:H,boardX:bx,boardY:by,tileSize:tile,rows:level.n,cols:level.n,boardWidth:boardW,vertical};
}
function createScenePainter({baseCanvas,imageMap}){
 const img=imageMap||{};let S={};let ctx=baseCanvas?baseCanvas.getContext('2d'):null;
const MAP_REVISION=2;
const DIRS=[{name:'N',dr:-1,dc:0,bit:1,opp:4},{name:'E',dr:0,dc:1,bit:2,opp:8},{name:'S',dr:1,dc:0,bit:4,opp:1},{name:'W',dr:0,dc:-1,bit:8,opp:2}];
const W=260;let bx=59,H=264,by=47;
let tile=30,boardW=180;
function key(r,c){return r+','+c}function pos(k){return k.split(',').map(Number)}
const TILE_LABELS={void:'非农田区域',tree:'树木',house:'房屋',rock:'石块',dry:'干裂田地',spring:'额外泉眼',high:'高地土坎'};
const TILE_INFO={void:['','非农田','草地、溪流、山地等不可铺渠，不计灌溉率'],tree:['tree','树木','固定障碍，不可爆破'],house:['house','房屋','固定障碍，不可爆破'],rock:['rock','石块','炸药或阿石可清除'],dry:['dry','干裂田','可铺设，通水恢复绿意'],spring:['spring','泉眼','向相邻四方向供水，泉眼格直接灌溉'],high:['high','高地土坎','固定障碍，绕行，不可爆破'],bonus:['pool','奖励蓄水池','连接右侧出口 +80 分，不影响普通通关']};
function blockedTerrain(t){return !!t&&t!=='dry'}
function landCount(level,terrain){return level.n*level.n-Object.values(terrain).filter(t=>blockedTerrain(t)&&t!=='spring').length}
function levelTerrain(level,assisted=false){const terrain={};for(let r=0;r<level.n;r++)for(let c=0;c<level.n;c++)if(level.shape?.[r]?.[c]==='.')terrain[key(r,c)]='void';let rocks=0;for(const [r,c,t] of level.blocks){if(assisted&&t==='rock'&&rocks++%2===0)continue;terrain[key(r,c)]=t}return terrain}
function terrainSummary(l){return l.theme||({1:'基础水渠',2:'树木·房屋·石块',3:'多障碍·较大田地'}[l.id]||'农田')}
function sourceEntries(l){return l.sources||[l.source||{side:'W',row:l.sourceRow,col:0}]}
function sourceBit(side){return DIRS.find(d=>d.name===side).bit}
function difficultyLabel(l){return '难度 '+('★'.repeat(l.difficulty||1))+('☆'.repeat(5-(l.difficulty||1)))}
function actualFarmLabel(l){const t=levelTerrain(l);return '可灌溉 '+landCount(l,t)+' 格'}
function layoutGeometry(level,height){
 const vertical=sourceEntries(level).some(s=>s.side==='N'||s.side==='S');
 const max=level.bonusRow!=null?168:180;
 tile=Math.floor(max/level.n);boardW=tile*level.n;
 bx=level.id===1?59:Math.floor((W-boardW)/2);
 H=Math.max(vertical?302:264,height);by=Math.floor((H-boardW)/2)-(vertical?0:6);
}
function inside(r,c){return r>=0&&c>=0&&r<S.level.n&&c<S.level.n}
function rng(seed){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}}
function solution(level,terrain){
 const visited=new Set(),nodes=new Map(),order=[];
 function valid(r,c){return r>=0&&c>=0&&r<level.n&&c<level.n&&!blockedTerrain(terrain[key(r,c)])}
 function visit(r,c,fromBit){const k=key(r,c);if(!valid(r,c)||visited.has(k))return;visited.add(k);nodes.set(k,fromBit);order.push(k);
  for(const d of (level.walkOrder||'ESWN').split('').map(name=>DIRS.find(x=>x.name===name))){let nr=r+d.dr,nc=c+d.dc,nk=key(nr,nc);if(!valid(nr,nc)||visited.has(nk))continue;nodes.set(k,nodes.get(k)|d.bit);visit(nr,nc,d.opp)}
 }
 for(const src of sourceEntries(level))visit(src.row,src.col,sourceBit(src.side));
 for(const [k,t] of Object.entries(terrain))if(t==='spring'){let [r,c]=pos(k);for(const d of DIRS)visit(r+d.dr,c+d.dc,d.opp)}
 if(level.bonusRow!=null){const k=key(level.bonusRow,level.n-1);if(nodes.has(k))nodes.set(k,nodes.get(k)|2)}
 for(const k of order){let m=nodes.get(k);if((m&(m-1))===0){let [r,c]=pos(k),choices=DIRS.filter(d=>!(m&d.bit));let d=choices.find(d=>r+d.dr<0||c+d.dc<0||r+d.dr>=level.n||c+d.dc>=level.n)||choices[0];nodes.set(k,m|d.bit)}}
 return {nodes,order}
}
function imgFit(c,k,x,y,w,h){let im=img[k];if(!im||im.complete===false||!(im.naturalWidth||im.width))return;const iw0=im.naturalWidth||im.width,ih0=im.naturalHeight||im.height;let scale=Math.min(w/iw0,h/ih0),iw=Math.round(iw0*scale),ih=Math.round(ih0*scale);c.drawImage(im,Math.round(x+(w-iw)/2),Math.round(y+(h-ih)/2),iw,ih)}
function fill(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h)}
function pixelPlant(c,x,y,color='#66823e'){fill(c,'#435a35',x,y+2,1,3);fill(c,color,x-2,y,2,2);fill(c,color,x+1,y-1,2,2);fill(c,'#9bb255',x,y-2,1,3)}
function rock(c,x,y,s){const p=(a,b)=>[x+Math.round(a*s),y+Math.round(b*s)];function poly(points,color){c.fillStyle=color;c.beginPath();points.forEach(([a,b],i)=>{let [px,py]=p(a,b);i?c.lineTo(px,py):c.moveTo(px,py)});c.closePath();c.fill()}poly([[.11,.69],[.14,.27],[.36,.12],[.72,.12],[.92,.36],[.86,.78],[.56,.91],[.25,.83]],'#4b4d43');poly([[.2,.6],[.22,.29],[.39,.18],[.67,.18],[.81,.36],[.72,.59],[.45,.7]],'#a39d87');poly([[.2,.6],[.45,.7],[.72,.59],[.81,.36],[.82,.73],[.55,.81],[.28,.75]],'#777669');poly([[.22,.29],[.39,.18],[.67,.18],[.55,.33],[.29,.42]],'#c1b8a0');fill(c,'#93977b',x+Math.floor(s*.48),y+Math.floor(s*.43),Math.max(1,Math.floor(s*.10)),2)}
function buildBase(){if(S.level.id!==1){buildSpatialBase();return}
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
 // frame: posts and old timber
 fill(c,'#4c5836',bx-5,by-5,boardW+10,boardW+10);fill(c,'#89603b',bx-3,by-3,boardW+6,boardW+6);fill(c,'#b98c52',bx-2,by-2,boardW+4,boardW+4);
 // small bottom fence along cultivated field
 for(let x=bx-4;x<=bx+boardW+4;x+=12){fill(c,'#5c432e',x,by+boardW+5,3,10);fill(c,'#b3834e',x,by+boardW+4,2,8)}
 fill(c,'#795533',bx-4,by+boardW+7,boardW+9,2);fill(c,'#a87742',bx-4,by+boardW+6,boardW+9,1);
 // outside reservoir: permanent water source, no grid cell consumed
 const sy=by+S.level.sourceRow*tile+tile/2;fill(c,'#4e5437',2,sy-17,54,36);imgFit(c,'pool',3,sy-20,46,40);
 fill(c,'#603f2e',43,sy-5,bx-43,10);fill(c,'#c79959',43,sy-4,bx-43,8);fill(c,'#285970',43,sy-2,bx-43,4);fill(c,'#72c9d5',43,sy-1,bx-43,2);
 // labels outside playfield via tiny wooden sign
 fill(c,'#674a30',13,sy+21,3,10);fill(c,'#694d32',4,sy+14,24,10);fill(c,'#e6c68c',5,sy+15,22,7);c.fillStyle='#573d29';c.font='6px sans-serif';c.textAlign='center';c.fillText('水源',16,sy+21);
 if(S.level.bonusRow!=null){
  const ry=by+S.level.bonusRow*tile+tile/2,edge=bx+boardW;
  fill(c,'#785439',edge,ry-5,W-edge-2,10);fill(c,'#c79959',edge,ry-3,W-edge-2,6);fill(c,'#62533b',edge,ry-1,W-edge-2,2);
  fill(c,'#536944',W-30,ry-18,28,30);imgFit(c,'pool',W-30,ry-18,28,28);
  fill(c,'#694d32',W-29,ry+13,27,10);fill(c,'#e6c68c',W-28,ry+14,25,8);c.fillStyle='#573d29';c.font='6px sans-serif';c.textAlign='center';c.fillText('奖励池',W-15,ry+20);
 }
 // bottom decorative raised terrain and well away from grid
 imgFit(c,'spring',60,H-26,22,22);imgFit(c,'high',178,H-26,22,20);imgFit(c,'dry',202,H-20,13,13);rock(c,42,H-34,13);
}
// Original pixel-art locations assembled from shared sprites and terrain-aware art.
const BIOME_PALETTES={
 garden:{ground:'#8ca456',grass:['#8ca456','#9bb05f','#759248','#a8b86c'],path:'#cbb07b',soil:'#c39862',rim:'#855934'},
 courtyard:{ground:'#91a864',grass:['#91a864','#839b58','#9fb46b','#78934c'],path:'#c9b88a',soil:'#cfa572',rim:'#8b633d'},
 gorge:{ground:'#9b9b75',grass:['#969a75','#8c916b','#adb18a','#76865f'],path:'#c6b08b',soil:'#bf9b70',rim:'#816147'},
 forest:{ground:'#698849',grass:['#698849','#75964f','#577841','#8fa95b'],path:'#ae966e',soil:'#bc965e',rim:'#604c32'},
 drought:{ground:'#c2ab6a',grass:['#bda46a','#cdb873','#aa965b','#dcc486'],path:'#d5b882',soil:'#cc9b5e',rim:'#975b32'},
 creek:{ground:'#85a870',grass:['#85a870','#759863','#9cb877','#638c60'],path:'#c4b484',soil:'#bea56b',rim:'#80643f'},
 terrace:{ground:'#879466',grass:['#879466','#9ca17a','#74835b','#a6a786'],path:'#b8ac86',soil:'#b88d62',rim:'#76583f'},
 lake:{ground:'#82a663',grass:['#82a663','#91b274','#73965d','#9cb77a'],path:'#d1ba87',soil:'#c7a476',rim:'#82613d'},
 harvest:{ground:'#a5a05a',grass:['#a5a05a','#b4ae65','#93964f','#c5b96d'],path:'#d3b88a',soil:'#cb9d61',rim:'#895d35'}
};
function spatialPalette(){return BIOME_PALETTES[S.level.biome]||BIOME_PALETTES.garden}
function pixelWater(c,x,y,w,h,seed){
 const r=rng(seed);fill(c,'#537e73',x,y,w,h);fill(c,'#568f91',x+2,y+2,w-4,h-4);
 fill(c,'#6ca9a8',x+3,y+3,w-6,h-6);
 for(let i=0;i<Math.floor(w*h/45);i++){let a=x+2+Math.floor(r()*Math.max(1,w-5)),b=y+2+Math.floor(r()*Math.max(1,h-5));fill(c,i%3?'#78b2ae':'#95c9ba',a,b,Math.min(w-2-a+x,2+Math.floor(r()*5)),1)}
}
function pixelLine(c,x1,y1,x2,y2,col,width){
 if(x1===x2)fill(c,col,Math.round(x1-width/2),Math.round(Math.min(y1,y2)),width,Math.max(1,Math.round(Math.abs(y2-y1))));
 else fill(c,col,Math.round(Math.min(x1,x2)),Math.round(y1-width/2),Math.max(1,Math.round(Math.abs(x2-x1))),width)
}
function sourceGeometry(l,src){
 const cx=bx+src.col*tile+tile/2,cy=by+src.row*tile+tile/2;
 const edgeX=src.side==='W'?bx:src.side==='E'?bx+boardW:cx,edgeY=src.side==='N'?by:src.side==='S'?by+boardW:cy;
 const dx=src.side==='W'?-1:src.side==='E'?1:0,dy=src.side==='N'?-1:src.side==='S'?1:0;
 const margin=dx<0?edgeX:dx>0?W-edgeX:dy<0?edgeY-23:H-edgeY;
 const size=Math.max(18,Math.min(38,margin-9)),dist=size/2+5;
 return {edgeX,edgeY,x:edgeX+dx*dist,y:edgeY+dy*dist,size,dx,dy};
}
function paintOutsidePool(c,src,reward=false,wet=false){
 const g=sourceGeometry(S.level,src),{edgeX,edgeY,x,y,size,dx,dy}=g;
 const a=x-dx*size*.28,b=y-dy*size*.28;
 pixelLine(c,a,b,edgeX,edgeY,'#644e35',8);pixelLine(c,a,b,edgeX,edgeY,'#c29b65',6);pixelLine(c,a,b,edgeX,edgeY,wet||!reward?'#57a9bb':'#89754e',3);
 if(wet||!reward)pixelLine(c,a,b,edgeX,edgeY,'#93d8db',1);
 fill(c,'#4b6145',Math.round(x-size/2),Math.round(y-size/2+2),size,size);
 imgFit(c,'pool',x-size/2,y-size/2,size,size);
 const label=reward?'奖池':'水源';
 const lx=Math.max(12,Math.min(W-12,x)),ly=dy===1?Math.min(H-9,y+size/2+1):dy===-1?Math.max(23,y-size/2-9):Math.min(H-9,y+size/2+1);
 fill(c,'#63452c',lx-13,ly,26,9);fill(c,reward?'#e8c86a':'#ebd8a7',lx-12,ly+1,24,7);c.fillStyle='#573c27';c.font='6px sans-serif';c.textAlign='center';c.fillText(label,lx,ly+7);
}
function drawFieldContours(c){
 const n=S.level.n,p=spatialPalette();
 function actual(r,c){return r>=0&&c>=0&&r<n&&c<n&&S.terrain[key(r,c)]!=='void'}
 for(let r=0;r<n;r++)for(let col=0;col<n;col++){if(!actual(r,col))continue;const x=bx+col*tile,y=by+r*tile;
  fill(c,p.rim,x-2,y-2,tile+4,tile+4);
 }
 // Soil is drawn separately; these warm edge lines are visible only around the irregular footprint.
 for(let r=0;r<n;r++)for(let col=0;col<n;col++){if(!actual(r,col))continue;const x=bx+col*tile,y=by+r*tile;
  if(!actual(r-1,col))fill(c,'#dfbc7d',x,y-2,tile,1);
  if(!actual(r,col-1))fill(c,'#d7ad6c',x-2,y,1,tile);
  if(!actual(r+1,col))fill(c,'#5c5036',x,y+tile+1,tile,1);
  if(!actual(r,col+1))fill(c,'#65553b',x+tile+1,y,1,tile);
 }
}
function groveTree(c,x,y,s,autumn=false){
 // Original small painterly pixel foliage; shaded stepped clusters and trunks.
 const colors=autumn?['#80623c','#ad8240','#c6a44e','#dbb45b','#edd17c']:['#365a38','#527a42','#6a8f49','#82a456','#a0b86a'];
 const z=Math.max(1,Math.floor(s/13));
 fill(c,'#4e583a',x+2*z,y+11*z,9*z,3*z);
 fill(c,'#735037',x+6*z,y+7*z,2*z,7*z);fill(c,'#a77b4f',x+6*z,y+8*z,z,5*z);
 for(const [a,b,w,h,q] of [[4,0,5,2,0],[2,2,9,2,0],[0,4,13,5,0],[2,8,10,3,0],[3,1,6,3,2],[1,3,7,5,2],[7,3,5,6,1],[2,7,8,2,1],[4,2,4,2,3],[2,4,4,2,3],[7,4,3,2,3],[4,3,2,1,4],[2,6,2,1,4],[8,5,2,1,4]])fill(c,colors[q],x+a*z,y+b*z,w*z,h*z);
}
function fenceRail(c,x,y,len){
 for(let i=0;i<len;i+=11){fill(c,'#795b3b',x+i,y-7,3,11);fill(c,'#b28c52',x+i,y-7,2,8)}
 fill(c,'#795a39',x,y-5,len,2);fill(c,'#bc965b',x,y-5,len,1);fill(c,'#936e42',x,y,len,2);
}
function gardenPatch(c,x,y,w,h,flower=false){
 fill(c,'#83703f',x-2,y-2,w+4,h+4);fill(c,'#aa854f',x,y,w,h);
 for(let ry=3;ry<h;ry+=6){fill(c,'#765c38',x+1,y+ry,w-2,1);for(let xx=4;xx<w-2;xx+=7){pixelPlant(c,x+xx,y+ry-1,flower?'#d7bd6e':'#83a75a');if(flower)fill(c,xx%2?'#eec67e':'#e7a777',x+xx,y+ry-3,2,2)}}
}
function cliffFace(c,x,y,w,h){
 // Low stepped sandstone ledges, not additional playable terrain.
 fill(c,'#6e6e5b',x+3,y+3,w-3,h-2);fill(c,'#8e8e75',x,y+5,w-3,h-10);fill(c,'#b2ae8d',x+2,y,w-5,7);
 fill(c,'#bdb798',x+5,y-1,w-11,4);
 for(let j=6;j<h-4;j+=7){fill(c,'#777662',x+2,y+j,w-5,2);fill(c,'#a09f85',x+4,y+j-1,w-10,1)}
 fill(c,'#5d674c',x+5,y+h-2,w-10,3);
}
function sceneDecor(c,bio,p){
 if(bio==='garden'){
  gardenPatch(c,8,91,39,29,true);gardenPatch(c,W-48,85,35,25,false);
  fenceRail(c,62,94,100);fenceRail(c,80,H-40,109);
  for(const [x,y,s] of [[23,H-74,20],[13,5,21],[W-32,H-75,26],[W-33,7,21]])groveTree(c,x,y,s)
 }
 if(bio==='courtyard'){
  const x=bx+boardW*.55,y=by+boardW*.33;gardenPatch(c,x+8,y+12,boardW*.29,20,true);
  for(let a=0;a<32;a+=5){fill(c,'#bca781',x+a,y+2,4,3);fill(c,'#998768',x+a,y+4,4,1)}
  fenceRail(c,W-79,H-44,63);groveTree(c,6,10,26);
 }
 if(bio==='gorge'){
  // Jagged escarpments of unequal lengths, plus a worn passage between fields.
  for(const [x,y,w,h] of [[0,36,32,34],[7,75,24,27],[0,H-75,31,40],[W-33,42,31,34],[W-26,89,24,38],[W-29,H-65,28,39]])cliffFace(c,x,y,w,h);
  const xx=bx+3*tile;fill(c,'#797a66',xx+3,by+tile,tile-6,2*tile);fill(c,'#797a66',xx+3,by+4*tile,tile-6,2*tile);
 }
 if(bio==='forest'){
  for(const [x,y,s] of [[0,70,31],[12,H-94,33],[W-41,54,40],[W-35,H-100,32],[bx+4,by+12,27],[bx+boardW-34,by+2,31]])groveTree(c,x,y,s)
  for(let i=0;i<16;i++){const x=5+(i*29)%(W-10),y=H-30+(i*11)%21;pixelPlant(c,x,y,i%2?'#a0b562':'#d2bc75')}
 }
 if(bio==='drought'){
  // Dry creek bed and small scrub plants distinguish the hot, exposed terrain.
  for(let x=0;x<W;x++){let y=31+Math.round(7*Math.sin(x/22));fill(c,'#a98b5b',x,y-2,1,12);fill(c,'#dec18a',x,y,1,8);if(x%5===0)fill(c,'#9f845b',x,y+3,3,1)}
  for(const [x,y] of [[12,76],[W-22,74],[6,H-70],[W-35,H-48],[90,H-37],[145,H-25]]){rock(c,x,y,12);pixelPlant(c,x+12,y+5,'#b7a268')}
  cliffFace(c,11,H-39,51,23);cliffFace(c,W-61,H-35,50,23)
 }
 if(bio==='creek'){
  const x=bx+3*tile;
  // Footbridge sits well outside the farm; visually reads as a landscape bridge, not a pipe route.
  const y=Math.min(H-23,by+boardW+12);fill(c,'#654d34',x-12,y,tile+24,15);
  for(let j=0;j<tile+22;j+=4)fill(c,j%8?'#b8945e':'#c9a873',x-11+j,y+2,3,11);
  fenceRail(c,x-12,y,tile+24);fenceRail(c,x-12,y+15,tile+24);
  for(let j=0;j<8;j++){let yy=17+j*33;fill(c,'#547c55',x-7,yy,2,7);fill(c,'#a0b87a',x+tile+5,yy+3,3,6)}
  groveTree(c,2,H-51,28);groveTree(c,W-28,42,26);
 }
 if(bio==='terrace'){
  for(const [x,y,w,h] of [[1,38,30,27],[4,93,25,25],[0,H-62,31,27],[W-32,58,30,28],[W-30,H-68,28,28]])cliffFace(c,x,y,w,h);
  fenceRail(c,bx,H-26,Math.floor(boardW*.6));imgFit(c,'tree',W-40,H-50,34,38)
 }
 if(bio==='lake'){
  const x=bx+2*tile,y=by+2*tile,w=4*tile;
  for(let j=0;j<7;j++){let yy=y+6+j*(w-12)/7;fill(c,'#507761',x+1,yy,3,5);fill(c,'#9db57b',x+w-4,yy+3,3,5)}
  for(const [a,b] of [[x+11,y+13],[x+w-19,y+17],[x+9,y+w-15],[x+w-15,y+w-18]]){fill(c,'#8ba85e',a,b,7,3);fill(c,'#607e54',a+2,b+2,6,2);fill(c,'#eccf91',a+2,b,2,1)}
  groveTree(c,7,41,28);groveTree(c,W-30,H-48,27);
  gardenPatch(c,51,H-32,48,15,true)
 }
 if(bio==='harvest'){
  for(const [x,y,s] of [[11,72,21],[W-40,31,31],[1,H-82,34],[W-65,H-62,25],[67,H-31,25],[132,5,22]])groveTree(c,x,y,s,true);
  fenceRail(c,58,H-18,99);
  gardenPatch(c,8,H-34,40,18,true);
 }
}

function buildSpatialBase(){
 const c=baseCanvas.getContext('2d'),p=spatialPalette(),n=S.level.n,bio=S.level.biome,r=rng(73+S.index*241);c.imageSmoothingEnabled=false;
 fill(c,p.ground,0,0,W,H);
 for(let i=0;i<4200;i++){let x=Math.floor(r()*W),y=Math.floor(r()*H);fill(c,p.grass[Math.floor(r()*p.grass.length)],x,y,1+Math.floor(r()*3),1+Math.floor(r()*2))}
 // Different paths and landmark compositions, rather than one universal background.
 if(['garden','courtyard','harvest'].includes(bio)){
  const pathY=bio==='garden'?Math.round(H*.72):H-27;
  for(let x=0;x<W;x++){const y=pathY+Math.round(4*Math.sin(x/23));fill(c,'#9d925e',x,y-2,1,13);fill(c,p.path,x,y,1,10);fill(c,'#e1c89a',x,y+1,1,2)}
  if(bio==='garden'){
   imgFit(c,'house',21,34,58,54);
   for(let j=0;j<3;j++){let x=105+j*43;imgFit(c,'tree',x,35,34,38)}
   for(let j=0;j<4;j++){let x=35+j*49;imgFit(c,'tree',x,H-57,34,38)}
  }else if(bio==='courtyard'){
   imgFit(c,'house',bx+boardW*.50,by+boardW*.03,boardW*.43,boardW*.43);
   imgFit(c,'tree',W-41,H-55,40,42);imgFit(c,'tree',1,H-58,39,41);
  }else{
   imgFit(c,'house',6,25,47,45);imgFit(c,'house',W-53,H-58,48,44);
   imgFit(c,'tree',W-37,28,34,39);imgFit(c,'tree',12,H-62,41,44);
  }
 }
 if(bio==='gorge'||bio==='terrace'){
  for(let j=0;j<6;j++){let y=30+j*(H-45)/6;rock(c,4+Math.floor(r()*12),y,23+Math.floor(r()*12));rock(c,W-32-Math.floor(r()*8),y+9,24+Math.floor(r()*9))}
  if(bio==='terrace')for(let y=32;y<H-20;y+=19){imgFit(c,'high',1,y,29,20);imgFit(c,'high',W-29,y+8,29,20)}
 }
 if(bio==='forest'){
  // Tall trees wrap the three separate clearings without occupying actual cells.
  for(const [x,y,s] of [[-11,18,63],[30,23,45],[W-58,12,64],[W-38,H-67,53],[-15,H-65,62],[28,H-35,40],[W-100,H-40,43]])imgFit(c,'tree',x,y,s,s);
 }
 if(bio==='drought'){
  for(let i=0;i<30;i++){let x=Math.floor(r()*W),y=Math.floor(r()*H);if(i%3===0)rock(c,x,y,8+Math.floor(r()*8));else imgFit(c,'dry',x,y,8+Math.floor(r()*10),9)}
 }
 if(bio==='creek'){
  // Orthographic continuous river through the central nonfarm column.
  const x=bx+3*tile;pixelWater(c,x-2,0,tile+4,H,1603);
  for(let y=20;y<H;y+=13){fill(c,'#607b59',x-4,y,3,5);fill(c,'#b3b985',x+tile+1,y+5,2,4)}
  imgFit(c,'tree',2,26,34,39);imgFit(c,'tree',W-35,H-45,32,34);
 }
 if(bio==='lake'){
  const x=bx+2*tile,y=by+2*tile;pixelWater(c,x-1,y-1,4*tile+2,4*tile+2,822);
  for(let j=0;j<9;j++){const a=x+4+Math.floor(r()*(4*tile-8)),b=y+4+Math.floor(r()*(4*tile-8));fill(c,'#457e6e',a,b,4,2);fill(c,'#8eaf6d',a+2,b-1,4,2)}
  imgFit(c,'tree',2,H-53,43,45);imgFit(c,'tree',W-44,28,39,42);
 }
 // Void squares are decorative only, and never painted as farm tiles.
 for(let rr=0;rr<n;rr++)for(let cc=0;cc<n;cc++){
  if(S.terrain[key(rr,cc)]!=='void')continue;const x=bx+cc*tile,y=by+rr*tile;
  if(bio==='gorge'&&cc===3){rock(c,x+2,y+3,tile-4);continue}
  if(bio==='forest'&&((rr+cc)%2===0)){imgFit(c,'tree',x-2,y-3,tile+4,tile+5);continue}
  if(bio==='harvest'&&rr<3&&cc>=6){pixelWater(c,x,y,tile,tile,94+rr*13+cc);continue}
  if(bio==='drought'&&(rr+cc)%3===0){imgFit(c,'dry',x+4,y+4,tile-8,tile-8)}
 }
 for(let i=0;i<65;i++){const x=Math.floor(r()*W),y=Math.floor(r()*H);if(x>bx-4&&x<bx+boardW+4&&y>by-4&&y<by+boardW+4)continue; if(bio==='drought'){if(i%4===0)rock(c,x,y,5)}else if(i%3===0)pixelPlant(c,x,y,i%2?'#648545':'#e5c772')}
 sceneDecor(c,bio,p);
 drawFieldContours(c);
 // Location signs distinguish region goals without exposing water paths.
 if(S.level.zones)for(const z of S.level.zones){const [r0,c0,r1,c1]=z.rect,x=bx+(c0+c1+1)*tile/2,y=by+r0*tile-10;fill(c,'#6e5237',x-13,y,26,9);fill(c,'#e1c796',x-12,y+1,24,7);c.fillStyle='#593c26';c.font='6px sans-serif';c.textAlign='center';c.fillText(z.name,x,y+7)}
 for(const source of sourceEntries(S.level))paintOutsidePool(c,source);
 if(S.level.bonusRow!=null)paintOutsidePool(c,{side:'E',row:S.level.bonusRow,col:n-1},true,false)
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
 for(let r=0;r<n;r++)for(let col=0;col<n;col++){let k=key(r,col),x=bx+col*tile,y=by+r*tile,t=S.terrain[k],wet=S.wet.has(k);if(t==='void')continue;
  fill(ctx,wet?'#577b49':'#a27648',x,y,tile,tile);
  fill(ctx,wet?'#7e9c57':S.level.id===1?'#c1965e':spatialPalette().soil,x+1,y+1,tile-2,tile-2);
  // ordered tilled rows with texture
  for(let j=3;j<tile-2;j+=5){fill(ctx,wet?'#638448':'#ad7c4b',x+2,y+j,tile-4,1);fill(ctx,wet?'#8ca968':'#d7aa6a',x+2,y+j+1,tile-4,1)}
  for(let q=0;q<Math.floor(tile*1.5);q++){let xx=x+2+Math.floor(rnd()*(tile-4)),yy=y+2+Math.floor(rnd()*(tile-4));fill(ctx,wet?(q%2?'#547640':'#a1b969'):(q%2?'#a67949':'#e0b576'),xx,yy,1,1)}
  if(t==='tree'||t==='house'){fill(ctx,'#718f4e',x+1,y+1,tile-2,tile-2);imgFit(ctx,t,x+1,y+1,tile-2,tile-2)}
  else if(t==='rock'){rock(ctx,x+2,y+2,tile-4)}
  else if(t==='high'||t==='spring'){fill(ctx,t==='high'?'#976d40':'#688d50',x+1,y+1,tile-2,tile-2);imgFit(ctx,t,x+1,y+1,tile-2,tile-2)}
  else if(t==='dry'&&!wet){fill(ctx,'#bb8b50',x+1,y+1,tile-2,tile-2);imgFit(ctx,'dry',x+1,y+1,tile-2,tile-2)}
  else if(wet){pixelPlant(ctx,x+4,y+4,'#b6cf71');pixelPlant(ctx,x+tile-5,y+tile-7,'#a8c265')}
  const p=S.pipes[k];if(p)drawPipe(ctx,S.repair?.selected===k&&S.repair.mask?S.repair.mask:S.mode?.id==='rotate'&&S.moveFrom===k?rotateMask(p.mask):p.mask,x,y,tile,wet,phase,p.source==='pre')
 }

 if(S.level.bonusRow!=null){
  const k=key(S.level.bonusRow,n-1);
  if(S.wet.has(k)&&(S.pipes[k]?.mask&2))paintOutsidePool(ctx,{side:'E',row:S.level.bonusRow,col:n-1},true,true);
 }
 if(!S.ended&&!S.flowing&&['bomb','shi'].includes(S.mode?.id)){
  for(const src of sourceEntries(S.level)){
   const g=sourceGeometry(S.level,src);fill(ctx,'rgba(38,43,38,.48)',g.x-g.size/2,g.y-g.size/2,g.size,g.size);
   ctx.fillStyle='#e3d8bc';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText('×',g.x,g.y+3);
  }
 }

}
function simulate(){
 const visited=new Set(),queue=[],depth={};
 function seed(k,d=0){if(visited.has(k))return;visited.add(k);depth[k]=d;queue.push(k)}
 for(const src of sourceEntries(S.level)){const k=key(src.row,src.col);if(S.terrain[k]!=='void'&&(S.pipes[k]?.mask&sourceBit(src.side)))seed(k)}
 for(const [k,t] of Object.entries(S.terrain))if(t==='spring')seed(k);
 for(let i=0;i<queue.length;i++){const k=queue[i],[r,c]=pos(k),p=S.pipes[k],ports=S.terrain[k]==='spring'?15:(p?.mask||0);
  for(const d of DIRS){if(!(ports&d.bit))continue;const nr=r+d.dr,nc=c+d.dc,nk=key(nr,nc);if(!inside(nr,nc)||blockedTerrain(S.terrain[nk])||!S.pipes[nk]||!(S.pipes[nk].mask&d.opp))continue;seed(nk,depth[k]+1)}
 }
 const target=S.level.bonusRow==null?null:key(S.level.bonusRow,S.level.n-1);
 return {visited,depth,bonusConnected:!!target&&visited.has(target)&&!!(S.pipes[target]?.mask&2)}
}
function zoneCoverage(z,sim){const [r0,c0,r1,c1]=z.rect;let total=0,wet=0;for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){const k=key(r,c),t=S.terrain[k];if(blockedTerrain(t)&&t!=='spring')continue;total++;if(sim.visited.has(k))wet++}return total?wet/total:0}
function hasRealBranch(sim){for(const k of sim.visited){const p=S.pipes[k];if(!p)continue;const [r,c]=pos(k);let degree=0;for(const d of DIRS){if(!(p.mask&d.bit))continue;const nk=key(r+d.dr,c+d.dc);if(sim.visited.has(nk)&&(S.terrain[nk]==='spring'||(S.pipes[nk]?.mask&d.opp)))degree++;else if(sourceEntries(S.level).some(src=>src.row===r&&src.col===c&&src.side===d.name))degree++}if(degree>=3)return true}return false}
function challengeMet(sim){switch(S.level.challengeType){case 'zones':return S.level.zones.every(z=>zoneCoverage(z,sim)>=.8);case 'branch':return hasRealBranch(sim);case 'noDiscard':return S.discardUsed===0;case 'noCross':return S.itemCross===0;case 'dryAll':return Object.entries(S.terrain).filter(([,t])=>t==='dry').every(([k])=>sim.visited.has(k));case 'bonus':return sim.bonusConnected;case 'noSkill':return !S.skillUsed&&!S.stashCycle;default:return true}}

 function prepareBase(state,height){
  S=state;
  layoutGeometry(state.level,height);
  baseCanvas.width=W;baseCanvas.height=H;
  buildBase();
  return {width:W,height:H,boardX:bx,boardY:by,tileSize:tile,rows:S.level.n,cols:S.level.n,boardWidth:boardW};
 }
 function paint(c,state,phase){
  ctx=c;S=state;ctx.imageSmoothingEnabled=false;
  draw(phase||0);
 }
 function measure(level,height){
  layoutGeometry(level,height);
  return {width:W,height:H,boardX:bx,boardY:by,tileSize:tile,rows:level.n,cols:level.n,boardWidth:boardW};
 }
 return {prepareBase,paint,measure};
}
if(typeof module!=='undefined')module.exports={createScenePainter,sceneGeometry,sourceEntries};
