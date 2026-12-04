import { officialGames, isRegularMatchup } from "./careerMilestones";
import { historicalGoatTimeline, regularSeasonAwardCutoff, getGameKey, isCompletedGame } from "./goatTimeline";
const valueOrNull = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const n = v => valueOrNull(v) ?? 0;
const truth = v => v === true || v === 1 || v === "true";
const isRegular = isRegularMatchup;
function getWinner(g) {const w=String(g.winner||"").toUpperCase();return w==="HOME"?n(g.home_owner_id):w==="AWAY"?n(g.away_owner_id):w==="TIE"?null:n(g.home_score)>n(g.away_score)?n(g.home_owner_id):n(g.away_score)>n(g.home_score)?n(g.away_owner_id):null;}
const gamesPlayed = s => n(s.wins)+n(s.losses)+n(s.ties);
const winRate = s => gamesPlayed(s)?(n(s.wins)+n(s.ties)/2)/gamesPlayed(s):null;
const mean = list => list.length?list.reduce((a,b)=>a+b,0)/list.length:null;
const round = v => Math.round(v*10)/10;
export function buildDiscoveryFacts(league) {
  const facts = [];
  const names = new Map((league.owners || []).map(o => [Number(o.id), o.name]));
  const rows = league.historicalSeasonResults || [];
  const completedKeys = new Set((league.completedCurrentMatchups || []).map(getGameKey));
  const games = officialGames(league);
  const timeline = historicalGoatTimeline({owners:league.owners,seasonResults:league.seasonResults,completedGames:games,regularSeasonThroughYear:regularSeasonAwardCutoff(league)}).snapshots;
  const fmt = x => Number(x).toFixed(2).replace(/\.00$/, "");
  const pct = (w,l,t) => (100*(w+t/2)/(w+l+t)).toFixed(1);
  const truth = v => v === true || v === 1 || v === "true";
  for (const [id, owner] of names) {
    const add = (key, category, title, body) => facts.push({id: id + ":" + key, ownerId: id, owner, category, title, body});
    const seasons = rows.filter(s => Number(s.owner_id) === id).sort((a,b)=>Number(a.season_year)-Number(b.season_year));
    const own = games.filter(g => Number(g.home_owner_id) === id || Number(g.away_owner_id) === id);
    const regular = own.filter(g => isRegular(g));
    for (const s of seasons) {
      const y = Number(s.season_year), w = n(s.wins), l = n(s.losses), t = n(s.ties);
      if (w+l+t > 0) {
        add("record:"+y,"Season archive",y+" in the books",owner+" finished the "+y+" regular season "+w+"-"+l+(t?"-"+t:"")+", a "+pct(w,l,t)+"% winning percentage.");
        if (valueOrNull(s.points_for) !== null && n(s.points_for)>0) add("scoring:"+y,"Scoring history","A season in points",owner+" scored "+fmt(s.points_for)+" regular-season points in "+y+", averaging "+fmt(n(s.points_for)/(w+l+t))+" per game.");
      }
      if (truth(s.champion)) add("title:"+y,"Championship history","A championship chapter",owner+" won the Dirty P championship in "+y+".");
      else if (truth(s.championship_appearance)) add("final:"+y,"Playoff history","One win from a title",owner+" reached the championship game in "+y+".");
      else if (truth(s.playoff_appearance)) add("playoff:"+y,"Playoff history","A postseason ticket",owner+" qualified for the championship playoffs in "+y+".");
    }
    const rankHistory=timeline.flatMap(s=>{const row=s.rankings.find(r=>r.ownerId===id);return row?[{year:s.year,...row}]:[];});
    for(const point of rankHistory.filter(p=>p.year<Number(league.currentSeason))){const latest=rankHistory.at(-1);if(!latest||latest.year===point.year)continue;const delta=latest.score-point.score;const move=point.rank-latest.rank;if(Math.abs(move)>=3&&delta>0)add("goat-change:"+point.year,"GOAT history","The changing of the guard",owner+" moved from #"+point.rank+" with "+point.score+" GOAT points in "+point.year+" to #"+latest.rank+" with "+latest.score+" in "+latest.year+", gaining "+delta+" points.");}
    const valid = seasons.filter(s=>n(s.wins)+n(s.losses)+n(s.ties)>0);
    if (valid.length>1) {
      const best = [...valid].sort((a,b)=>(n(b.wins)+n(b.ties)/2)/(n(b.wins)+n(b.losses)+n(b.ties))-(n(a.wins)+n(a.ties)/2)/(n(a.wins)+n(a.losses)+n(a.ties)))[0];
      add("best-season","Franchise peaks","Best archived regular season",owner+"'s highest completed-season win percentage was "+pct(n(best.wins),n(best.losses),n(best.ties))+"% in "+best.season_year+".");
      const w=valid.reduce((a,s)=>a+n(s.wins),0),l=valid.reduce((a,s)=>a+n(s.losses),0),t=valid.reduce((a,s)=>a+n(s.ties),0);
      add("career-record","Career history","The long view",owner+" went "+w+"-"+l+(t?"-"+t:"")+" across "+valid.length+" archived completed regular seasons, a "+pct(w,l,t)+"% win rate.");
      const split = Math.floor(valid.length/2);
      const rates = [valid.slice(0,split),valid.slice(split)].map(list=>{let w=0,l=0,t=0;for(const s of list){w+=n(s.wins);l+=n(s.losses);t+=n(s.ties);}return Number(pct(w,l,t));});
      if (valid.length>=4 && Math.abs(rates[1]-rates[0])>=5) add("era-change","Franchise trajectory","A tale of two eras",owner+"'s regular-season win percentage changed from "+rates[0].toFixed(1)+"% in the first "+split+" archived seasons to "+rates[1].toFixed(1)+"% in the next "+(valid.length-split)+", a "+Math.abs(rates[1]-rates[0]).toFixed(1)+" percentage-point "+(rates[1]>rates[0]?"improvement":"decline")+".");
      const playoffs=seasons.filter(s=>truth(s.playoff_appearance)||truth(s.championship_appearance)||truth(s.champion));
      const finals=seasons.filter(s=>truth(s.championship_appearance)||truth(s.champion));
      if(playoffs.length) add("conversion","Postseason history","Turning playoff berths into finals",owner+" reached the championship game in "+finals.length+" of "+playoffs.length+" archived playoff appearances ("+(100*finals.length/playoffs.length).toFixed(1)+"%).");
    }
    const scored = regular.map(g=>{const home=Number(g.home_owner_id)===id;return {g,score:n(home?g.home_score:g.away_score),opp:n(home?g.away_score:g.home_score),opponent:names.get(Number(home?g.away_owner_id:g.home_owner_id))||"an opponent"};});
    const winning=scored.filter(x=>getWinner(x.g)===id && x.score>x.opp);
    const losing=scored.filter(x=>getWinner(x.g)!==id && x.score<x.opp);
    const describe=(x)=>"against "+x.opponent+" in "+x.g.season_year+", matchup "+x.g.matchup_period;
    if(scored.length) {
      const high=[...scored].sort((a,b)=>b.score-a.score)[0];
      add("high-score","Matchup records","A scoring explosion",owner+"'s highest recorded regular-season matchup score was "+fmt(high.score)+" "+describe(high)+".");
    }
    if(winning.length) {
      const narrow=[...winning].sort((a,b)=>(a.score-a.opp)-(b.score-b.opp))[0];
      const big=[...winning].sort((a,b)=>(b.score-b.opp)-(a.score-a.opp))[0];
      add("narrow-win","Forgotten matchups","By the narrowest margin",owner+"'s closest recorded regular-season win was by "+fmt(narrow.score-narrow.opp)+" points "+describe(narrow)+" ("+fmt(narrow.score)+"–"+fmt(narrow.opp)+").");
      if(big.g!==narrow.g) add("big-win","Forgotten matchups","A runaway victory",owner+"'s largest recorded regular-season winning margin was "+fmt(big.score-big.opp)+" points "+describe(big)+".");
    }
    if(losing.length) {
      const high=[...losing].sort((a,b)=>b.score-a.score)[0];
      add("high-loss","Scoring luck","Sometimes it isn't enough",owner+" scored "+fmt(high.score)+" and still lost to "+high.opponent+" in "+high.g.season_year+", matchup "+high.g.matchup_period+" — their highest recorded regular-season score in a loss.");
    }
    const opponents=new Map();
    for(const x of regular){const other=Number(x.home_owner_id)===id?Number(x.away_owner_id):Number(x.home_owner_id);if(other===id||!names.has(other))continue;const rec=opponents.get(other)||{w:0,l:0,t:0};const winner=getWinner(x);if(winner===id)rec.w++;else if(winner===other)rec.l++;else rec.t++;opponents.set(other,rec);}
    for(const [other,rec] of opponents) if(rec.w+rec.l+rec.t>=3) add("series:"+other,"Head-to-head history","A familiar opponent",owner+" is "+rec.w+"-"+rec.l+(rec.t?"-"+rec.t:"")+" against "+names.get(other)+" in recorded regular-season meetings.");
    if(!facts.some(f=>f.ownerId===id) && own.length) {
      const y=Math.min(...own.map(g=>Number(g.season_year)).filter(Number.isFinite));
      if(Number.isFinite(y))add("first","From the archives","The earliest chapter",owner+"'s earliest recorded completed matchup in the archive dates to "+y+".");
    }
    if(!facts.some(f=>f.ownerId===id) && seasons.length) add("first-season","From the archives","An archived chapter",owner+" has an archived season result dating to "+seasons[0].season_year+".");
  }
  return facts;
}


