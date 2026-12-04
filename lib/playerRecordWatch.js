import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "./supabaseAdmin";
import { getEspnLiveScoreMap } from "./espnLiveScore";
import { isRegularMatchup } from "./careerMilestones";
import { savedPlayerWeeks, readPlayerWeek } from "./playerWeekArchive";

export const WEEKLY_RECORD_FIRST_SEASON=2026;
const positions=["QB","RB","WR","TE","K","D/ST"];
const score=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Math.round(Number(v)*100);
const position=p=>String(p||"").toUpperCase()==="DST"?"D/ST":String(p||"").toUpperCase();
const update=(records,key,row)=>{if(!records[key]||row.points>records[key].points)records[key]=row;};

const archivedRecords=unstable_cache(async season=>{
  const seasonRecords={},weeklyRecords={};
  for(let offset=0;;offset+=500){
    const {data,error}=await supabaseAdmin.from("player_seasons").select("id,season_year,owner_id,espn_player_id,player_name,position,started_points,best_week,best_week_points").lt("season_year",season).order("id").range(offset,offset+499);
    if(error)throw Error(error.message);
    for(const r of data||[]){
      const pos=position(r.position);
      const row={name:r.player_name,year:r.season_year,week:r.best_week,position:pos,ownerId:Number(r.owner_id),playerId:Number(r.espn_player_id)};
      for(const [field,records] of [["started_points",seasonRecords],["best_week_points",weeklyRecords]]){
        if(field==="best_week_points"&&Number(r.season_year)<WEEKLY_RECORD_FIRST_SEASON)continue;
        const points=score(r[field]);if(points===null||points<=0)continue;
        update(records,"ALL",{...row,points});
        if(positions.includes(pos))update(records,pos,{...row,points});
      }
    }
    if(!data||data.length<500)break;
  }
  // Weekly benchmarks come from verified individual starter rows, not season summaries.
  for(let offset=0;;offset+=500){
    const {data,error}=await supabaseAdmin.from("player_weeks").select("id,season_year,scoring_period,owner_id,espn_player_id,player_name,position,fantasy_points").gte("season_year",WEEKLY_RECORD_FIRST_SEASON).lt("season_year",season).eq("started",true).order("id").range(offset,offset+499);
    if(error)throw Error(error.message);
    for(const r of data||[]){const points=score(r.fantasy_points),pos=position(r.position);if(points===null||points<=0)continue;const row={name:r.player_name,year:r.season_year,week:r.scoring_period,ownerId:Number(r.owner_id),playerId:Number(r.espn_player_id),position:pos,points};update(weeklyRecords,"ALL",row);if(positions.includes(pos))update(weeklyRecords,pos,row);}
    if(!data||data.length<500)break;
  }
  return {seasonRecords,weeklyRecords};
},["dirty-p-player-records-v3"],{revalidate:21600,tags:["season-all-stars","player-week-archive"]});

