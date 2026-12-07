import { officialGames, isRegularMatchup, careerMilestones } from "./careerMilestones";
import { buildResearchData } from "./discoveryResearch";
import { GOAT_POINTS } from "./goatTimeline";
import { getCompletedSeasonChampion } from "./completedSeasonChampion";

const n=v=>Number(v)||0;
const fmt=v=>Number(v).toFixed(2);
const record=(w,l,t=0)=>w+"–"+l+(t?"–"+t:"");
const played=r=>r.wins+r.losses+r.ties>0;
const group=rows=>{const wins=rows.reduce((a,r)=>a+r.wins,0),losses=rows.reduce((a,r)=>a+r.losses,0),ties=rows.reduce((a,r)=>a+r.ties,0),games=wins+losses+ties;return {wins,losses,ties,games,pct:games?100*(wins+ties/2)/games:0,titles:rows.filter(r=>r.title).length,playoffs:rows.filter(r=>r.playoffs||r.finals||r.title).length,from:rows[0]?.year,to:rows.at(-1)?.year};};
const period=r=>r.from===r.to?String(r.from):r.from+"–"+r.to;
const summary=r=>record(r.wins,r.losses,r.ties)+" · "+r.pct.toFixed(1)+"% wins · "+r.playoffs+" playoff appearances · "+r.titles+" titles";

export function buildFranchiseEras(league,id){
 const data=buildResearchData(league), cutoff=getCompletedSeasonChampion(league)?data.year:data.year-1;
 const rows=data.rows.filter(r=>r.ownerId===Number(id)&&r.year<=cutoff&&played(r)).sort((a,b)=>a.year-b.year);
 if(!rows.length)return [];
 const history=new Map(rows.map(r=>[r.year,r])), windows=[];
 for(const row of rows)for(let len=2;len<=3;len++){const set=Array.from({length:len},(_,i)=>history.get(row.year+i));if(set.every(Boolean)&&set.reduce((a,r)=>a+r.wins+r.losses+r.ties,0)>=len*8)windows.push({...group(set),len});}
 if(!windows.length)return [{label:"Early chapter",period:period(group(rows)),detail:summary(group(rows))}];
 const peak=[...windows].sort((a,b)=>b.pct-a.pct||b.titles-a.titles||b.len-a.len)[0];
 const low=[...windows].sort((a,b)=>a.pct-b.pct||a.len-b.len)[0];
 const out=[{label:"Franchise prime",period:period(peak),detail:summary(peak),start:peak.from}];
 if(peak.pct-low.pct>=10&&(low.to<peak.from||peak.to<low.from)){
  const label=low.from===rows[0].year?(low.from===2014?"Founding Years":"Early franchise years"):low.to<peak.from?"Rebuilding years":"Downturn";
  out.push({label,period:period(low),detail:summary(low),start:low.from});
 }
 const reversals=[];
 for(const a of windows)for(const b of windows){if(a.len===b.len&&a.to+1===b.from&&b.pct-a.pct>=15)reversals.push({a,b,change:b.pct-a.pct});}
 const best=reversals.sort((a,b)=>b.change-a.change||b.b.len-a.b.len)[0];
 if(best)out.push({label:"Biggest resurgence",period:period(best.a)+" → "+period(best.b),detail:best.a.pct.toFixed(1)+"% to "+best.b.pct.toFixed(1)+"% wins (+"+best.change.toFixed(1)+" percentage points).",start:best.b.from});
 let run=[],dynasty=null;
 for(const row of rows){if(run.length&&run.at(-1).year+1!==row.year)run=[];run=(row.playoffs||row.finals||row.title)?[...run,row]:[];if(run.length>=3&&run.filter(r=>r.title).length>=2&&(!dynasty||run.length>dynasty.length))dynasty=[...run];}
 if(dynasty){const d=group(dynasty);out.push({label:"Championship era",period:period(d),detail:summary(d),start:d.from});}
 return out.sort((a,b)=>a.start-b.start);
}

