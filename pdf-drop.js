// Removes pages from Meesho's label file so an order printed before is not printed again.
// Appends an incremental PDF update; no libraries or DOM.
'use strict';
function ws(s,p){while(p<s.length&&s.charCodeAt(p)<=32)p++;return p}
function ss(s,p){let d=1;p++;while(p<s.length&&d){if(s[p]==='\\')p+=2;else{if(s[p]==='(')d++;else if(s[p]===')')d--;p++}}return p}
function sv(s,p){let c=s[p];if(c==='<'&&s[p+1]==='<'){let d=1;p+=2;while(p<s.length&&d){if(s[p]==='<'&&s[p+1]==='<'){d++;p+=2}else if(s[p]==='>'&&s[p+1]==='>'){d--;p+=2}else if(s[p]==='(')p=ss(s,p);else p++}return p}if(c==='['){let d=1;p++;while(p<s.length&&d){if(s[p]==='<'&&s[p+1]==='<'){p=sv(s,p)}else if(s[p]==='['){d++;p++}else if(s[p]===']'){d--;p++}else if(s[p]==='(')p=ss(s,p);else p++}return p}if(c==='(')return ss(s,p);if(c==='<'){p++;while(p<s.length&&s[p]!=='>')p++;return p+1}if(c==='/'){p++;while(p<s.length&&!/[\s\[\]<>()\/]/.test(s[p]))p++;return p}let q=p;while(p<s.length&&!/[\s\[\]<>()\/]/.test(s[p]))p++;let t=s.slice(q,p);if(/^[+-]?\d+$/.test(t)){let a=ws(s,p),b=a;while(b<s.length&&!/[\s\[\]<>()\/]/.test(s[b]))b++;let u=s.slice(a,b);if(/^[+-]?\d+$/.test(u)){let c2=ws(s,b);if(s[c2]==='R'||s[c2]==='r')return c2+1}}return p}
function pd(s,p){p=ws(s,p);if(s[p]!=='<'||s[p+1]!=='<')throw 0;let a=p+2,e=[];p=a;for(;;){p=ws(s,p);if(s[p]==='>'&&s[p+1]==='>')return{e:e,a:a,b:p};if(s[p]!=='/')throw 0;let q=++p;while(p<s.length&&!/[\s\[\]<>()\/]/.test(s[p]))p++;let k=s.slice(q,p),v=ws(s,p),w=sv(s,v);e.push({k:k,vs:v,ve:w});p=w}}
function ent(d,k){return d.e.find(x=>x.k===k)}function ref(s,e){let m=s.slice(e.vs,e.ve).match(/(\d+)\s+(\d+)\s+R/);if(!m)throw 0;return[+m[1],+m[2],m[1]+' '+m[2]+' R']}function kids(s,e){let x=s.slice(e.vs,e.ve),a=[],m,r=/(\d+)\s+(\d+)\s+R/g;while(m=r.exec(x))a.push(m[1]+' '+m[2]+' R');if(!a.length&&!/^\s*\[\s*\]\s*$/.test(x))throw 0;return a}function int(s,e){let m=s.slice(e.vs,e.ve).match(/[+-]?\d+/);if(!m)throw 0;return +m[0]}function nm(s,e){let m=s.slice(e.vs,e.ve).match(/^\s*\/([^\s\[\]<>()\/]+)/);if(!m)throw 0;return m[1]}
function rx(s,pos){if(s.substr(pos,4)!=='xref')throw 0;let p=pos+4,e={};for(;;){p=ws(s,p);if(s.substr(p,7)==='trailer')break;let z=s.indexOf('\n',p);if(z<0)throw 0;let m=s.slice(p,z).trim().match(/^(\d+)\s+(\d+)/);if(!m)throw 0;p=z+1;let st=+m[1],n=+m[2];for(let i=0;i<n;i++){z=s.indexOf('\n',p);if(z<0)z=s.length;let l=s.slice(p,z).trim(),mm=l.match(/^(\d{10})\s+(\d{5})\s+([nf])/);if(!mm)throw 0;if(mm[3]==='n')e[st+i]=+mm[1];p=z+1}}p+=7;p=ws(s,p);let d=pd(s,p),pe=ent(d,'Prev'),prev=pe?int(s,pe):null;return{e:e,d:d,prev:prev}}
function kcDropPages(base64,pages){
 try{
  if(!Array.isArray(pages))return null;
  if(!pages.length)return base64;
  let s=atob(base64),sx=s.lastIndexOf('startxref');
  if(sx<0)return null;
  let m=s.slice(sx).match(/startxref\s+(\d+)/);if(!m)return null;
  let old=+m[1],p=old,xr={},tr=null,first=1,seenX={};
  while(p!=null){if(seenX[p])return null;seenX[p]=1;let x=rx(s,p);for(let k in x.e)if(!(k in xr))xr[k]=x.e[k];if(first){tr=x.d;first=0}if(x.prev!=null&&x.prev!==p)p=x.prev;else p=null}
  function obj(n,g){let o=xr[n];if(o==null)throw 0;let a=s.slice(o),h=a.match(/^\s*(\d+)\s+(\d+)\s+obj/);if(!h||+h[1]!==n||+h[2]!==g)throw 0;return pd(s,o+h[0].length)}
  let re=ent(tr,'Root');if(!re)return null;let rr=ref(s,re),rd=obj(rr[0],rr[1]),rp=ent(rd,'Pages');if(!rp)return null;let pr=ref(s,rp),seen={},total=0;
  function build(n,g){let k=n+' '+g;if(seen[k])throw 0;seen[k]=1;let d=obj(n,g),te=ent(d,'Type');if(!te||nm(s,te)!=='Pages')throw 0;let ke=ent(d,'Kids'),ce=ent(d,'Count');if(!ke||!ce)throw 0;let rs=kids(s,ke),node={n:n,g:g,d:d,ors:rs,oc:int(s,ce),ks:[]};for(let r of rs){let mm=r.match(/^(\d+)\s+(\d+)\s+R$/),cn=+mm[1],cg=+mm[2],cd=obj(cn,cg),ct=ent(cd,'Type');if(!ct)throw 0;let t=nm(s,ct);if(t==='Pages')node.ks.push({r:r,p:build(cn,cg)});else if(t==='Page'){total++;node.ks.push({r:r,i:total})}else throw 0}return node}
  let root=build(pr[0],pr[1]),rem=new Set();
  for(let i=0;i<pages.length;i++){let v=pages[i];if(!Number.isInteger(v)||v<1||v>total)return null;rem.add(v)}
  if(total-rem.size<=0)return null;
  let ups=[];
  function upd(nd){let nr=[],nc=0;for(let k of nd.ks){if(k.p){let c=upd(k.p);if(c>0){nr.push(k.r);nc+=c}}else if(!rem.has(k.i)){nr.push(k.r);nc++}}let ch=nc!==nd.oc||nr.length!==nd.ors.length||nr.some((x,i)=>x!==nd.ors[i]);if(ch&&nc>0)ups.push({n:nd.n,g:nd.g,d:nd.d,rs:nr,c:nc});return nc}
  if(upd(root)!==total-rem.size)return null;
  ups.sort((a,b)=>a.n-b.n);
  let out=s,offs=[];if(out.length&&out[out.length-1]!=='\n'&&out[out.length-1]!=='\r')out+='\n';
  for(let u of ups){offs.push(out.length);let inner=s.slice(u.d.a,u.d.b),reps=[];for(let e of u.d.e){if(e.k==='Kids')reps.push({a:e.vs-u.d.a,b:e.ve-u.d.a,v:'['+u.rs.join(' ')+']'});else if(e.k==='Count')reps.push({a:e.vs-u.d.a,b:e.ve-u.d.a,v:String(u.c)})}reps.sort((a,b)=>b.a-a.a);for(let r of reps)inner=inner.slice(0,r.a)+r.v+inner.slice(r.b);out+=u.n+' '+u.g+' obj\n<<'+inner+'>>\nendobj\n'}
  let x=out.length;out+='xref\n';for(let i=0;i<ups.length;i++){let u=ups[i],o=('0000000000'+offs[i]).slice(-10),g=('00000'+u.g).slice(-5);out+=u.n+' 1\n'+o+' '+g+' n \n'}
  let id=ent(tr,'ID'),info=ent(tr,'Info'),rootE=ent(tr,'Root'),size=ent(tr,'Size');if(!id||!info||!rootE||!size)return null;
  let trs='<</ID '+s.slice(id.vs,id.ve)+' /Info '+s.slice(info.vs,info.ve)+' /Root '+s.slice(rootE.vs,rootE.ve)+' /Size '+s.slice(size.vs,size.ve)+' /Prev '+old+'>>';
  out+='trailer\n'+trs+'\nstartxref\n'+x+'\n%%EOF\n';return btoa(out);
 }catch(e){return null}
}
if (typeof module !== 'undefined') module.exports = { kcDropPages };
