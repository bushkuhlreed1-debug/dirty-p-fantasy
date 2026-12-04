import {officialGames,isRegularMatchup} from "./careerMilestones";

const n=v=>Number(v)||0;
export function buildAroundLeagueStories(league){
 const year=n(league.currentSeason),active=new Map((league.currentTeams||[]).map(t=>[n(t.owner_id),t.owner_name]));
 const games=officialGames(league).filter(g=>n(g.season_year)===year&&isRegularMatchup(g)).sort((a,b)=>n(a.matchup_period)-n(b.matchup_period));
 if(!games.length)return [];
 const winner=g=>String(g.winner).toUpperCase()==="HOME"?n(g.home_owner_id):String(g.winner).toUpperCase()==="AWAY"?n(g.away_owner_id):null;
 const forOwner=(id,before=Infinity)=>games.filter(g=>n(g.matchup_period)<before&&(n(g.home_owner_id)===id||n(g.away_owner_id)===id));
 const stats=(id,list)=>{const w=list.filter(g=>winner(g)===id).length,t=list.filter(g=>String(g.winner).toUpperCase()==="TIE").length,l=list.length-w-t;return {w,l,t,rate:list.length?(w+t/2)/list.length:0};};
 const fmt=r=>r.w+"–"+r.l+(r.t?"–"+r.t:"");
 const stories=[];
 const add=(ownerId,priority,label,body)=>stories.push({ownerId,priority,label,body});
 for(const [id,name] of active){
  const list=forOwner(id);if(list.length<5)continue;
  let streak=0;for(const g of [...list].reverse()){if(winner(g)!==id)break;streak++;}
  if(streak>=3){
   const prior=stats(id,list.slice(0,-streak));
   const context=list.length>streak?" after starting "+fmt(prior):" to open the season";
   add(id,50+streak*6+(prior.l>prior.w?8:0),"Momentum watch",name+" has won "+streak+" consecutive regular-season games"+context+".");
  }
  let skid=0;for(const g of [...list].reverse()){if(winner(g)===id||winner(g)===null)break;skid++;}
  if(skid>=3)add(id,53+skid*5,"Tough stretch",name+" has lost "+skid+" straight regular-season games.");
  const first=list.slice(0,-3),recent=list.slice(-3);
  if(first.length>=3){
   const before=stats(id,first),last=stats(id,recent);
   if(last.w===3&&before.rate<=.4)add(id,88,"Turnaround",name+" won the last three games after a "+fmt(before)+" start.");
   const score=g=>n(n(g.home_owner_id)===id?g.home_score:g.away_score);
   const a=first.reduce((s,g)=>s+score(g),0)/first.length,b=recent.reduce((s,g)=>s+score(g),0)/3;
   if(a>0&&b>=a*1.25&&b-a>=15)add(id,44+Math.min(25,b-a),"Scoring surge",name+" is averaging "+b.toFixed(1)+" points over the last three completed games, up from "+a.toFixed(1)+" earlier this season.");
  }
 }
 const latest=Math.max(...games.map(g=>n(g.matchup_period)));
 for(const g of games.filter(g=>n(g.matchup_period)===latest)){
  const w=winner(g),l=w===n(g.home_owner_id)?n(g.away_owner_id):n(g.home_owner_id);
  if(!w||!active.has(w)||!active.has(l))continue;
  const wa=forOwner(w,latest),la=forOwner(l,latest);
  if(wa.length<5||la.length<5)continue;
  const a=stats(w,wa),b=stats(l,la),gap=b.rate-a.rate;
  if(gap>=.25)add(w,69+gap*30,"Statement win",active.get(w)+" entered matchup "+latest+" at "+fmt(a)+" and defeated "+active.get(l)+", who entered "+fmt(b)+".");
 }
 const teams=(league.currentTeams||[]).filter(t=>active.has(n(t.owner_id)));
 const byRecord=[...teams].sort((a,b)=>stats(n(b.owner_id),forOwner(n(b.owner_id))).rate-stats(n(a.owner_id),forOwner(n(a.owner_id))).rate||n(b.points_for)-n(a.points_for));
 const byPoints=[...teams].sort((a,b)=>n(b.points_for)-n(a.points_for));
 for(const t of teams){
  const id=n(t.owner_id),name=active.get(id),list=forOwner(id),record=stats(id,list);
  if(list.length<5)continue;
  const sr=byPoints.indexOf(t)+1,rr=byRecord.indexOf(t)+1;
  if(Math.abs(rr-sr)>=3)add(id,64+Math.abs(rr-sr)*3,"Record vs. scoring",name+" ranks #"+sr+" in season points but #"+rr+" by regular-season record (points break ties), at "+fmt(record)+".");
  const last=list.slice(-3),recent=stats(id,last),prior=stats(id,list.slice(0,-3));
  if(last.length===3&&prior.w+prior.l+prior.t>=3&&recent.w===2&&prior.rate<=.4)add(id,58,"Finding form",name+" has won two of the last three after opening "+fmt(prior)+".");
  const latestGame=list.at(-1);
  if(latestGame&&winner(latestGame)===id){
   const score=g=>n(n(g.home_owner_id)===id?g.home_score:g.away_score);
   const high=Math.max(...list.map(score));
   if(score(latestGame)===high)add(id,57,"Season high",name+" posted a personal season-high "+high.toFixed(2)+" points in a matchup "+n(latestGame.matchup_period)+" win.");
  }
 }
 // One headline per owner, with distinct subjects and categories preferred.
 const best=new Map();
 for(const s of stories.sort((a,b)=>b.priority-a.priority||a.label.localeCompare(b.label)))if(!best.has(s.ownerId))best.set(s.ownerId,s);
 const candidates=[...best.values()],picked=[],labels=new Set();
 for(const s of candidates)if(!labels.has(s.label)){picked.push(s);labels.add(s.label);}
 for(const s of candidates)if(!picked.includes(s))picked.push(s);
 return picked.slice(0,5);
}