export function buildHistoryHonors(league,allStars,weeklyPlayer){
 const data=buildResearchData(league),names=new Map(data.owners.map(o=>[o.id,o.name])), current=data.year, completed=Boolean(getCompletedSeasonChampion(league)), cutoff=completed?current:current-1;
 const rows=data.rows.filter(r=>r.year<=cutoff&&played(r)), games=officialGames(league), historical=games.filter(g=>n(g.season_year)<=cutoff), reg=historical.filter(isRegularMatchup);
 const honors=[];
 const add=(category,title,detail,ownerId=null)=>honors.push({category,title,detail,ownerId});
 const seasons=rows.map(r=>({...r,...group([r])})).sort((a,b)=>b.pct-a.pct||b.wins-a.wins||n(b.pf)-n(a.pf));
 const top=seasons[0], noTitle=seasons.find(s=>!s.title);
 if(top)add("Greatest regular season",names.get(top.ownerId)+" · "+top.year,record(top.wins,top.losses,top.ties)+" ("+top.pct.toFixed(1)+"% wins). Ranked by win percentage, then wins and scoring.",top.ownerId);
 if(noTitle)add("Greatest team to fall short",names.get(noTitle.ownerId)+" · "+noTitle.year,record(noTitle.wins,noTitle.losses,noTitle.ties)+" — best regular-season record by win percentage among teams without a title.",noTitle.ownerId);
 const high=reg.flatMap(g=>[{g,id:n(g.home_owner_id),score:n(g.home_score)},{g,id:n(g.away_owner_id),score:n(g.away_score)}]).sort((a,b)=>b.score-a.score)[0];
 if(high)add("Historic team performance",names.get(high.id)+" · "+fmt(high.score)+" points",high.g.season_year+" · matchup "+high.g.matchup_period+" · highest archived regular-season matchup score (raw scoring).",high.id);
 const finals=historical.filter(g=>g.is_championship===true||/championship|title_game|^final$/i.test(String(g.matchup_type||""))).filter(g=>!g.is_third_place&&!g.is_consolation).sort((a,b)=>Math.abs(n(a.home_score)-n(a.away_score))-Math.abs(n(b.home_score)-n(b.away_score)));
 const close=finals[0];if(close)add("Closest championship game",names.get(n(close.home_owner_id))+" vs. "+names.get(n(close.away_owner_id)),close.season_year+" · "+fmt(close.home_score)+"–"+fmt(close.away_score)+" · decided by "+fmt(Math.abs(n(close.home_score)-n(close.away_score)))+" points.");
 const players=(allStars?.seasons||[]).filter(s=>n(s.year)<=cutoff).flatMap(s=>s.lineup.map(l=>l.player).filter(Boolean)).sort((a,b)=>n(b.started_points)-n(a.started_points));
 const player=players[0];if(player)add("Legendary player season",player.player_name+" · "+player.season_year,fmt(player.started_points)+" started fantasy points · "+(names.get(n(player.owner_id))||"Archived owner")+" · highest in archived All-Star lineups.",n(player.owner_id));
 if(weeklyPlayer&&n(weeklyPlayer.fantasy_points)>0)add("Archived weekly player record",weeklyPlayer.player_name+" · "+fmt(weeklyPlayer.fantasy_points)+" points",weeklyPlayer.season_year+" · scoring week "+weeklyPlayer.scoring_period+" · "+(names.get(n(weeklyPlayer.owner_id))||"Archived owner")+". Weekly player archive coverage is limited.",n(weeklyPlayer.owner_id));
 const titles=new Map();for(const r of rows.filter(r=>r.title))titles.set(r.ownerId,(titles.get(r.ownerId)||0)+1);
 if(titles.size){const max=Math.max(...titles.values());for(const [id,count] of titles)if(count===max)add("Championship legacy",names.get(id),count+" completed-season championship"+(count===1?"":"s")+" · tied leaders are included.",id);}
 return honors;
}
export function buildLeagueTimeline(league){
 const data=buildResearchData(league), names=new Map(data.owners.map(o=>[o.id,o.name])), current=data.year, complete=Boolean(getCompletedSeasonChampion(league));
 const years=[...new Set([2014,...data.rows.filter(played).map(r=>r.year)])].sort((a,b)=>b-a);
 const milestones=[...careerMilestones(league).values()].flatMap(s=>s.achievements.map(a=>({...a,name:s.name})));
 return years.map(year=>{
  const rows=data.rows.filter(r=>r.year===year&&played(r)),prev=data.timeline.filter(s=>s.year<year).at(-1),snap=data.timeline.find(s=>s.year===year);
  const notes=[];
  if(year===2014)notes.push("Dirty P founded in Pearland, Texas.");
  const debut=rows.filter(r=>!data.rows.some(s=>s.ownerId===r.ownerId&&s.year<year&&played(s))).map(r=>names.get(r.ownerId));
  if(year>2014&&debut.length)notes.push("First archived season: "+debut.join(", ")+".");
  if(year<current||complete){const champs=rows.filter(r=>r.title);if(champs.length===1)notes.push(names.get(champs[0].ownerId)+" won the championship.");}
  else notes.push("Season in progress — results are provisional.");
  const leader=snap?.rankings[0],previous=prev?.rankings[0];
  if(leader&&previous&&leader.ownerId!==previous.ownerId)notes.push(leader.name+(year===current&&!complete?" currently leads":" took over")+" the GOAT rankings from "+previous.name+".");
  const wins=milestones.filter(m=>m.year===year&&m.kind==="wins"&&m.value>=50).sort((a,b)=>b.value-a.value);
  for(const m of wins.slice(0,3))notes.push(m.name+" reached "+m.value+" career regular-season wins.");
  const priorCount=data.rows.filter(r=>r.year===year-1&&played(r)).length;
  if(year>2014&&priorCount&&priorCount!==rows.length&&rows.length&&year<current)notes.push("Archived participation changed from "+priorCount+" to "+rows.length+" owners.");
  return {year,count:rows.length,notes};
 });
}
export function legacyStakesWeek(league){
 const active=new Set((league.currentTeams||[]).map(t=>n(t.owner_id)));
 const pending=(league.currentSeasonMatchups||[]).filter(g=>!g.completed&&n(g.matchup_period)>0&&active.has(n(g.home_owner_id))&&active.has(n(g.away_owner_id))&&n(g.home_owner_id)!==n(g.away_owner_id)&&!g.is_consolation&&!g.is_third_place);
 const week=n(league.currentWeek),upcoming=pending.filter(g=>n(g.matchup_period)>=week);
 return upcoming.length?Math.min(...upcoming.map(g=>n(g.matchup_period))):pending.length?Math.min(...pending.map(g=>n(g.matchup_period))):week;
}
export function buildLegacyStakes(league,pulse=null){
 const year=n(league.currentSeason),week=legacyStakesWeek(league),end=n(league.regularSeasonMatchupCount);
 if(!week||!end||getCompletedSeasonChampion(league))return [];
 const data=buildResearchData(league),current=data.timeline.at(-1)?.rankings||[],names=new Map(data.owners.map(o=>[o.id,o.name])),milestones=careerMilestones(league),active=new Set((league.currentTeams||[]).map(t=>n(t.owner_id)));
 const name=id=>names.get(id)||"Owner";
 const rows=data.rows.filter(r=>r.year===year),history=data.rows.filter(r=>r.year<year&&played(r)),status=new Map((pulse?.movers||[]).map(m=>[m.ownerId,m]));
 const games=(league.currentSeasonMatchups||[]).filter(g=>n(g.matchup_period)===week&&!g.completed&&active.has(n(g.home_owner_id))&&active.has(n(g.away_owner_id))&&n(g.home_owner_id)!==n(g.away_owner_id));
 const official=officialGames(league);
 const notes=[];
 const ago=(id,field)=>{
  const playedSeasons=history.filter(r=>r.ownerId===id).sort((a,b)=>a.year-b.year);
  const achieved=r=>field==="title"?r.title:field==="finals"?(r.finals||r.title):(r.playoffs||r.finals||r.title);
  const last=playedSeasons.filter(achieved).at(-1)?.year;
  return {last,missed:playedSeasons.filter(r=>!last||r.year>last).length,total:playedSeasons.length};
 };
 for(const g of games){
  const regular=week<=end&&isRegularMatchup(g),semi=week===end+1&&g.is_playoff&&!g.is_consolation&&!g.is_third_place,final=week===end+2&&g.is_championship&&!g.is_consolation&&!g.is_third_place;
  if(!regular&&!semi&&!final)continue;
  const sides=[n(g.home_owner_id),n(g.away_owner_id)],stories=[];
  const add=(priority,label,text)=>stories.push({priority,label,text});
  const impact=pulse?.week===week?(pulse.matchupImpact||[]).find(x=>sides.includes(x.homeId)&&sides.includes(x.awayId)):null;
  for(const id of sides){
   const other=sides.find(x=>x!==id),r=rows.find(x=>x.ownerId===id),standing=current.find(x=>x.ownerId===id),m=milestones.get(id),race=status.get(id);
   const v=impact?.owners.find(x=>x.ownerId===id);
   const ownHome=impact?.homeId===id;
   const win=v?(ownHome?v.playoffHomeWin:v.playoffAwayWin):null,loss=v?(ownHome?v.playoffAwayWin:v.playoffHomeWin):null;
   const playoffSwing=win===null?0:win-loss;
   if(regular&&race?.status==="In contention"&&v&&playoffSwing>=5){
    const drought=ago(id,"playoffs");
    const droughtText=drought.missed>=2?(drought.last?" A berth would be their first since "+drought.last+".":" A berth would be their first recorded playoff appearance."):"";
    add(100+playoffSwing,"Playoff leverage",name(id)+"'s estimated playoff chance is "+win+"% with a win versus "+loss+"% with a loss."+droughtText);
   }else if(regular&&race?.status==="In contention"){
    const d=ago(id,"playoffs");if(d.missed>=2)add(74,"Postseason drought",name(id)+" has missed the last "+d.missed+" played seasons' playoffs. "+(d.last?"A berth would be their first since "+d.last+".":"They have no recorded playoff appearance."));
    else if(week===end)add(60,"Final-week race",name(id)+" is still in contention for a postseason spot.");
   }
   if(regular&&v&&v.divisionHomeWin!==null){
    const dw=ownHome?v.divisionHomeWin:v.divisionAwayWin,dl=ownHome?v.divisionAwayWin:v.divisionHomeWin;
    if(dw-dl>=15)add(80+dw-dl,"Division title",name(id)+"'s estimated division-winning chance moves from "+dl+"% with a loss to "+dw+"% with a win.");
   }
   if(semi){const d=ago(id,"finals");add(120,"Championship opportunity",name(id)+(d.last&&d.missed>=2?" can return to the finals for the first time since "+d.last+" after "+d.missed+" missed seasons.":!d.last?" can reach their first recorded championship game.":" can reach another championship game."));}
   if(final){
    const d=ago(id,"title"),titles=history.filter(x=>x.ownerId===id&&x.title).length;
    const best=Math.max(0,...data.owners.map(o=>history.filter(x=>x.ownerId===o.id&&x.title).length));
    add(150,"Championship legacy",name(id)+" could "+(!titles?"win their first championship":d.missed>=2?"win their first championship since "+d.last:"win career title No. "+(titles+1))+(titles+1>best?" and become the league's outright championship leader":titles+1===best?" and tie the all-time championship lead":"")+".");
   }
   let gain=regular?GOAT_POINTS.REGULAR_WIN:GOAT_POINTS.PLAYOFF_WIN;
   if(semi&&!r?.finals)gain+=GOAT_POINTS.CHAMPIONSHIP_APPEARANCE;
   if(final&&!r?.title)gain+=GOAT_POINTS.CHAMPIONSHIP;
   if(semi&&!r?.playoffs)gain+=GOAT_POINTS.PLAYOFF_APPEARANCE;
   if(standing){
    const passed=current.filter(x=>x.rank<standing.rank&&x.score<standing.score+gain);
    const tied=current.filter(x=>x.rank<standing.rank&&x.score===standing.score+gain);
    if(passed.length||tied.length)add(68+Math.min(20,passed.length*5),"All-time rankings",name(id)+" could "+[passed.length?"move ahead of "+passed.map(x=>x.name).join(", "):"",tied.length?"tie "+tied.map(x=>x.name).join(", ")+" on points":""].filter(Boolean).join(" and ")+" with a win (+"+gain+" GOAT points, other scores unchanged).");
   }
   if(regular&&m&&(m.wins+1)%25===0)add(73,"Career milestone",name(id)+" is one win away from "+(m.wins+1)+" career regular-season wins.");
   const meetings=official.filter(x=>isRegularMatchup(x)&&[n(x.home_owner_id),n(x.away_owner_id)].includes(id)&&[n(x.home_owner_id),n(x.away_owner_id)].includes(other));
   const recent=meetings.slice(-6),won=x=>String(x.winner).toUpperCase()===(n(x.home_owner_id)===id?"HOME":"AWAY"),lost=x=>String(x.winner).toUpperCase()===(n(x.home_owner_id)===id?"AWAY":"HOME");
   let losing=0;for(const x of [...meetings].reverse()){if(!lost(x))break;losing++;}
   if(regular&&losing>=3)add(46+Math.min(losing,8), "Rivalry history",name(id)+" can end a "+losing+"-game regular-season losing streak against "+name(other)+".");
  }
  if(regular&&impact){
   const beneficiaries=impact.owners.filter(v=>!sides.includes(v.ownerId)&&status.get(v.ownerId)?.status==="In contention").map(v=>({...v,swing:Math.abs(v.playoffHomeWin-v.playoffAwayWin)})).filter(v=>v.swing>=10).sort((a,b)=>b.swing-a.swing).slice(0,2);
   for(const v of beneficiaries){const favorsHome=v.playoffHomeWin>v.playoffAwayWin;add(90+v.swing,"Ripple effect",name(v.ownerId)+" is rooting for "+name(favorsHome?impact.homeId:impact.awayId)+": their estimated playoff chance is "+Math.max(v.playoffHomeWin,v.playoffAwayWin)+"% if that owner wins versus "+Math.min(v.playoffHomeWin,v.playoffAwayWin)+"% if they lose.");}
  }
  if(stories.length){
   stories.sort((a,b)=>b.priority-a.priority);
   const picked=stories.slice(0,4);
   notes.push({id:String(g.id||sides.join("-")),title:name(sides[0])+" vs. "+name(sides[1]),stage:final?"Championship":semi?"Semifinal":week===end?"Regular-season finale":"Matchup "+week,headline:picked[0].label,priority:picked[0].priority,stories:picked,claims:picked.map(s=>s.text)});
  }
 }
 return notes.sort((a,b)=>b.priority-a.priority);
}
