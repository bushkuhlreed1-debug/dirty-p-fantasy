import { getCompletedSeasonChampion } from "./completedSeasonChampion";

const n=Number;
const winner=g=>g.winner==="HOME"?n(g.home_owner_id):g.winner==="AWAY"?n(g.away_owner_id):null;
const loser=g=>g.winner==="HOME"?n(g.away_owner_id):g.winner==="AWAY"?n(g.home_owner_id):null;
const validScore=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(n(v));

export function buildSeasonArchive(league){
  const champ=getCompletedSeasonChampion(league);
  if(!champ)return null;
  const year=n(league.currentSeason),end=n(league.regularSeasonMatchupCount);
  const teams=league.currentTeams||[],results=league.currentSeasonResults||[];
  if(teams.length!==10||results.length!==10||league.unmatchedEspnOwners?.length)throw Error("Unmapped owners or incomplete standings");
  const ids=new Set(teams.map(t=>n(t.owner_id)));
  const games=[...new Map((league.currentSeasonMatchups||[]).filter(g=>n(g.matchup_period)>=1&&n(g.matchup_period)<=end+2).map(g=>[n(g.matchup_period)+":"+[n(g.home_owner_id),n(g.away_owner_id)].sort((a,b)=>a-b).join(":"),g])).values()];
  for(let period=1;period<=end+2;period++){
    const round=games.filter(g=>n(g.matchup_period)===period);
    const participants=new Set(round.flatMap(g=>[n(g.home_owner_id),n(g.away_owner_id)]));
    if(round.length!==5||participants.size!==10||[...participants].some(id=>!ids.has(id))||round.some(g=>!g.completed||!["HOME","AWAY","TIE"].includes(g.winner)||!validScore(g.home_score)||!validScore(g.away_score)))throw Error("Incomplete official matchup period "+period);
    if(round.some(g=>period<=end?(g.is_playoff||g.is_consolation):!(g.is_playoff||g.is_consolation)))throw Error("Unexpected matchup type in period "+period);
  }
  const final=games.find(g=>g.is_championship&&n(g.matchup_period)===end+2);
  const third=games.find(g=>g.is_third_place&&n(g.matchup_period)===end+2);
  if(!final||!third||winner(final)!==champ.ownerId||!winner(third))throw Error("Final placements not confirmed");
  // Prefer the official ESPN final ranks only after every rank is present.
  const placements=new Map(teams.map(t=>[n(t.owner_id),n(t.espn_final_rank)]));
  const ranks=[...placements.values()];
  if(new Set(ranks).size!==10||ranks.some(r=>!Number.isInteger(r)||r<1||r>10)||placements.get(champ.ownerId)!==1||placements.get(loser(final))!==2||placements.get(winner(third))!==3||placements.get(loser(third))!==4)throw Error("ESPN final placements not yet confirmed");
  const seeds=teams.map(t=>n(t.playoff_seed));
  const hasSeeds=new Set(seeds).size===10&&seeds.every(s=>Number.isInteger(s)&&s>=1&&s<=10);
  const teamById=new Map(teams.map(t=>[n(t.owner_id),t]));
  const regular=games.filter(g=>n(g.matchup_period)<=end);
  const seasonResults=results.map(r=>{
    const id=n(r.owner_id),t=teamById.get(id);
    if(!t)throw Error("Unknown standings owner");
    const played=regular.filter(g=>n(g.home_owner_id)===id||n(g.away_owner_id)===id);
    let wins=0,losses=0,ties=0,pf=0,pa=0;
    for(const g of played){const home=n(g.home_owner_id)===id;pf+=n(home?g.home_score:g.away_score);pa+=n(home?g.away_score:g.home_score);if(g.winner==="TIE")ties++;else if(winner(g)===id)wins++;else losses++;}
    if(played.length!==end||wins!==n(r.wins)||losses!==n(r.losses)||ties!==n(r.ties)||Math.abs(pf-n(r.points_for))>0.1||Math.abs(pa-n(r.points_against))>0.1)throw Error("Regular season totals disagree with ESPN standings for owner "+id);
    return {owner_id:id,wins,losses,ties,points_for:r.points_for,points_against:r.points_against,regular_season_finish:hasSeeds?n(t.playoff_seed):null,final_finish:placements.get(id),playoff_appearance:!!r.playoff_appearance,championship_appearance:!!r.championship_appearance,champion:!!r.champion};
  });
  const gameRows=games.map(g=>{
    const period=n(g.matchup_period),post=period>end;
    const type=g.is_championship?"championship":g.is_third_place?"third_place":post?(g.is_consolation?"consolation":period===end+1?"semifinal":"playoff"):"regular";
    const weeks=league.scoringPeriodsByMatchup?.[period];
    const scoring=Array.isArray(weeks)?weeks.map(Number).filter(Number.isInteger):[];
    if(!scoring.length)throw Error("Missing official scoring periods for matchup "+period);
    return {matchup_period:period,scoring_period_start:Math.min(...scoring),scoring_period_end:Math.max(...scoring),matchup_type:type,playoff_tier:g.playoff_tier||null,home_owner_id:n(g.home_owner_id),away_owner_id:n(g.away_owner_id),home_team_id:n(g.home_team_id),away_team_id:n(g.away_team_id),home_team_name:g.home_team_name,away_team_name:g.away_team_name,home_score:n(g.home_score),away_score:n(g.away_score),winner:g.winner,is_playoff:post,is_championship:!!g.is_championship,is_third_place:!!g.is_third_place};
  });
  return {p_year:year,p_regular_end:end,p_teams:teams.map(t=>({espn_team_id:n(t.espn_team_id),owner_id:n(t.owner_id),team_name:t.team_name,division:t.division_name||null})),p_results:seasonResults,p_games:gameRows,p_champion:champ.ownerId,p_runner_up:loser(final),p_third:winner(third),p_score:n(champ.winnerScore).toFixed(2)+"–"+n(champ.runnerUpScore).toFixed(2)};
}
