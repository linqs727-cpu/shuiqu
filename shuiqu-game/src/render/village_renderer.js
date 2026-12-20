// From current HTML; DOM-free, caller provides imageMap and 320x500 Canvas context.
function createVillageRenderer(imageMap){const img=imageMap;
function rng(seed){return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}}
function imgFit(c,k,x,y,w,h){let im=img[k];if(!im||im.complete===false||!((im.naturalWidth||im.width)||im.width))return;let scale=Math.min(w/(im.naturalWidth||im.width),h/(im.naturalHeight||im.height)),iw=Math.round((im.naturalWidth||im.width)*scale),ih=Math.round((im.naturalHeight||im.height)*scale);c.drawImage(im,Math.round(x+(w-iw)/2),Math.round(y+(h-ih)/2),iw,ih)}
function fill(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h)}
function pixelPlant(c,x,y,color='#66823e'){fill(c,'#435a35',x,y+2,1,3);fill(c,color,x-2,y,2,2);fill(c,color,x+1,y-1,2,2);fill(c,'#9bb255',x,y-2,1,3)}
function rock(c,x,y,s){const p=(a,b)=>[x+Math.round(a*s),y+Math.round(b*s)];function poly(points,color){c.fillStyle=color;c.beginPath();points.forEach(([a,b],i)=>{let [px,py]=p(a,b);i?c.lineTo(px,py):c.moveTo(px,py)});c.closePath();c.fill()}poly([[.11,.69],[.14,.27],[.36,.12],[.72,.12],[.92,.36],[.86,.78],[.56,.91],[.25,.83]],'#4b4d43');poly([[.2,.6],[.22,.29],[.39,.18],[.67,.18],[.81,.36],[.72,.59],[.45,.7]],'#a39d87');poly([[.2,.6],[.45,.7],[.72,.59],[.81,.36],[.82,.73],[.55,.81],[.28,.75]],'#777669');poly([[.22,.29],[.39,.18],[.67,.18],[.55,.33],[.29,.42]],'#c1b8a0');fill(c,'#93977b',x+Math.floor(s*.48),y+Math.floor(s*.43),Math.max(1,Math.floor(s*.10)),2)}
function paintVillage(c,irrigated=true){
 const vw=320,vh=500,rand=rng(84021);c.imageSmoothingEnabled=false;
 const F=(col,x,y,w,h)=>fill(c,col,Math.round(x),Math.round(y),Math.round(w),Math.round(h));
 const poly=(col,pts)=>{c.fillStyle=col;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.closePath();c.fill()};
 const shade=(x,y,w,h)=>{F('#607945',x+3,y+h-4,w-6,5);F('#697f46',x+1,y+h-2,w-2,3)};
 F('#829b50',0,0,vw,vh);
 // Soft irregular meadows, layered pixel grass and flowers.
 const grass=['#748e46','#8da558','#78954a','#96ac5d','#6c8742','#85a050','#9aaf65'];
 for(let i=0;i<36;i++){const x=rand()*vw,y=rand()*vh,rx=22+rand()*38,ry=10+rand()*35,col=grass[Math.floor(rand()*grass.length)];for(let dy=-ry;dy<=ry;dy+=2){const ww=rx*Math.sqrt(Math.max(0,1-dy*dy/(ry*ry)))+rand()*4;F(col,x-ww,y+dy,ww*2,2)}}
 for(let i=0;i<22500;i++){const x=rand()*vw,y=rand()*vh;F(grass[Math.floor(rand()*grass.length)],x,y,1+Math.floor(rand()*3),1+Math.floor(rand()*2))}
 // Meandering stream edged with reed beds, stones and shallow water.
 function streamX(y){return 11+12*Math.sin(y/44)+6*Math.sin(y/18)}
 for(let y=0;y<vh;y++){const x=streamX(y),r=14+3*Math.sin(y/26);F('#536d3f',x-r-5,y,2*r+10,1);F('#7d8c59',x-r-3,y,2*r+6,1);F('#315c65',x-r,y,2*r,1);F('#438d9a',x-r+2,y,2*r-4,1);F('#69b5b4',x-r+4,y,2*r-8,1)}
 for(let i=0;i<260;i++){const y=rand()*vh,x=streamX(y)+(rand()-.5)*19;F(i%4===0?'#b1dcce':i%3===0?'#8bcbc4':'#579da8',x,y,2+rand()*6,1)}
 for(let y=37;y<460;y+=19){const x=streamX(y)+17;pixelPlant(c,x,y,'#6a8b49');if(y%3===0)rock(c,x+2,y+2,5)}
 // Winding village path, side branches and small square, not a rectangular tile grid.
 function pathLine(points,width){for(let k=0;k<3;k++){const col=['#9c895a','#c4ab76','#d7be88'][k],ww=width-k*3;for(let j=1;j<points.length;j++){const [x0,y0]=points[j-1],[x1,y1]=points[j],steps=Math.ceil(Math.hypot(x1-x0,y1-y0));for(let t=0;t<=steps;t++){const f=t/steps,x=x0+(x1-x0)*f,y=y0+(y1-y0)*f;F(col,x-ww/2,y-ww/2,ww,ww)}}}}
 pathLine([[161,69],[153,95],[145,128],[162,157],[174,193],[164,225],[184,255],[178,293],[161,327],[178,356],[158,396],[160,500]],23);
 pathLine([[153,146],[119,153],[89,157],[67,143],[29,142],[-8,142]],16);
 pathLine([[158,145],[205,151],[242,158],[266,149]],16);
 pathLine([[173,236],[205,249],[248,243],[286,230]],15);
 pathLine([[173,335],[218,349],[258,342]],15);
 pathLine([[161,327],[126,341],[99,331]],14);
 // Path gravel; soft, scattered pixels only in the main path vicinity.
 for(let i=0;i<220;i++){let y=95+rand()*307,x=165+12*Math.sin(y/41)+(rand()-.5)*17;F(i%3===0?'#b39b6c':'#d9c28c',x,y,1+rand()*2,1)}
 // Wooden bridge, planks and subtle shadow over the little stream.
 F('#374b39',0,132,43,21);F('#735534',0,129,43,20);
 for(let x=0;x<43;x+=5){F('#b88d55',x,130,4,18);F('#d3ad6b',x,130,1,17)}
 F('#75512e',0,129,43,2);F('#60482c',0,148,43,2);
 for(let x=3;x<43;x+=13){F('#5c4229',x,125,3,7);F('#b38b50',x,125,2,5);F('#5c4229',x,148,3,5)}
 // A grove behind the village and trees of different ages lining the paths.
 for(const [x,y,sz] of [[-15,-23,75],[32,-24,72],[79,-35,67],[126,-29,63],[205,-26,69],[259,-23,79],[-20,61,64],[272,66,55],[280,115,49],[115,93,31],[187,80,34],[280,185,46],[-13,287,50],[279,286,46],[-10,355,54],[40,355,38],[272,353,61],[225,382,44],[2,420,62],[269,437,73],[54,466,53]]){shade(x+4,y,sz-4,sz);imgFit(c,'tree',x,y,sz,sz)}
 // Shop cottage: use the user's red tile roof above a timber facade.
 function windowAt(x,y){F('#694b32',x,y,12,13);F('#d3b06d',x+1,y+1,10,11);F('#3d6a65',x+3,y+3,6,7);F('#a7cabb',x+4,y+4,2,2);F('#ab8650',x+6,y+2,1,9);F('#ab8650',x+2,y+6,8,1)}
 function crate(x,y,s){F('#62472b',x,y,s,s-2);F('#b58d4e',x+1,y+1,s-2,s-4);F('#d4aa68',x+2,y+2,s-4,1);F('#8a6539',x+2,y+4,s-4,1);F('#795637',x+3,y+1,1,s-3);F('#e0c08a',x+s-4,y+2,1,s-4)}
 function fence(x,y,w){F('#6d5033',x,y+3,w,3);F('#ac8550',x,y+2,w,1);for(let xx=x;xx<x+w;xx+=11){F('#674b30',xx,y,3,9);F('#c29760',xx,y,2,7)}}
 shade(40,104,81,66);F('#6b5032',44,123,76,35);F('#b99a61',46,122,71,33);
 for(let x=47;x<115;x+=12)F('#89693e',x,125,1,29);
 F('#684b32',45,146,73,9);windowAt(50,131);windowAt(101,131);F('#59412d',76,134,17,21);F('#785638',78,136,13,19);F('#b69c63',88,145,2,2);
 imgFit(c,'house',36,94,90,64);F('#593b2b',36,147,90,5);F('#a05e3e',38,147,86,2);
 // Linen awning and porch.
 F('#664c31',47,152,26,6);for(let x=48;x<74;x+=5)F(x%2===0?'#d7bd82':'#9e6840',x,152,4,6);
 F('#8e7043',52,158,59,4);F('#b59a61',53,157,57,2);crate(42,160,11);crate(111,161,12);crate(119,155,10);
 // Storage barn: original green/wood roof, bags and stacked supplies.
 shade(214,106,73,60);F('#554a31',215,127,70,31);F('#997a4a',218,126,65,30);
 for(let x=221;x<281;x+=9){F('#b19762',x,131,3,23);F('#715638',x+3,130,1,26)}
 poly('#395945',[[207,128],[248,93],[293,127],[251,145]]);poly('#527751',[[210,126],[248,96],[248,141]]);poly('#45664a',[[248,96],[288,125],[251,141]]);
 for(let y=103;y<139;y+=5){let x=248+(y-96)*1.1;F('#729061',248,y,Math.max(1,x-248),1);F('#68815a',248-(y-96)*.9,y,Math.max(2,(y-96)*.9),1)}
 F('#293c2f',207,128,85,4);F('#58432d',240,137,25,21);F('#8e7049',242,138,10,18);F('#b49861',253,138,10,18);F('#4c3d2c',252,139,2,17);F('#d2ba7c',254,147,2,2);
 crate(213,159,13);crate(225,163,15);crate(278,161,12);imgFit(c,'cart',265,150,23,23);
 // Fertile fields: two asymmetrical allotments, real crop rows and narrow irrigation channels.
 const fx=39,fy=207,fw=124,fh=104;
 F('#63543a',fx-3,fy-4,fw+6,fh+9);F(irrigated?'#a58350':'#bf985d',fx,fy,fw,fh);
 for(let y=fy+5;y<fy+fh-7;y+=14){F(irrigated?'#775b37':'#987443',fx+3,y,fw-6,9);F(irrigated?'#94774a':'#ad8b53',fx+3,y+1,fw-6,2);F(irrigated?'#b29158':'#cda56a',fx+3,y+9,fw-6,3);for(let x=fx+9;x<fx+fw-3;x+=8){if(irrigated&&(x>57&&x<66||x>117&&x<126))continue;if(!irrigated&&(x+y)%3!==0)continue;const dy=y+5+Math.floor(rand()*4);pixelPlant(c,x,dy,irrigated?(y%3?'#6e9f54':'#92ac55'):'#ae954d');if(irrigated&&(x+y)%5===0){F('#d3ad56',x-1,dy-1,2,2);F('#e4c06a',x,dy-2,1,1)}}}
 // Narrow open irrigation troughs, reservoir feed, junctions and stone banks.
 if(irrigated){F('#5d4931',32,218,34,10);F('#ba9259',33,219,32,8);F('#33626e',34,221,30,5);F('#68c3c8',34,222,30,2);
 for(const x of [63,122]){F('#614b2f',x-5,211,10,94);F('#b18b53',x-4,212,8,92);F('#3d8495',x-2,213,4,90);F('#82cac9',x-1,214,1,87)}
 F('#624a2f',61,298,63,9);F('#b48b54',62,299,61,7);F('#3c8493',63,301,60,4);F('#9ed6cc',64,301,57,1);}
 else {for(let y=fy+6;y<fy+fh-3;y+=12)for(let x=fx+7;x<fx+fw-9;x+=19){F('#86613a',x,y,4,1);F('#86613a',x+3,y+1,1,3);F('#d9b77b',x+1,y+3,3,1)}}
 imgFit(c,'pool',13,199,44,44);fence(37,202,128);fence(37,312,127);
 // Small garden in front of the water board, not a UI card.
 F('#6c5635',224,281,59,19);F('#b08a54',226,283,55,15);for(let x=229;x<281;x+=8){pixelPlant(c,x,288,'#92aa58');F('#e5b45b',x,286,1,2)}
 // Village leaderboard notice board: timber posts, parchment, tiny pinned crowns and ledger.
 F('#5e4933',216,228,64,5);F('#4c402b',219,218,5,51);F('#9d7544',220,220,3,46);F('#4c402b',274,218,5,51);F('#a87b43',275,220,3,46);
 F('#65482c',214,219,68,38);F('#ad8050',217,221,62,33);F('#d6b784',219,223,58,29);F('#947043',219,230,57,1);F('#8b6338',219,244,57,1);
 F('#e8d4a2',223,225,20,25);F('#af9161',224,227,18,1);for(let y=232;y<249;y+=4){F('#987a50',226,y,13,1)}
 F('#e7d19b',249,226,24,24);F('#7f6037',251,243,18,1);F('#b78937',254,230,14,7);F('#eed082',254,229,3,4);F('#eed082',260,227,3,6);F('#eed082',266,229,3,4);F('#d1a756',258,237,7,3);F('#f4d592',260,228,1,5);
 F('#5c422c',211,217,74,4);F('#d2a264',212,217,72,1);
 // Well and free-supply supplies in the southeastern clearing.
 imgFit(c,'spring',231,321,43,43);crate(216,331,13);crate(274,338,11);
 // Pondside tiny stones, flowers and garden tools; intentional gaps leave hotspots readable.
 for(const [x,y,s] of [[41,185,9],[158,182,8],[191,198,7],[191,286,10],[211,319,7],[103,349,8],[124,365,7],[211,377,8],[81,391,10],[252,402,8]])rock(c,x,y,s);
 for(let i=0;i<130;i++){let x=rand()*vw,y=rand()*vh;if(x>31&&x<166&&y>200&&y<318||x>125&&x<190&&y>85&&y<392||x>34&&x<126&&y>90&&y<170||x>207&&x<293&&y>90&&y<173||x>208&&x<287&&y>217&&y<265)continue;if(i%4===0){F('#e9d88d',x,y,2,2);F('#d39c53',x+1,y+1,1,1)}else pixelPlant(c,x,y,i%2?'#71994f':'#92a85d')}
 // A little footbridge and split rail fence on the foreground to frame the quest sign.
 fence(52,389,53);fence(205,389,63);F('#775431',155,389,15,3);F('#b99255',155,388,15,2);
}

return {paintVillage};}
if(typeof module!=="undefined")module.exports={createVillageRenderer};
