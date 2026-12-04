import { getEspnLeague } from "./espn";
import { getEspnLiveScoreMap } from "./espnLiveScore";
import { buildOwnerLookup, findSupabaseOwner } from "./leagueData";
import { supabaseAdmin } from "./supabaseAdmin";

export const FIRST_PLAYER_WEEK_SEASON=2026;
const cents=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Math.round(Number(v)*100);
export async function savedPlayerWeeks(year){
  const {data,error}=await supabaseAdmin.from("notification_state").select("state_key,state_value").like("state_key","player-week-archive:"+year+":%");
  if(error)throw Error(error.message);
  return new Map((data||[]).map(r=>[Number(r.state_key.split(":").at(-1)),Number(r.state_value?.rows)]));
}
export async function readPlayerWeek(year,week){
  const {data,error}=await supabaseAdmin.from("player_weeks").select("owner_id,espn_player_id,player_name,position,fantasy_points,dirty_p_team_name").eq("season_year",year).eq("scoring_period",week).eq("started",true).order("id");
  if(error)throw Error(error.message);
  return data||[];
}
export async function archivePlayerWeeks(season,limit=14){
  const league=await getEspnLeague(season);
  const year=Number(league.season);
  if(year<FIRST_PLAYER_WEEK_SEASON)return {year,saved:[],errors:[]};
  const saved=await savedPlayerWeeks(year);
  const {data:owners,error}=await supabaseAdmin.from("owners").select("id,name");
  if(error)throw Error(error.message);
  const lookup=buildOwnerLookup(owners||[]);
  const teams=new Map(league.teams.map(t=>[Number(t.espnTeamId),{team:t,owner:findSupabaseOwner(lookup,t.ownerName)}]));
  if(teams.size!==10||[...teams.values()].some(t=>!t.owner)||new Set([...teams.values()].map(t=>t.owner.id)).size!==10)throw Error("Unmapped ESPN owners");
  const pending=[];
  for(let period=1;period<=league.regularSeasonMatchupCount;period++){
    const games=league.matchups.filter(g=>!g.isPlayoff&&g.matchupPeriod===period);
    if(games.length!==5||games.some(g=>!g.completed))continue;
    const weeks=league.scoringPeriodsByMatchup[period]||[period];
    if(weeks.length!==1)throw Error("Multi-week regular-season matchups require separate score verification");
    const week=Number(weeks[0]);
    if(saved.has(week))continue;
    pending.push({week,period,games});
  }
  const results=[],errors=[];
  for(let i=0;i<Math.min(pending.length,limit);i+=3){
    const batch=pending.slice(i,Math.min(i+3,limit));
    const settled=await Promise.allSettled(batch.map(async({week,period,games})=>{
      const expected=new Map();
      for(const g of games){
        expected.set(Number(g.homeEspnTeamId),cents(g.homeScore));
        expected.set(Number(g.awayEspnTeamId),cents(g.awayScore));
      }
      if(expected.size!==10||[...expected.values()].some(v=>v===null))throw Error("Missing official team scores");
      const scores=await getEspnLiveScoreMap(year,week,{matchupRostersOnly:true,matchupPeriod:period});
      const rows=[];
      for(const [id,total] of expected){
        const {team,owner}=teams.get(id)||{};
        const starters=scores.get(id)?.startingLineup||[];
        if(!owner||!starters.length)throw Error("Missing starter lineup for team "+id);
        let sum=0;const seen=new Set();
        for(const p of starters){
          const pid=Number(p.playerId);
          if(!Number.isInteger(pid)||pid===0||seen.has(pid)||!p.name||!p.position)throw Error("Invalid starter data for team "+id);
          seen.add(pid);
          const actual=cents(p.actualPoints);
          // Never store an unknown value as an actual zero.
          if(actual===null)continue;
          sum+=actual;
          rows.push({owner_id:owner.id,espn_player_id:pid,player_name:p.name,position:p.position,dirty_p_team_name:team.teamName,lineup_slot_id:p.slotId??null,fantasy_points:actual/100});
        }
        if(!rows.some(r=>r.owner_id===owner.id)||Math.abs(sum-total)>10)throw Error("Starter points do not reconcile with official team "+id+" score");
      }
      const write=await supabaseAdmin.rpc("archive_dirty_p_player_week",{p_year:year,p_week:week,p_rows:rows});
      if(write.error)throw Error(write.error.message);
      return write.data;
    }));
    settled.forEach((r,j)=>r.status==="fulfilled"?results.push(r.value):errors.push({week:batch[j].week,error:r.reason?.message||"Unknown error"}));
  }
  return {year,saved:results,errors,remaining:Math.max(0,pending.length-results.length)};
}
