import {officialGames,isRegularMatchup} from "./careerMilestones";

const n=v=>Number(v)||0;
export function buildAroundLeagueStory(league){
 const year=n(league.currentSeason),active=new Map((league.currentTeams||[]).map(t=>[n(t.owner_id),t.owner_name]));
 const games=officialGames(league).filter(g=>n(g.season_year)===year&&isRegularMatchup(g)).sort((a,b)=>n(a.matchup_period)-n(b.matchup_period));
 if(!games.length)return null;
 const winner=g=>String(g.winner).toUpperCase()==="HOME"?n(g.home_owner_id):String(g.winner).toUpperCase()==="AWAY"?n(g.away_owner_id):null;
 const forOwner=(id,before=Infinity)=>games.filter(g=>n(g.matchup_period)<before&&(n(g.home_owner_id)===id||n(g.away_owner_id)===id));
 const stats=(id,list)=>{const w=list.filter(g=>winner(g)===id).length,t=list.filter(g=>String(g.winner).toUpperCase()==="TIE").length,l=list.length-w-t;return {w,l,t,rate:list.length?(w+t/2)/list.length:0};};
 const fmt=r=>r.w+"–"+r.l+(r.t?"–"+r.t:"");
 const stories=[];
 const add=(priority,label,body)=>stories.push({priority,label,body});
 for(const [id,name] of active){
  const list=forOwner(id);if(list.length<5)continue;
  let streak=0;for(const g of [...list].reverse()){if(winner(g)!==id)break;streak++;}
  if(streak>=3){
   const prior=stats(id,list.slice(0,-streak));
   const context=list.length>streak?" after starting "+fmt(prior):" to open the season";
   add(50+streak*6+(prior.l>prior.w?8:0),"Momentum watch",name+" has won "+streak+" consecutive regular-season games"+context+".");
  }
  const first=list.slice(0,-3),recent=list.slice(-3);
  if(first.length>=3){
   const before=stats(id,first),last=stats(id,recent);
   if(last.w===3&&before.rate<=.4&&streak<3)add(68,"Turnaround",name+" won the last three games after a "+fmt(before)+" start.");
   const score=g=>n(n(g.home_owner_id)===id?g.home_score:g.away_score);
   const a=first.reduce((s,g)=>s+score(g),0)/first.length,b=recent.reduce((s,g)=>s+score(g),0)/3;
   if(a>0&&b>=a*1.25&&b-a>=15)add(44+Math.min(25,b-a),"Scoring surge",name+" is averaging "+b.toFixed(1)+" points over the last three completed games, up from "+a.toFixed(1)+" earlier this season.");
  }
 }
 const latest=Math.max(...games.map(g=>n(g.matchup_period)));
 for(const g of games.filter(g=>n(g.matchup_period)===latest)){
  const w=winner(g),l=w===n(g.home_owner_id)?n(g.away_owner_id):n(g.home_owner_id);
  if(!w||!active.has(w)||!active.has(l))continue;
  const wa=forOwner(w,latest),la=forOwner(l,latest);
  if(wa.length<5||la.length<5)continue;
  const a=stats(w,wa),b=stats(l,la),gap=b.rate-a.rate;
  if(gap>=.25)add(69+gap*30,"Statement win",active.get(w)+" entered matchup "+latest+" at "+fmt(a)+" and defeated "+active.get(l)+", who entered "+fmt(b)+".");
 }
 return stories.sort((a,b)=>b.priority-a.priority||a.label.localeCompare(b.label))[0]||null;
}
