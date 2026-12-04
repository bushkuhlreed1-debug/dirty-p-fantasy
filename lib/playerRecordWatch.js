import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "./supabaseAdmin";
import { getEspnLiveScoreMap } from "./espnLiveScore";

const getOverallPlayerRecord = unstable_cache(async season => {
  const {data,error} = await supabaseAdmin.from("player_seasons")
    .select("player_name,season_year,started_points")
    .lt("season_year",season).not("started_points","is",null)
    .order("started_points",{ascending:false}).limit(1);
  if(error) throw new Error(error.message);
  return data?.[0] || null;
}, ["dirty-p-overall-player-season-record-v1"], {revalidate:21600});

function gibbsPoints(scores, teamIds) {
  if (!teamIds.length || teamIds.some(id => !scores.get(id)?.startingLineup?.length)) return null;
  const players = [...scores.values()].flatMap(t => t.startingLineup || []);
  const gibbs = players.filter(p => p.name?.trim().toLowerCase() === "jahmyr gibbs");
  if (!gibbs.length) return 0;
  if (gibbs.length !== 1 || gibbs[0].actualPoints == null || !Number.isFinite(Number(gibbs[0].actualPoints))) return null;
  return Number(gibbs[0].actualPoints);
}

const completedWeekPoints = unstable_cache(async (season, week, teamIds) => {
  const scores = await getEspnLiveScoreMap(season, week, {matchupRostersOnly:true});
  const points = gibbsPoints(scores, teamIds);
  if(points === null) throw new Error("Incomplete ESPN lineup scores");
  return points;
}, ["dirty-p-gibbs-final-week-v1"], {revalidate:21600});

export async function getGibbsRecordWatch(league, week, liveScores) {
  try {
    const season=Number(league.currentSeason);
    const teamIds=(league.currentTeams||[]).map(t=>Number(t.espn_team_id)).sort((a,b)=>a-b);
    const end=Number(league.regularSeasonMatchupCount)||14;
    if(!teamIds.length || league.unmatchedEspnOwners?.length || week>end) return null;
    const past=Array.from({length:Math.max(0,week-1)},(_,i)=>i+1);
    const official=(league.currentSeasonMatchups||[]).filter(g=>!g.is_playoff&&!g.is_consolation);
    if(past.some(w=>{
      const games=official.filter(g=>Number(g.matchup_period)===w);
      return !games.length || games.length*2!==teamIds.length || games.some(g=>!g.completed);
    }))return null;
    const record=await getOverallPlayerRecord(season);
    if(!record)return null;
    const totals=[];
    // Bounded batches: avoid a burst of ESPN requests on the first cache fill.
    for(let i=0;i<past.length;i+=3) {
      totals.push(...await Promise.all(past.slice(i,i+3).map(w=>completedWeekPoints(season,w,teamIds))));
    }
    const current=gibbsPoints(liveScores,teamIds);
    const total=Math.round((totals.reduce((a,b)=>a+b,0)+(current??0))*100)/100;
    const target=Number(record.started_points);
    if(!Number.isFinite(target)||target<=0||total>=target)return null;
    return {kind:"player-season",label:"DIRTY P SINGLE-SEASON SCORING RECORD",title:"Jahmyr Gibbs is chasing the Dirty P single-season scoring record",
      description:(current===null?"Through last completed week":"Through current week")+" · "+record.player_name+" ("+record.season_year+") archive benchmark",
      current:total,record:target,distance:Math.max(0,target-total),surpassed:total>target,final:false,urgency:0};
  }catch(error){
    console.error("Gibbs record watch unavailable:",error.message);
    return null;
  }
}