export function buildResearchData(league) {
  const completedKeys=new Set((league.completedCurrentMatchups||[]).map(getGameKey));
  const games=officialGames(league);
  const rows=(league.seasonResults||[]).map(s=>({ownerId:n(s.owner_id),year:n(s.season_year),wins:n(s.wins),losses:n(s.losses),ties:n(s.ties),pf:valueOrNull(s.points_for),pa:valueOrNull(s.points_against),playoffs:truth(s.playoff_appearance),finals:truth(s.championship_appearance),title:truth(s.champion)}));
  const timeline=historicalGoatTimeline({owners:league.owners,seasonResults:league.seasonResults,completedGames:games,regularSeasonThroughYear:regularSeasonAwardCutoff(league)});
  return {owners:league.owners.map(o=>({id:n(o.id),name:o.name})),year:n(league.currentSeason),rows, timeline:timeline.snapshots, games:games.filter(isRegular).map(g=>({year:n(g.season_year),week:n(g.matchup_period),home:n(g.home_owner_id),away:n(g.away_owner_id),hs:n(g.home_score),as:n(g.away_score),winner:getWinner(g)}))};
}

export function buildFranchiseStock(league) {
  const year=n(league.currentSeason);
  const rows=(league.seasonResults||[]).filter(s=>gamesPlayed(s)>0);
  const rankScoring = s => {
    if(valueOrNull(s.points_for)===null) return null;
    const peers=rows.filter(r=>n(r.season_year)===n(s.season_year)&&valueOrNull(r.points_for)!==null);
    if(peers.length<2)return null;
    const score=n(s.points_for)/gamesPlayed(s);
    const other=peers.filter(r=>n(r.owner_id)!==n(s.owner_id));
    return other.length?other.reduce((a,r)=>a+(score>n(r.points_for)/gamesPlayed(r)?1:score===n(r.points_for)/gamesPlayed(r)?.5:0),0)/other.length:null;
  };
  const rate = s => winRate(s);
  const index=(id,at) => {
    const available=rows.filter(s=>n(s.owner_id)===id&&n(s.season_year)<=at).sort((a,b)=>n(a.season_year)-n(b.season_year));
    const current=available.find(s=>n(s.season_year)===at);if(!current)return null;
    const previous=available.filter(s=>n(s.season_year)<at).slice(-3);
    const recent=available.slice(-3);
    const postseason=previous.length?mean(previous.map(s=>truth(s.champion)?1:truth(s.championship_appearance)?.75:truth(s.playoff_appearance)?.5:0)):null;
    const previousRate=mean(previous.map(rate));
    const scoring=rankScoring(current);
    const components=[{label:"Season win rate",v:rate(current),w:30},{label:"Prior three seasons",v:previousRate,w:25},{label:"Prior playoff results",v:postseason,w:20},{label:"Scoring percentile",v:scoring,w:15},{label:"Improvement",v:previousRate===null?null:Math.max(0,Math.min(1,.5+(rate(current)-previousRate))),w:10}].filter(x=>x.v!==null);
    return {year:at,value:round(100*components.reduce((a,c)=>a+c.v*c.w,0)/components.reduce((a,c)=>a+c.w,0)),components:components.map(c=>({label:c.label,value:round(c.v*100)}))};
  };
  return (league.owners||[]).map(o=>{
    const id=n(o.id),history=[...new Set(rows.filter(s=>n(s.owner_id)===id).map(s=>n(s.season_year)))].sort((a,b)=>a-b).map(y=>index(id,y)).filter(Boolean);
    const last=history.at(-1),prev=history.at(-2);
    if(!last)return null;
    return {id,name:o.name,active:(league.currentTeams||[]).some(t=>n(t.owner_id)===id),value:last.value,change:prev?round(last.value-prev.value):null,year:last.year,history,components:last.components};
  }).filter(Boolean).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name));
}
