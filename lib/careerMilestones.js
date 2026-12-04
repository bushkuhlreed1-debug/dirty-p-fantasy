import { getCompletedSeasonChampion } from "./completedSeasonChampion";
import { regularSeasonFinished } from "./regularSeasonFinished";

export function isRegularMatchup(g){
  return !g.is_playoff&&!g.is_consolation&&!g.is_championship&&!g.is_third_place&&!/playoff|championship|semi.?final|third.?place|3rd.?place|consolation|loser|toilet/i.test(g.matchup_type||"")&&!/winner|championship|consolation|loser|toilet/i.test(g.playoff_tier||"");
}
export function officialGames(league){
  const current=Number(league.currentSeason);
  const rows=[...(league.historicalMatchups||[]).filter(g=>Number(g.season_year)<current),...(league.completedCurrentMatchups||[]).filter(g=>g.completed===true)];
  const unique=new Map();
  for(const g of rows){
    if(!["HOME","AWAY","TIE"].includes(String(g.winner||"").toUpperCase())||g.home_score==null||g.away_score==null||!Number.isFinite(Number(g.home_score))||!Number.isFinite(Number(g.away_score)))continue;
    const ids=[Number(g.home_owner_id),Number(g.away_owner_id)].sort((a,b)=>a-b);
    if(ids[0]<=0||ids[0]===ids[1])continue;
    unique.set([g.season_year,g.matchup_period,...ids].join(":"),g);
  }
  return [...unique.values()].sort((a,b)=>Number(a.season_year)-Number(b.season_year)||Number(a.matchup_period)-Number(b.matchup_period));
}
export function careerMilestones(league){
  const current=Number(league.currentSeason),champ=getCompletedSeasonChampion(league);
  const finished=regularSeasonFinished(league);
  const stats=new Map((league.owners||[]).map(o=>[Number(o.id),{ownerId:Number(o.id),name:o.name,wins:0,seasons:0,playoffs:0,titles:0,achievements:[]}]));
  const add=(s,kind,value,year,week=null)=>s.achievements.push({kind,value,year,week,label:kind==="wins"?value+" career regular-season wins":kind==="seasons"?value+" seasons played":kind==="playoffs"?value+" playoff appearances":value+(value===1?" championship":" championships")});
  const games=officialGames(league).filter(isRegularMatchup);
  for(const g of games){
    const winner=String(g.winner).toUpperCase();
    const id=Number(winner==="HOME"?g.home_owner_id:winner==="AWAY"?g.away_owner_id:0);
    const s=stats.get(id);
    if(!s)continue;
    s.wins++;
    if(s.wins%25===0)add(s,"wins",s.wins,Number(g.season_year),Number(g.matchup_period));
  }
  const seasons=new Map();
  for(const r of league.seasonResults||[]){
    const year=Number(r.season_year),id=Number(r.owner_id);
    if(year>current||!stats.has(id))continue;
    seasons.set(year+":"+id,r);
  }
  for(const r of [...seasons.values()].sort((a,b)=>Number(a.season_year)-Number(b.season_year))){
    const year=Number(r.season_year),s=stats.get(Number(r.owner_id)),past=year<current;
    if(Number(r.wins||0)+Number(r.losses||0)+Number(r.ties||0)>0){
      s.seasons++;if(s.seasons%5===0)add(s,"seasons",s.seasons,year);
    }
    if(r.playoff_appearance===true&&(past||finished)){
      s.playoffs++;if(s.playoffs%5===0)add(s,"playoffs",s.playoffs,year);
    }
    if(r.champion===true&&(past||champ?.ownerId===s.ownerId)){
      s.titles++;add(s,"titles",s.titles,year);
    }
  }
  for(const s of stats.values())s.achievements.sort((a,b)=>b.year-a.year||(b.week||99)-(a.week||99)||a.kind.localeCompare(b.kind));
  return stats;
}
export function careerWinWatches(league){
  const stats=careerMilestones(league);
  const end=Number(league.regularSeasonMatchupCount);
  if(league.unmatchedEspnOwners?.length||!end)return [];
  const watches=[];
  for(const t of league.currentTeams||[]){
    const s=stats.get(Number(t.owner_id));if(!s)continue;
    const next=(Math.floor(s.wins/25)+1)*25;
    const remaining=Math.max(0,end-Number(t.wins||0)-Number(t.losses||0)-Number(t.ties||0));
    const distance=next-s.wins;
    if(distance>3||distance>remaining)continue;
    watches.push({ownerId:s.ownerId,kind:"career-wins-"+next,unit:"wins",label:"CAREER WIN MILESTONE",title:s.name+" · Road to "+next+" wins",description:"Official all-time regular-season victories",current:s.wins,record:next,targetLabel:"Career milestone",distance,final:true,status:distance+" "+(distance===1?"win":"wins")+" to reach "+next});
  }
  return watches;
}