function extract(scores,teams,requireComplete=false){
  const rows=[];
  for(const t of teams){
    const lineup=scores.get(Number(t.espn_team_id))?.startingLineup||[];
    if(requireComplete&&!lineup.length)throw Error("Missing finalized lineup");
    const seen=new Set();
    for(const p of lineup){
      if(!p.playerId||seen.has(p.playerId))continue;
      seen.add(p.playerId);
      const points=score(p.actualPoints);
      if(points===null)continue;
      rows.push({playerId:Number(p.playerId),ownerId:Number(t.owner_id),name:p.name,position:position(p.position),points,projection:score(p.projectedPoints)});
    }
    if(requireComplete&&!rows.some(r=>r.ownerId===Number(t.owner_id)))throw Error("No final starter scores");
  }
  return rows;
}
const finalWeek=unstable_cache(async(season,week,period,teams,expected)=>{
  const scores=await getEspnLiveScoreMap(season,week,{matchupRostersOnly:true,matchupPeriod:period});
  const rows=extract(scores,teams,true);
  // Verify archived lineups against official matchup totals for single-week regular games.
  if(expected&&teams.some(t=>Math.abs(rows.filter(r=>r.ownerId===Number(t.owner_id)).reduce((s,r)=>s+r.points,0)-expected[String(t.owner_id)])>10))throw Error("Incomplete historical starter scores");
  return rows;
},["dirty-p-final-starter-scores-v2"],{revalidate:21600});
// Preserve the explicitly featured Gibbs chase independently of the general
// proximity filter and full-league lineup reconciliation.
function gibbsStarter(scores,teams){
  if(teams.some(t=>!scores.get(t.espn_team_id)?.startingLineup?.length))throw Error("Incomplete ESPN lineup scores");
  const matches=teams.flatMap(t=>(scores.get(t.espn_team_id).startingLineup||[]).filter(p=>p.name?.trim().toLowerCase()==="jahmyr gibbs").map(p=>({...p,ownerId:t.owner_id})));
  if(!matches.length)return {points:0};
  if(matches.length!==1||score(matches[0].actualPoints)===null)throw Error("Unverified Gibbs score");
  return {...matches[0],points:score(matches[0].actualPoints)};
}
const gibbsFinalWeek=unstable_cache(async(season,week,period,teams)=>{
  const scores=await getEspnLiveScoreMap(season,week,{matchupRostersOnly:true,matchupPeriod:period});
  return gibbsStarter(scores,teams);
},["dirty-p-gibbs-featured-week-v2"],{revalidate:21600});
async function featuredGibbs(season,week,end,teams,official,liveScores,owners,record,periodsByMatchup){
  if(season!==2026||!record)return null;
  const base={kind:"player-season-gibbs-featured",label:"DIRTY P SINGLE-SEASON SCORING RECORD",title:"Jahmyr Gibbs is chasing the Dirty P single-season scoring record",record:record.points/100,targetLabel:"All-time record",final:false,urgency:0};
  const weeks=[];
  for(let period=1;period<week;period++){
    const games=official.filter(g=>Number(g.matchup_period)===period);
    if(games.length!==5||games.some(g=>!g.completed))throw Error("Incomplete finalized matchup history");
    for(const w of periodsByMatchup?.[period]||[period])weeks.push({week:Number(w),period});
  }
  let total=0,ownerId=null;
  for(let i=0;i<weeks.length;i+=3){
    const batch=await Promise.all(weeks.slice(i,i+3).map(w=>gibbsFinalWeek(season,w.week,w.period,teams)));
    for(const r of batch){total+=r.points;if(r.ownerId)ownerId=r.ownerId;}
  }
  let currentIncluded=false;
  try{const current=gibbsStarter(liveScores,teams);total+=current.points;if(current.ownerId)ownerId=current.ownerId;currentIncluded=true;}catch{}
  const gap=record.points-total;
  return {...base,description:(owners.get(ownerId)||"Jahmyr Gibbs")+" · "+(currentIncluded?"Including current week":"Through last completed week")+" · benchmark: "+record.name+" ("+record.year+")",current:total/100,distance:Math.max(0,gap/100),status:gap<0?"Above record · pending final season total":gap===0?"At record":(gap/100).toFixed(2)+" points to tie"};
}
export async function getPlayerRecordWatches(league,week,liveScores){
  try{
    const season=Number(league.currentSeason),end=Number(league.regularSeasonMatchupCount);
    const teams=(league.currentTeams||[]).map(t=>({espn_team_id:Number(t.espn_team_id),owner_id:Number(t.owner_id)})).sort((a,b)=>a.owner_id-b.owner_id);
    if(!end||week>end||teams.length!==10||league.unmatchedEspnOwners?.length)return [];
    const owners=new Map((league.owners||[]).map(o=>[Number(o.id),o.name]));
    const {seasonRecords,weeklyRecords}=await archivedRecords(season);
    if(season<WEEKLY_RECORD_FIRST_SEASON)return [];
    const past=[];
    const official=(league.currentSeasonMatchups||[]).filter(isRegularMatchup);
    let completeHistory=true;
    for(let period=1;period<week;period++){
      const games=official.filter(g=>Number(g.matchup_period)===period);
      if(games.length!==5||games.some(g=>!g.completed)){completeHistory=false;break;}
      const periods=league.scoringPeriodsByMatchup?.[period]||[period];
      const expected=periods.length===1?Object.fromEntries(games.flatMap(g=>[[String(g.home_owner_id),score(g.home_score)],[String(g.away_owner_id),score(g.away_score)]])):null;
      for(const w of periods)past.push({week:Number(w),period,expected});
    }
    const saved=await savedPlayerWeeks(season);
    const totals=new Map(),currentWeekly={...weeklyRecords};
    const accumulate=(r,w)=>{
      const key=r.ownerId+":"+r.playerId;
      const previous=totals.get(key);
      totals.set(key,{...r,points:(previous?.points||0)+r.points});
      const row={...r,year:season,week:w};
      update(currentWeekly,"ALL",row);
      if(positions.includes(r.position))update(currentWeekly,r.position,row);
    };
    try{
      if(completeHistory)for(let i=0;i<past.length;i+=3){
        const batch=past.slice(i,i+3);
        const values=await Promise.all(batch.map(async p=>{
          if(!saved.has(p.week))return finalWeek(season,p.week,p.period,teams,p.expected);
          const rows=await readPlayerWeek(season,p.week);
          if(rows.length!==saved.get(p.week))throw Error("Saved Week "+p.week+" row count mismatch");
          return rows.map(r=>({playerId:Number(r.espn_player_id),ownerId:Number(r.owner_id),name:r.player_name,position:position(r.position),points:score(r.fantasy_points),projection:null}));
        }));
        values.forEach((rows,j)=>rows.forEach(r=>accumulate(r,batch[j].week)));
      }
    }catch(error){completeHistory=false;console.error("Player season history incomplete:",error.message);}
    const live=extract(liveScores,teams);
    const watches=[];
    const add=(r,target,kind,scope,points,projected,final=false)=>{
      if(!target||target.points<=0||points<=0)return;
      const gap=target.points-points;
      const limit=kind==="weekly"?Math.max(500,target.points*.12):Math.max(1000,target.points*.12);
      if(gap>limit&&(projected===null||target.points-projected>limit/2))return;
      const all=scope==="ALL";
      const historical=kind==="season";
      const title=(all?"Overall":scope)+" "+(kind==="weekly"?"weekly":"single-season")+" scoring record";
      const qualifier=historical?"All-time":"Since 2026";
      const status=points>target.points?(final?"Record broken!":"Above record · pending final score"):points===target.points?(final?"Record tied!":"At record · pending final score"):(gap/100).toFixed(2)+" points to tie";
      watches.push({kind:"player-"+kind+"-"+scope+"-"+r.ownerId+"-"+r.playerId,label:qualifier.toUpperCase()+" "+title.toUpperCase(),title:r.name+" · "+title,description:(owners.get(r.ownerId)||"Owner")+" · benchmark: "+target.name+" ("+target.year+(target.week?" W"+target.week:"")+")",current:points/100,record:target.points/100,distance:Math.max(0,gap/100),targetLabel:qualifier+" record",final,status,urgency:Math.abs(gap)/Math.max(1,target.points)});
    };
    const final=official.filter(g=>Number(g.matchup_period)===week).length===5&&official.filter(g=>Number(g.matchup_period)===week).every(g=>g.completed);
    for(const r of live){
      for(const scope of ["ALL",...(positions.includes(r.position)?[r.position]:[])]){
        if(completeHistory)add(r,currentWeekly[scope],"weekly",scope,r.points,r.projection,final);
      }
      if(completeHistory){const key=r.ownerId+":"+r.playerId;const old=totals.get(key);totals.set(key,{...r,points:(old?.points||0)+r.points});}
    }
    if(completeHistory)for(const r of totals.values()){
      for(const scope of ["ALL",...(positions.includes(r.position)?[r.position]:[])]){
        const target=seasonRecords[scope];
        if(target&&r.points>=target.points&&!live.some(p=>p.playerId===r.playerId&&p.ownerId===r.ownerId))continue;
        add(r,target,"season",scope,r.points,null,final&&week===end);
      }
    }
    if(season===2026&&!watches.some(w=>w.kind.startsWith("player-season-ALL-")&&w.title.startsWith("Jahmyr Gibbs ·"))){
      try{
        const featured=await featuredGibbs(season,week,end,teams,official,liveScores,owners,seasonRecords.ALL,league.scoringPeriodsByMatchup);
        if(featured)watches.unshift(featured);
      }catch(error){console.error("Featured Gibbs history unavailable:",error.message);}
    }
    return watches.sort((a,b)=>a.urgency-b.urgency||a.title.localeCompare(b.title));
  }catch(error){console.error("Player record watch unavailable:",error.message);return [];}
}
