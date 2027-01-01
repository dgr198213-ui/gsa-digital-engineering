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
 const hdim=(x1,x2,y)=>{line(x1,y,x2,y);for(const x of [x1,x2])line(x,y-u,x,y+u);text((x1+x2)/2,y-u*.5,Math.round(x2-x1))};
 const vdim=(x,a,b)=>{line(x,Y(a),x,Y(b));for(const h of [a,b])line(x-u,Y(h),x+u,Y(h));text(x-u*.5,Y((a+b)/2),Math.round(b-a),true)};
 line(gx-u,base,gx+W+u,base,'#111',u*.6);line(px-u,base,px+D+u,base,'#111',u*.6);
 for(let i=0;i<=o.bays;i++)line(gx+i*o.bayW,base,gx+i*o.bayW,Y(H),'#1d4ed8',u*.7);
 for(let i=0;i<o.bays;i++){hdim(gx+i*o.bayW,gx+(i+1)*o.bayW,base+u*4);
  const n=Math.min(12,o.perBay||0),pw=o.bayW/(n||1);
  [0,...ys].forEach((h,k)=>{const top=k<ys.length?ys[k]:H,ph=(top-h)*.75;for(let j=0;j<n;j++){const x=gx+i*o.bayW+j*pw+pw*.1;s+=`<rect x="${x}" y="${Y(h+ph)}" width="${pw*.8}" height="${ph}" fill="none" stroke="#dc2626" stroke-width="${u*.1}"/>`;line(x,Y(h),x+pw*.8,Y(h+ph),'#84cc16');line(x,Y(h+ph),x+pw*.8,Y(h),'#84cc16')}})}
 ys.forEach((h,i)=>{line(gx,Y(h),gx+W,Y(h),'#f59e0b',u*.7);text(gx+W+u*3,Y(h),'+'+(i+1));vdim(gx-u*3,i?ys[i-1]:0,h)});
 vdim(gx-u*7,0,H);
 for(const x of [px,px+D])line(x,base,x,Y(H),'#1d4ed8',u*.6);
 const n=Math.max(2,Math.round(H/900));for(let i=0;i<n;i++){const a=H*i/n,b=H*(i+1)/n;line(px,Y(a),px+D,Y(a),'#888');line(i%2?px+D:px,Y(a),i%2?px:px+D,Y(b),'#888')}
 line(px,Y(H),px+D,Y(H),'#888');hdim(px,px+D,base+u*4);vdim(px+D+u*4,0,H);
 text(gx+W/2,u*3,'ALZADO');text(px+D/2,u*3,'PERFIL');
 const py=base+u*12;
 for(const y of [py,py+D])line(gx,y,gx+W,y,'#f59e0b',u*.4);
 for(let i=0;i<=o.bays;i++)line(gx+i*o.bayW,py,gx+i*o.bayW,py+D,'#1d4ed8',u*.6);
 for(let i=0;i<o.bays;i++)hdim(gx+i*o.bayW,gx+(i+1)*o.bayW,py+D+u*4);
 line(gx-u*3,py,gx-u*3,py+D);for(const y of [py,py+D])line(gx-u*4,y,gx-u*2,y);text(gx-u*3.5,py+D/2,D,true);
 text(gx+W/2,py-u*2,'PLANTA');
 const tw=px+D+u*8;
 s+=`<text x="${u}" y="${py+D+u*9}" font-size="${u*1.8}">${esc([name,o.codigo||o.name,'Medidas en mm',o.kind&&o.kind!=='selective'&&'Alzado y perfil esquemáticos de sistema convencional',[o.fabricante,o.modelo].filter(Boolean).join(' '),{existente:'Instalación existente',sustituir:'A sustituir'}[o.obra],o.material==='usado'&&'Material de segunda mano','Representación orientativa, sin validación estructural'].filter(Boolean).join(' · '))}</text>`;
 return `<svg viewBox="0 0 ${Math.max(tw,u*90)} ${py+D+u*11}">${s}</svg>`;
}
