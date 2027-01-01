'use strict';
const esc=t=>String(t).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
function laminaSVG(o,name){
 const cot=String(o.cotas||'').split(/[^0-9]+/).map(Number).filter(n=>n>0).sort((a,b)=>a-b);
 const ys=cot.length?cot:Array.from({length:o.levels-1},(_,i)=>(i+1)*(o.levelH||1500));
 const H=o.montante>0?o.montante:cot.length?ys[ys.length-1]+700:o.levels*(o.levelH||1500);
 const W=o.bays*o.bayW,D=o.depth,u=Math.max(H,W+D)/70,gx=u*14,px=gx+W+u*16,base=H+u*6;
 let s='';
 const line=(x1,y1,x2,y2,c='#333',w=u*.12)=>s+=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}"/>`;
 const text=(x,y,t,rot)=>s+=`<text x="${x}" y="${y}" text-anchor="middle" font-size="${u*1.8}"${rot?` transform="rotate(-90 ${x} ${y})"`:''}>${esc(t)}</text>`;
 const Y=h=>base-h;
 const kind=o.kind||'selective',deep=['drivein','pushback','flow'].includes(kind),mz=Math.max(2200,cot[0]||3000);
 const box=(x,y,w,h,c='#dc2626',f='none')=>s+=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" stroke="${c}" stroke-width="${u*.12}"/>`;
 const hdim=(x1,x2,y)=>{line(x1,y,x2,y);for(const x of [x1,x2])line(x,y-u,x,y+u);text((x1+x2)/2,y-u*.5,Math.round(x2-x1))};
 const vdim=(x,a,b)=>{line(x,Y(a),x,Y(b));for(const h of [a,b])line(x-u,Y(h),x+u,Y(h));text(x-u*.5,Y((a+b)/2),Math.round(b-a),true)};
 line(gx-u,base,gx+W+u,base,'#111',u*.6);line(px-u,base,px+D+u,base,'#111',u*.6);
 if(kind==='mezzanine'){for(let i=0;i<=o.bays;i++)line(gx+i*o.bayW,base,gx+i*o.bayW,Y(mz),'#1d4ed8',u*.9);
  box(gx,Y(mz+200),W,200,'#f59e0b','#fde68a');for(const h of [750,1300])line(gx,Y(mz+h),gx+W,Y(mz+h),'#ca8a04',u*.3);
  for(let x=0;x<=W;x+=1350)line(gx+x,Y(mz+200),gx+x,Y(mz+1300),'#ca8a04',u*.3);vdim(gx-u*3,0,mz);for(let i=0;i<o.bays;i++)hdim(gx+i*o.bayW,gx+(i+1)*o.bayW,base+u*4)}
 else if(kind==='cantilever'){for(let i=0;i<=o.bays;i++){line(gx+i*o.bayW,base,gx+i*o.bayW,Y(H),'#1d4ed8',u*1.2);for(const h of ys)box(gx+i*o.bayW-u*.7,Y(h)-u*.5,u*1.4,u,'#f59e0b','#f59e0b')}
  for(const h of [150,...ys])box(gx,Y(h+u*.5+220),W,220,'#6b7280','#d1d5db');
  ys.forEach((h,i)=>vdim(gx-u*3,i?ys[i-1]:0,h));for(let i=0;i<o.bays;i++)hdim(gx+i*o.bayW,gx+(i+1)*o.bayW,base+u*4)}
 else{ for(let i=0;i<=o.bays;i++)line(gx+i*o.bayW,base,gx+i*o.bayW,Y(H),'#1d4ed8',u*.7);
 for(let i=0;i<o.bays;i++){hdim(gx+i*o.bayW,gx+(i+1)*o.bayW,base+u*4);
  const n=kind==='drivein'?1:kind==='shelving'?3:Math.min(12,o.perBay||0),pw=o.bayW/(n||1);
  [0,...ys].forEach((h,k)=>{const top=k<ys.length?ys[k]:H,ph=(top-h)*.75;for(let j=0;j<n;j++){const x=gx+i*o.bayW+j*pw+pw*.1;s+=`<rect x="${x}" y="${Y(h+ph)}" width="${pw*.8}" height="${ph}" fill="none" stroke="#dc2626" stroke-width="${u*.1}"/>`;line(x,Y(h),x+pw*.8,Y(h+ph),'#84cc16');line(x,Y(h+ph),x+pw*.8,Y(h),'#84cc16')}})}
 ys.forEach((h,i)=>{if(kind==='drivein')for(let k=0;k<=o.bays;k++){const x=gx+k*o.bayW;line(Math.max(gx,x-u*2),Y(h),Math.min(gx+W,x+u*2),Y(h),'#f59e0b',u*.8)}else line(gx,Y(h),gx+W,Y(h),kind==='shelving'?'#6b7280':'#f59e0b',u*(kind==='shelving'?.35:.7));text(gx+W+u*3,Y(h),'+'+(i+1));vdim(gx-u*3,i?ys[i-1]:0,h)});
 if(kind==='mobile'){box(gx-u,base-u*1.6,W+u*2,u*1.6,'#111','#374151')}}
 vdim(gx-u*7,0,kind==='mezzanine'?mz:H);
 if(kind==='cantilever'){line(px+D/2,base,px+D/2,Y(H),'#1d4ed8',u*1.2);line(px-D*.4,base-u*.5,px+D*1.4,base-u*.5,'#1d4ed8',u);
  for(const h of ys){line(px-D*.4,Y(h),px+D*1.4,Y(h),'#f59e0b',u*.7);for(const x of [-.3,.1,.7,1.1])box(px+D*x,Y(h+250),D*.2,220,'#6b7280','#d1d5db')}}
 else if(kind==='mezzanine'){for(const x of [px,px+D])line(x,base,x,Y(mz),'#1d4ed8',u*.9);box(px,Y(mz+200),D,200,'#f59e0b','#fde68a');line(px,Y(mz+1300),px+D,Y(mz+1300),'#ca8a04',u*.3);
  const n=Math.ceil(mz/200);for(let i=0;i<n;i++)line(px+D+(n-1-i)*90,Y((i+1)*mz/n),px+D+(n-i)*90,Y((i+1)*mz/n),'#6b7280',u*.4)}
 else if(kind==='shelving'){for(const x of [px,px+D])line(x,base,x,Y(H),'#6b7280',u*.5);for(const h of [100,...ys])line(px,Y(h),px+D,Y(h),'#6b7280',u*.4)}
 else if(deep){const nd=Math.max(1,Math.round(D/1200)),st=D/nd,rise=kind==='drivein'?0:D*.045;
  for(let k=0;k<=nd;k++)line(px+k*st,base,px+k*st,Y(H),'#1d4ed8',u*.5);
  [kind==='drivein'?null:250,...ys].forEach(h=>{if(h===null)return;line(px,Y(h),px+D,Y(h+rise),'#f59e0b',u*.6);
   for(let k=0;k<nd;k++){const x=px+k*st+st*.1,b=h+rise*(k+.5)/nd;box(x,Y(b+750),st*.8,650);
    if(kind!=='drivein')for(const q of [.25,.75])s+=`<circle cx="${x+st*.8*q}" cy="${Y(b+50)}" r="${kind==='flow'?u*.5:u*.3}" fill="#555"/>`}})
  if(kind!=='drivein')text(px+D/2,Y(H)-u,kind==='flow'?'← salida · carga ←':'← carga y salida')}
 else{ for(const x of [px,px+D])line(x,base,x,Y(H),'#1d4ed8',u*.6);
 const n=Math.max(2,Math.round(H/900));for(let i=0;i<n;i++){const a=H*i/n,b=H*(i+1)/n;line(px,Y(a),px+D,Y(a),'#888');line(i%2?px+D:px,Y(a),i%2?px:px+D,Y(b),'#888')}
 if(kind==='mobile')box(px-u,base-u*1.6,D+u*2,u*1.6,'#111','#374151')}
 line(px,Y(H),px+D,Y(H),'#888');hdim(px,px+D,base+u*4);vdim(px+D+u*4+(kind==='cantilever'?D*.5:kind==='mezzanine'?Math.ceil(mz/200)*90:0),0,kind==='mezzanine'?mz:H);
 text(gx+W/2,u*3,'ALZADO');text(px+D/2,u*3,'PERFIL');
 const py=base+u*12;
 for(const y of [py,py+D])line(gx,y,gx+W,y,'#f59e0b',u*.4);
 for(let i=0;i<=o.bays;i++)line(gx+i*o.bayW,py,gx+i*o.bayW,py+D,'#1d4ed8',u*.6);
 for(let i=0;i<o.bays;i++)hdim(gx+i*o.bayW,gx+(i+1)*o.bayW,py+D+u*4);
 line(gx-u*3,py,gx-u*3,py+D);for(const y of [py,py+D])line(gx-u*4,y,gx-u*2,y);text(gx-u*3.5,py+D/2,D,true);
 text(gx+W/2,py-u*2,'PLANTA');
 const tw=px+D+u*8+(kind==='mezzanine'?Math.ceil(mz/200)*90:kind==='cantilever'?D*.5:0);
 s+=`<text x="${u}" y="${py+D+u*9}" font-size="${u*1.8}">${esc([name,o.codigo||o.name,'Medidas en mm',({drivein:'Compacta drive-in',pushback:'Push-back',flow:'Dinámica',mobile:'Bases móviles',cantilever:'Cantilever',shelving:'Picking manual',mezzanine:'Entreplanta'})[o.kind]||'Convencional',[o.fabricante,o.modelo].filter(Boolean).join(' '),{existente:'Instalación existente',sustituir:'A sustituir'}[o.obra],o.material==='usado'&&'Material de segunda mano','Representación orientativa, sin validación estructural'].filter(Boolean).join(' · '))}</text>`;
 return `<svg viewBox="0 0 ${Math.max(tw,u*90)} ${py+D+u*11}">${s}</svg>`;
}
