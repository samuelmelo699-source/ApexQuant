const g=require('./ext.cjs'), F=process.argv[2];
const code=['mulberry32','hashStr','clamp','SB_GUIDE','SB_PERIODS','sbSplitUnits','sbNflTeams','sbNflScript','sbNflCredit'].map(n=>g(n)).join('\n');
const isSoc=()=>false, REG={players:new Map()}, playerKey=()=>'', buildSlots=()=>[];
eval(code.replace(/const (\w+) *=/g,'var $1 ='));
const mk=(team,id,name,slot,m)=>Object.entries(m).map(([market,v])=>({team,playerId:id,name,slot,market,mean:v,prob:v,binary:market==='anytime_td'}));
const side=t=>[...mk(t,t+'1','QB Brissett','QB',{pass_att:34,pass_cmp:22,pass_yds:230,rush_yds:9,anytime_td:0.06}),
 ...mk(t,t+'2','RB One','RB1',{rush_att:15,rush_yds:65,rec:2.5,rec_yds:18,anytime_td:0.45}),
 ...mk(t,t+'3','RB Two','RB2',{rush_att:6,rush_yds:25,rec:1.2,rec_yds:8,anytime_td:0.18}),
 ...mk(t,t+'4','WR One','WR1',{rec:5.5,rec_yds:70,anytime_td:0.33}),...mk(t,t+'5','WR Two','WR2',{rec:4,rec_yds:48,anytime_td:0.25}),
 ...mk(t,t+'6','WR Three','WR3',{rec:2.5,rec_yds:28,anytime_td:0.14}),...mk(t,t+'7','TE One','TE1',{rec:3.5,rec_yds:35,anytime_td:0.22})];
const ev={sport:'NFL',eventId:'x',awayAbbr:'AW',homeAbbr:'HM',awayTeamId:1,homeTeamId:2};
const s={players:[...side('AW'),...side('HM')]};
const T=sbNflTeams(ev,s); const N=4000, tot={};
let teamCar=0, teamAtt=0, teamTd=0, scores=[[17,20],[24,21],[20,23],[27,13],[13,16]];
for(let i=0;i<N;i++){const [A,H]=scores[i%5]; const sc=sbNflScript(ev,A,H,i*7919+1,T); const box={}; for(const p of sc.plays) if(p.side==='a'||p.kind==='toss') sbNflCredit(box,p);
  for(const [id,b] of Object.entries(box)){ if(!id.startsWith('AW'))continue; const t=tot[id]||(tot[id]={car:0,ry:0,rtd:0,rec:0,tgt:0,cy:0,ctd:0,a:0,c:0,py:0}); for(const k in t) t[k]+=b[k]||0; } }
const nm=Object.fromEntries(s.players.map(r=>[r.playerId,r.name]));
for(const [id,t] of Object.entries(tot).sort()) console.log(nm[id].padEnd(12), 'car',(t.car/N).toFixed(2),'ry',(t.ry/N).toFixed(1),'rTD',(t.rtd/N).toFixed(3),'rec',(t.rec/N).toFixed(2),'tgt',(t.tgt/N).toFixed(2),'cy',(t.cy/N||0).toFixed(1),'cTD',(t.ctd/N).toFixed(3), t.a?('att '+(t.a/N).toFixed(1)+' cmp '+(t.c/N).toFixed(1)+' py '+(t.py/N).toFixed(0)):'');
console.log('passRate',T.a.passRate.toFixed(3),'rush list',T.a.rush.map(p=>p.slot).join(','));
