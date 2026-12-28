"use strict";

/**
 * How long real Rocket League rosters stay together, from the recorded RLCS seasons BoostHub ships
 * (core/plugins/historical/data): node scripts/roster-changes.js
 * The numbers the transfer market of the other clubs is set by, see docs/transfer-market.md.
 *
 * level 2 = clubs in an Open's main event or higher; "gone" = no such club in the main events of the next season;
 * "trio elsewhere" = at least two of the three play together under another name.
 */

const path = require("path");
const d = require(path.join(__dirname, "..", "core", "plugins", "historical", "records.js")).read();
const first=c=>c.by[0][1],last=c=>c.by[c.by.length-1][1];const inter=(a,b)=>a.filter(x=>b.includes(x)).length;const pc=x=>(x*100).toFixed(0)+"%";
const rows=[];const M=d.eras.map(e=>new Map(e.clubs.map(c=>[c.key,c])));
for(let i=9;i<15;i++){const a=d.eras[i],b=d.eras[i+1];const major=new Set(a.events.filter(e=>/major|worlds/.test(e.kind)).flatMap(e=>e.teams||[]));const worlds=new Set(a.events.filter(e=>/worlds/.test(e.kind)).flatMap(e=>e.teams||[]));
 const st=f=>{const cs=a.clubs.filter(f);let both=0,same=0,kept=0,gone=0,moved=0;for(const x of cs){const y=M[i+1].get(x.key);if(!y||y.level===0){gone++;const o=b.clubs.find(c=>c.level&&c.key!==x.key&&inter(last(x),first(c))>=2);if(o)moved++;continue}both++;const n=inter(last(x),first(y));kept+=n;same+=n>=3}return[cs.length,both?pc(same/both):"-",both?pc(kept/both/3):"-",pc(gone/cs.length),moved]};
 const mid=f=>{let n=0,s=0;for(const c of a.clubs.filter(f))for(let j=1;j<c.by.length;j++){n++;s+=inter(c.by[j-1][1],c.by[j][1])>=3}return n?pc(s/n):"-"};
 const L2=st(c=>c.level===2),MJ=st(c=>major.has(c.key)),W=st(c=>worlds.has(c.key));
 rows.push({off:a.label+">"+b.label,"level2 n":L2[0],"l2 same3":L2[1],"l2 kept":L2[2],"l2 gone":L2[3],"l2 trio elsewhere":L2[4],"major n":MJ[0],"mj same3":MJ[1],"mj kept":MJ[2],"mj gone":MJ[3],"worlds same3":W[1],"split same3 l2":mid(c=>c.level===2),"split same3 major":mid(c=>major.has(c.key)),newL2:b.clubs.filter(c=>c.level===2&&!(M[i].get(c.key)||{}).level).length+"/"+b.clubs.filter(c=>c.level===2).length})}
console.table(rows);
for(let i=9;i<15;i++){const at=(e)=>{const m=new Map();for(const c of e.clubs)if(c.level)for(const x of c.by)for(const p of x[1])m.set(p,c);return m};const A=at(d.eras[i]),B=at(d.eras[i+1]);let n=0,same=0,diff=0;const fold=r=>/^apac/.test(r)?"apac":r;const dir={};for(const[p,c]of A){const y=B.get(p);if(!y)continue;n++;if(y.key===c.key)same++;if(fold(y.region)!==fold(c.region)){diff++;const k=fold(c.region)+">"+fold(y.region);dir[k]=(dir[k]||0)+1}}console.log(d.eras[i].label,"in both",n,"same club",pc(same/n),"other region",pc(diff/n),JSON.stringify(Object.fromEntries(Object.entries(dir).sort((a,b)=>b[1]-a[1]).slice(0,12))))}
