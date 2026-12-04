
import Image from "next/image";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import { supabaseAdmin } from "../lib/supabaseAdmin";
import { getLeagueData } from "../lib/leagueData";
import { getMatchupIntel } from "../lib/matchupIntel";
import { getEspnLiveScoreMap } from "../lib/espnLiveScore";
import { canonicalNflTeam, getNflGameMap, getScoreboardRefresh } from "../lib/nflGameScores";
import { getNflPlayerBoxScores } from "../lib/nflPlayerBoxScores";
import NflLogoRibbon from "./components/NflLogoRibbon";
import AutoRefresh from "./components/AutoRefresh";
import DidYouKnow from "./components/DidYouKnow";
import HomeCategory from "./components/HomeCategory";
import SeasonPhaseTabs from "./components/SeasonPhaseTabs";
import MatchupLineupSwitcher from "./components/MatchupLineupSwitcher";
import { buildRecordWatches, buildPlayoffPulse } from "../lib/liveFeatures";
import { getPlayerRecordWatches } from "../lib/playerRecordWatch";
import { regularSeasonFinished } from "../lib/regularSeasonFinished";
import { getCompletedSeasonChampion } from "../lib/completedSeasonChampion";
import { buildWeekHistory } from "../lib/weekHistory";

export const dynamic = "force-dynamic";


const PLAYOFF_TEAMS = 4;

// Permanent designated rivalry pairings. Week 11 is Rivalry Week; ESPN schedule determines actual matchups.
const RIVALS = [
  ["Reed Bushkuhl", "Austin Lloyd"],
  ["Ryan Goodlett", "Matthew Aitkens"],
  ["Tyler Guenther", "Edward Wachtel"],
  ["Brent Fleischer", "Valentin Almendarez"],
  ["Jacob Madden", "Cody Stinnett"],
];

// =====================================================
// HELPERS
// =====================================================

function valueOrNull(value) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    !Number.isFinite(Number(value))
  ) {
    return null;
  }
  return Number(value);
}

function n(value) {
  return valueOrNull(value) ?? 0;
}

function points(value) {
  const result = valueOrNull(value);
  return result === null ? "—" : result.toFixed(2);
}

function one(value) {
  const result = valueOrNull(value);
  return result === null ? "—" : result.toFixed(1);
}

function record(team) {
  if (!team) return "—";

  const base = `${n(team.wins)}-${n(team.losses)}`;

  return n(team.ties)
    ? `${base}-${n(team.ties)}`
    : base;
}

function first(name) {
  return (
    String(name || "").trim().split(" ")[0] ||
    "Owner"
  );
}

function isRival(a, b) {
  const x = String(a || "").toLowerCase();
  const y = String(b || "").toLowerCase();

  return RIVALS.some(([one, two]) => {
    const p = one.toLowerCase();
    const q = two.toLowerCase();

    return (
      (x === p && y === q) ||
      (x === q && y === p)
    );
  });
}

// Give each designated rivalry its own matchup storyline.
function rivalryStory(a, b, series, awayStanding, homeStanding) {
  const names = [a, b].map(name => String(name || "").toLowerCase());
  const includes = (name) => names.includes(name.toLowerCase());
  const gamesPlayed = n(series.aWins) + n(series.bWins) + n(series.ties);
  const margin = Math.abs(n(series.aWins) - n(series.bWins));
  const history = gamesPlayed === 0
    ? "This matchup is writing the first chapter of its head-to-head history."
    : margin === 0
      ? `Their all-time series is tied after ${gamesPlayed} meetings, so this one breaks the deadlock.`
      : margin === 1
        ? "The all-time series is separated by just one game, adding another chapter to a tight rivalry."
        : "The trailing owner has a chance to cut into the all-time series gap.";

  if (includes("Reed Bushkuhl") && includes("Austin Lloyd")) {
    return `Reed and Austin have their own score to settle in Rivalry Week. ${history}`;
  }
  if (includes("Ryan Goodlett") && includes("Matthew Aitkens")) {
    return `Ryan and Matthew get another head-to-head showdown with plenty to talk about afterward. ${history}`;
  }
  if (includes("Tyler Guenther") && includes("Edward Wachtel")) {
    return `Tyler and Edward meet with the historical bragging rights up for grabs again. ${history}`;
  }
  if (includes("Brent Fleischer") && includes("Valentin Almendarez")) {
    return `Brent and Valentin renew their Rivalry Week matchup, with a chance to rewrite the head-to-head story. ${history}`;
  }
  if (includes("Jacob Madden") && includes("Cody Stinnett")) {
    return `Cody and Jacob square off in a matchup where the all-time results are part of the stakes. ${history}`;
  }
  return `A rivalry with its own history takes center stage this week. ${history}`;
}

function isFinal(game) {
  const winner = String(
    game?.winner || ""
  ).toUpperCase();

  return (
    game?.completed === true ||
    game?.is_final === true ||
    String(
      game?.status || ""
    ).toUpperCase() === "FINAL" ||
    ["HOME", "AWAY", "TIE"].includes(winner)
  );
}

function pairKey(game) {
  const a = n(game.home_owner_id);
  const b = n(game.away_owner_id);

  return (
    `${Math.min(a, b)}-${Math.max(a, b)}`
  );
}

function getWinner(game) {
  const winner = String(
    game?.winner || ""
  ).toUpperCase();

  if (winner === "HOME") {
    return n(game.home_owner_id);
  }

  if (winner === "AWAY") {
    return n(game.away_owner_id);
  }

  if (winner === "TIE") {
    return null;
  }

  if (!isFinal(game)) {
    return null;
  }

  const home = valueOrNull(game.home_score);
  const away = valueOrNull(game.away_score);

  if (home === null || away === null) {
    return null;
  }

  if (home > away) {
    return n(game.home_owner_id);
  }

  if (away > home) {
    return n(game.away_owner_id);
  }

  return null;
}

function headToHead(games, a, b) {
  let aWins = 0;
  let bWins = 0;
  let ties = 0;

  for (const game of games) {
    const home = n(game.home_owner_id);
    const away = n(game.away_owner_id);

    const matching =
      (home === a && away === b) ||
      (home === b && away === a);

    if (!matching || !isFinal(game)) {
      continue;
    }

    if (
      String(game.winner).toUpperCase() ===
      "TIE"
    ) {
      ties++;
      continue;
    }

    const winner = getWinner(game);

    if (winner === a) aWins++;
    if (winner === b) bWins++;
  }

  return { aWins, bWins, ties };
}

function seriesText(series, a, b) {
  const { aWins, bWins, ties } = series;

  if (!aWins && !bWins && !ties) {
    return "No previous completed meetings";
  }

  if (aWins > bWins) {
    return (
      `${a} leads the all-time series ` +
      `${aWins}-${bWins}`
    );
  }

  if (bWins > aWins) {
    return (
      `${b} leads the all-time series ` +
      `${bWins}-${aWins}`
    );
  }

  return (
    `All-time series tied ${aWins}-${bWins}`
  );
}

// =====================================================
// STANDINGS
// =====================================================

function buildDivisionRaces(divisions, standings, schedule, week, end, liveStandings) {
  if(divisions.length!==2||divisions.some(d=>d.id==="unassigned"))return [];
  const last=Number(end)||Math.max(0,...schedule.map(g=>Number(g.matchup_period)||0));
  const pending=[...new Map(schedule.filter(g=>Number(g.matchup_period)>=Number(week)&&Number(g.matchup_period)<=last&&!g.completed&&!g.is_final&&String(g.status||"").toUpperCase()!=="FINAL"&&!["HOME","AWAY","TIE"].includes(String(g.winner||"").toUpperCase())).map(g=>[[g.matchup_period,...[Number(g.home_owner_id),Number(g.away_owner_id)].sort((a,b)=>a-b)].join(":"),{week:Number(g.matchup_period),h:Number(g.home_owner_id),a:Number(g.away_owner_id)}])).values()];
  const names=new Map(standings.map(t=>[t.ownerId,t.ownerName.split(" ")[0]]));
  const pct=t=>(t.wins+t.ties/2)/Math.max(1,t.wins+t.losses+t.ties);
  const fmt=t=>`${t.wins}-${t.losses}${t.ties?`-${t.ties}`:""}`;
  return divisions.flatMap(d=>{
    const ids=new Set(d.teams.map(t=>t.ownerId));
    const games=pending.filter(g=>ids.has(g.h)||ids.has(g.a));
    if(!games.length)return [];
    const remaining=t=>games.filter(g=>g.h===t.ownerId||g.a===t.ownerId);
    const rows=d.teams.map(t=>({...t,remaining:remaining(t),racePoints:liveStandings?.byId.get(t.ownerId)?.pf??t.pointsFor}));
    const leader=rows[0];
    const lower=t=>pct({...t,losses:t.losses+t.remaining.length});
    const upper=t=>pct({...t,wins:t.wins+t.remaining.length});
    let candidates=rows.filter(t=>upper(t)+1e-10>=Math.max(...rows.filter(o=>o.ownerId!==t.ownerId).map(lower)));
    // Resolve shared-opponent constraints in the remaining schedule. Any tied
    // best record is treated as potentially winning on future scoring.
    if(games.length<=10){
      const possible=new Set(),state=new Map(rows.map(t=>[t.ownerId,{...t}]));
      function visit(k){
        if(possible.size===candidates.length)return;
        if(k===games.length){
          const max=Math.max(...[...state.values()].map(pct));
          for(const t of candidates)if(pct(state.get(t.ownerId))+1e-10>=max)possible.add(t.ownerId);
          return;
        }
        const {h,a}=games[k];
        for(const [hk,ak] of [["wins","losses"],["losses","wins"],["ties","ties"]]){
          if(state.has(h))state.get(h)[hk]++;
          if(state.has(a))state.get(a)[ak]++;
          visit(k+1);
          if(state.has(h))state.get(h)[hk]--;
          if(state.has(a))state.get(a)[ak]--;
        }
      }
      visit(0);
      candidates=candidates.filter(t=>possible.has(t.ownerId));
    }
    if(candidates.length<2)return [];
    const opponent=(t,g)=>names.get(g.h===t.ownerId?g.a:g.h)||"Opponent";
    const contenders=candidates.map(t=>({...t,best:fmt({...t,wins:t.wins+t.remaining.length}),games:t.remaining.map(g=>({week:g.week,opponent:opponent(t,g)})),gap:Math.round((leader.racePoints-t.racePoints)*100)/100,
      winOutGuarantees:rows.filter(o=>o.ownerId!==t.ownerId).every(o=>{
        const shared=o.remaining.filter(g=>g.h===t.ownerId||g.a===t.ownerId).length;
        return upper(t)>pct({...o,wins:o.wins+o.remaining.length-shared,losses:o.losses+shared})+1e-10;
      })}));
    const chase=contenders.find(t=>t.ownerId!==leader.ownerId&&leader.wins===t.wins+1&&leader.losses+1===t.losses&&leader.ties===t.ties&&t.remaining.some(g=>g.week===Number(week))&&leader.remaining.some(g=>g.week===Number(week)));
    let showdown=null;
    if(chase&&Number(week)===last-1&&chase.remaining.length===2&&leader.remaining.length===2){
      const lg=leader.remaining.find(g=>g.week===Number(week)),cg=chase.remaining.find(g=>g.week===Number(week));
      const otherMax=Math.max(-1,...rows.filter(t=>t.ownerId!==leader.ownerId&&t.ownerId!==chase.ownerId).map(upper));
      const tied={...leader,losses:leader.losses+1};
      const winningPct=pct({...tied,wins:tied.wins+1});
      const losingPct=pct({...tied,losses:tied.losses+1});
      showdown={leader:names.get(leader.ownerId),chaser:names.get(chase.ownerId),leaderOpponent:opponent(leader,lg),chaserOpponent:opponent(chase,cg),tiedRecord:fmt(tied),nextWeek:last,leaderNext:opponent(leader,leader.remaining.find(g=>g.week===last)),chaserNext:opponent(chase,chase.remaining.find(g=>g.week===last)),winningRecord:fmt({...tied,wins:tied.wins+1}),losingRecord:fmt({...tied,losses:tied.losses+1}),othersCanTieWin:otherMax+1e-10>=winningPct,othersCanTieLoss:otherMax+1e-10>=losingPct};
    }
    const scoringOrder=[...contenders].sort((a,b)=>b.racePoints-a.racePoints);
    const edge=scoringOrder[0],runner=scoringOrder[1];
    const tiebreak={name:names.get(edge.ownerId),opponent:names.get(runner.ownerId),gap:Math.round((edge.racePoints-runner.racePoints)*100)/100};
    if(showdown){
      const gap=Math.round((leader.racePoints-chase.racePoints)*100)/100;
      showdown.pointEdge={name:gap>=0?showdown.leader:showdown.chaser,opponent:gap>=0?showdown.chaser:showdown.leader,gap:Math.abs(gap)};
    }
    return [{id:d.id,name:d.name,leader:leader.ownerName.split(" ")[0],contenders,showdown,tiebreak}];
  });
}

function playoffPointsRace(standings, liveStandings, pulse, currentTeams, statusMap, divisionRaces = []) {
  const statusByOwner=new Map((pulse?.movers||[]).map(t=>[Number(t.ownerId),t.status]));
  const espnByOwner=new Map(currentTeams.map(t=>[Number(t.owner_id),t.espn_playoff_pct]));
  const pct=t=>(t.wins+t.ties/2)/Math.max(1,t.wins+t.losses+t.ties);
  const tiedLeaders=new Set();
  for(const race of divisionRaces){
    const pool=standings.filter(t=>String(t.divisionId)===String(race.id));
    const best=Math.max(...pool.map(pct));
    const tied=pool.filter(t=>Math.abs(pct(t)-best)<1e-10);
    if(tied.length>1)for(const t of tied)tiedLeaders.add(t.ownerId);
  }
  let fallback=false;
  const rows=standings.flatMap(t=>{
    const position=statusMap.get(t.ownerId);
    const tiedLeader=position==="Division Leader"&&tiedLeaders.has(t.ownerId);
    if(position==="Division Leader"&&!tiedLeader)return [];
    const modelStatus=statusByOwner.get(t.ownerId);
    const espn=espnByOwner.get(t.ownerId);
    const hasEspn=espn!=null&&espn!==""&&Number.isFinite(Number(espn));
    if(modelStatus==="Eliminated")return [];
    const clinched=modelStatus==="Clinched";
    const espnClinched=!modelStatus&&hasEspn&&Number(espn)===1;
    if(!modelStatus&&hasEspn&&Number(espn)===0){fallback=true;return [];}
    if((clinched||espnClinched)&&!tiedLeader&&position!=="Wild Card"&&position!=="Playoff Position")return [];
    if(!modelStatus||espnClinched)fallback=true;
    return [{...t,racePoints:liveStandings?.byId.get(t.ownerId)?.pf??t.pointsFor,
      raceStatus:clinched?"Clinched playoff berth":espnClinched?"ESPN 100%":tiedLeader?"Tied for division lead":position==="Wild Card"?"Current wild card":position==="Playoff Position"?"Current playoff spot":"Chasing a wild card",
      raceClinched:clinched||espnClinched}];
  }).sort((a,b)=>{
    return pct(b)-pct(a)||b.racePoints-a.racePoints||a.ownerName.localeCompare(b.ownerName);
  });
  return {rows,fallback};
}

function buildLiveStandings(standings, schedule, week, liveScores, nflGames, count, rule, seasonEnd) {
  const number=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
  if(Number(week)>Number(seasonEnd||Infinity)||!liveScores?.size)return null;
  const final=g=>g.completed===true||g.is_final===true||["HOME","AWAY","TIE"].includes(String(g.winner||"").toUpperCase());
  const rows=standings.map(t=>({...t,pf:0,pa:0,played:0,officialWins:0,officialLosses:0,officialTies:0,projectedWins:t.wins,projectedLosses:t.losses,projectedTies:t.ties,projectedPF:0,projectedPA:0}));
  const byId=new Map(rows.map(t=>[t.ownerId,t]));
  const head=new Map();
  const div=new Map(rows.map(t=>[t.ownerId,{w:0,g:0}]));
  function result(h,a,win,headMap=head,divisionMap=div){
    const key=[h.ownerId,a.ownerId].sort((x,y)=>x-y).join(":");
    const entry=headMap.get(key)||{games:0,wins:new Map()};
    entry.games++;
    for(const t of [h,a])entry.wins.set(t.ownerId,(entry.wins.get(t.ownerId)||0)+(win===null?.5:Number(win===t.ownerId)));
    headMap.set(key,entry);
    if(h.divisionId!=null&&h.divisionId!==""&&String(h.divisionId)===String(a.divisionId)){
      for(const t of [h,a]){const d=divisionMap.get(t.ownerId);d.g++;d.w+=win===null?.5:Number(win===t.ownerId);}
    }
  }
  const games=[...new Map(schedule.filter(g=>!g.is_playoff&&!g.is_consolation&&Number(g.matchup_period)<=Number(week))
    .map(g=>[[g.matchup_period,...[Number(g.home_owner_id),Number(g.away_owner_id)].sort((a,b)=>a-b)].join(":"),g])).values()];
  const pending=[];
  for(const g of games){
    const h=byId.get(Number(g.home_owner_id)),a=byId.get(Number(g.away_owner_id));
    if(!h||!a)return null;
    if(!final(g)){if(Number(g.matchup_period)!==Number(week))return null;pending.push({h,a});continue;}
    const hs=number(g.home_score),as=number(g.away_score);
    if(hs===null||as===null)return null;
    h.pf+=hs;h.pa+=as;a.pf+=as;a.pa+=hs;h.played++;a.played++;
    const winner=String(g.winner||"").toUpperCase();
    const win=winner==="HOME"?h.ownerId:winner==="AWAY"?a.ownerId:winner==="TIE"?null:hs>as?h.ownerId:as>hs?a.ownerId:null;
    for(const t of [h,a]){if(win===null)t.officialTies++;else if(win===t.ownerId)t.officialWins++;else t.officialLosses++;}
    result(h,a,win);
  }
  if(!rows.every(t=>t.officialWins===t.wins&&t.officialLosses===t.losses&&t.officialTies===t.ties))return null;
  if(!pending.length)return null;
  const liveHead=new Map([...head].map(([key,v])=>[key,{games:v.games,wins:new Map(v.wins)}]));
  const liveDiv=new Map([...div].map(([key,v])=>[key,{...v}]));
  for(const t of rows){t.projectedPF=t.pf;t.projectedPA=t.pa;t.liveWins=t.wins;t.liveLosses=t.losses;t.liveTies=t.ties;}
  let projectionAvailable=true;
  const active=new Set();
  function score(t){
    const s=liveScores.get(t.espnTeamId);
    const actual=number(s?.currentPoints);
    const starters=s?.startingLineup||s?.starters||[];
    const locked=starters.length>0&&starters.every(p=>nflGames[String(p.nflTeam||"").toUpperCase()]?.state==="post");
    return {actual,projection:locked?actual:number(s?.liveProjectedPoints)};
  }
  for(const {h,a} of pending){
    if(active.has(h.ownerId)||active.has(a.ownerId))return null;
    active.add(h.ownerId);active.add(a.ownerId);
    const hs=score(h),as=score(a);
    if(hs.actual===null||as.actual===null)return null;
    h.pf+=hs.actual;h.pa+=as.actual;a.pf+=as.actual;a.pa+=hs.actual;
    const liveWinner=hs.actual>as.actual?h.ownerId:as.actual>hs.actual?a.ownerId:null;
    for(const t of [h,a]){if(liveWinner===null)t.liveTies++;else if(liveWinner===t.ownerId)t.liveWins++;else t.liveLosses++;}
    result(h,a,liveWinner,liveHead,liveDiv);
    if(hs.projection===null||as.projection===null){projectionAvailable=false;continue;}
    h.projectedPF+=hs.projection;h.projectedPA+=as.projection;a.projectedPF+=as.projection;a.projectedPA+=hs.projection;
    const win=hs.projection>as.projection?h.ownerId:as.projection>hs.projection?a.ownerId:null;
    for(const t of [h,a]){if(win===null)t.projectedTies++;else if(win===t.ownerId)t.projectedWins++;else t.projectedLosses++;}
    result(h,a,win);
  }
  const rate=t=>(t.projectedWins+t.projectedTies/2)/Math.max(1,t.projectedWins+t.projectedLosses+t.projectedTies);
  const seeding=String(rule||"").toUpperCase();
  function rank(pool,actual=false,boundary=1){
    const rateFor=actual?t=>(t.liveWins+t.liveTies/2)/Math.max(1,t.liveWins+t.liveLosses+t.liveTies):rate;
    const headFor=actual?liveHead:head;
    const divFor=actual?liveDiv:div;
    const list=[...pool].sort((a,b)=>rateFor(b)-rateFor(a));
    const out=[];
    for(let i=0;i<list.length;){
      let j=i+1;while(j<list.length&&Math.abs(rateFor(list[j])-rateFor(list[i]))<1e-10)j++;
      const tied=list.slice(i,j);
      const mini=tied.map(a=>tied.reduce((acc,b)=>{const x=headFor.get([a.ownerId,b.ownerId].sort((x,y)=>x-y).join(":"));return {g:acc.g+(x?.games||0),w:acc.w+(x?.wins.get(a.ownerId)||0)};},{g:0,w:0}));
      const h2h=/H2H|HEAD.TO.HEAD/.test(seeding)&&mini[0].g>0&&mini.every(x=>x.g===mini[0].g);
      const hw=new Map(tied.map((t,k)=>[t.ownerId,mini[k].w]));
      const dr=t=>{const d=divFor.get(t.ownerId);return d.g?d.w/d.g:0;};
      const compare=(a,b)=>(h2h?hw.get(b.ownerId)-hw.get(a.ownerId):0)||(/INTRA|DIVISION/.test(seeding)?dr(b)-dr(a):0)||(/POINTS_AGAINST|AGAINST/.test(seeding)?(actual?b.pa-a.pa:b.projectedPA-a.projectedPA):(actual?b.pf-a.pf:b.projectedPF-a.projectedPF));
      tied.sort((a,b)=>compare(a,b)||a.ownerId-b.ownerId);
      if(actual&&boundary>i&&boundary<j&&Math.abs(compare(tied[boundary-i-1],tied[boundary-i]))<0.005)return [];
      out.push(...tied);i=j;
    }
    return out;
  }
  const groups=new Map();
  for(const t of rows){if(t.divisionId==null||t.divisionId==="")continue;const k=String(t.divisionId);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}
  const leaders=groups.size===2&&[...groups.values()].flat().length===rows.length?rank([...groups.values()].map(g=>rank(g)[0])):[];
  const leaderIds=new Set(leaders.map(t=>t.ownerId));
  const projected=[...leaders,...rank(rows.filter(t=>!leaderIds.has(t.ownerId)))];
  if(projectionAvailable)projected.forEach((t,i)=>{t.projectedSeed=i+1;t.projectedStatus=i>=count?"Outside":leaderIds.has(t.ownerId)?"Division Leader":"Wild Card";});
  const cutoff=projectionAvailable?projected[count-1]:null;
  const rivals=cutoff?projected.filter((t,i)=>i>=Math.max(0,leaders.length)&&t.ownerId!==cutoff.ownerId&&Math.abs(rate(t)-rate(cutoff))<1e-10):[];
  const comparisons=rivals.map(t=>({a:cutoff.ownerName,b:t.ownerName,gap:Math.round((cutoff.pf-t.pf)*100)/100,projectedGap:Math.round((cutoff.projectedPF-t.projectedPF)*100)/100}));
  const liveDivisionLeaders=new Map();
  if(groups.size===2&&[...groups.values()].flat().length===rows.length)for(const [id,group] of groups){const leader=rank(group,true)[0];if(leader)liveDivisionLeaders.set(id,leader.ownerId);}
  // Actual points and as-scored wins determine the live playoff field,
  // independently of projected end-of-game scores.
  const liveLeaderIds=new Set(liveDivisionLeaders.values());
  const liveSlots=Math.max(0,count-liveLeaderIds.size);
  const livePool=rows.filter(t=>!liveLeaderIds.has(t.ownerId));
  const liveWildCards=rank(livePool,true,liveSlots).slice(0,liveSlots);
  const liveFieldAvailable=liveLeaderIds.size===2&&liveWildCards.length===liveSlots;
  if(liveFieldAvailable){
    const wildIds=new Set(liveWildCards.map(t=>t.ownerId));
    for(const t of rows)t.liveStatus=liveLeaderIds.has(t.ownerId)?"Division Leader":wildIds.has(t.ownerId)?"Wild Card":"Outside";
  }
  return {byId,projectionAvailable,comparisons,liveDivisionLeaders,liveFieldAvailable};
}

function buildStandings(teams, results, owners) {
  const ownerNames = new Map(
    owners.map(owner => [
      n(owner.id),
      owner.name
    ])
  );

  const resultsByOwner = new Map(
    results.map(result => [
      n(result.owner_id),
      result
    ])
  );

  return teams
    .map(team => {
      const ownerId = n(
        team.owner_id ?? team.ownerId
      );

      const result =
        resultsByOwner.get(ownerId);

      return {
        ownerId,

        ownerName:
          ownerNames.get(ownerId) ||
          team.ownerName ||
          "Unknown Owner",

        teamName:
          team.team_name ||
          team.teamName ||
          "Unknown Team",

        espnTeamId: n(
          team.espnTeamId ??
          team.espn_team_id ??
          team.id
        ),

        seed: n(
          team.playoffSeed ??
          team.playoff_seed ??
          team.seed
        ),

        divisionId:
          team.division_id ??
          team.divisionId ??
          null,

        divisionName:
          team.division_name ??
          team.divisionName ??
          null,

        wins: n(
          team.wins ??
          result?.wins
        ),

        losses: n(
          team.losses ??
          result?.losses
        ),

        ties: n(
          team.ties ??
          result?.ties
        ),

        pointsFor: n(
          team.pointsFor ??
          team.points_for ??
          result?.points_for
        ),

        pointsAgainst: n(
          team.pointsAgainst ??
          team.points_against ??
          result?.points_against
        )
      };
    })
    .filter(team => team.ownerId > 0)
    .sort((a, b) => {
      const aSeed = a.seed || 999;
      const bSeed = b.seed || 999;

      return (
        aSeed - bSeed ||
        b.wins - a.wins ||
        b.pointsFor - a.pointsFor
      );
    });
}

// Prefer ESPN seeding when available.
// Otherwise use record and points scored.

function standingsRank(a, b) {
  const aSeed =
    a.seed > 0 ? a.seed : 999;

  const bSeed =
    b.seed > 0 ? b.seed : 999;

  const aPlayed =
    a.wins + a.losses + a.ties;

  const bPlayed =
    b.wins + b.losses + b.ties;

  const aPct = aPlayed
    ? (a.wins + a.ties / 2) / aPlayed
    : 0;

  const bPct = bPlayed
    ? (b.wins + b.ties / 2) / bPlayed
    : 0;

  return (
    aSeed - bSeed ||
    bPct - aPct ||
    b.wins - a.wins ||
    b.pointsFor - a.pointsFor ||
    a.ownerName.localeCompare(b.ownerName)
  );
}

// =====================================================
// TWO-DIVISION PLAYOFF STANDINGS
// =====================================================

function buildDivisionStandings(
  standings,
  playoffCount
) {
  const groups = new Map();

  for (const team of standings) {
    const key =
      team.divisionId === null ||
      team.divisionId === undefined ||
      team.divisionId === ""
        ? "unassigned"
        : String(team.divisionId);

    if (!groups.has(key)) {
      groups.set(key, {
        id: key,

        name:
          team.divisionName ||
          (
            key === "unassigned"
              ? "Unassigned Division"
              : `Division ${key}`
          ),

        teams: []
      });
    }

    groups.get(key).teams.push(team);
  }

  const divisions = [
    ...groups.values()
  ]
    .map(group => ({
      ...group,
      teams: [...group.teams]
        .sort(standingsRank)
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name)
    );

  const hasTwoDivisions =
    divisions.length === 2 &&
    !groups.has("unassigned");

  const statusMap = new Map(
    standings.map(team => [
      team.ownerId,
      "Outside"
    ])
  );

  if (hasTwoDivisions) {
    // Each division leader receives
    // an automatic playoff position.

    const leaders = divisions.map(
      group => group.teams[0]
    );

    const leaderIds = new Set(
      leaders.map(team => team.ownerId)
    );

    for (const leader of leaders) {
      statusMap.set(
        leader.ownerId,
        "Division Leader"
      );
    }

    // Remaining playoff spots go to
    // the highest-ranked non-leaders.

    const wildCards = standings
      .filter(
        team =>
          !leaderIds.has(team.ownerId)
      )
      .sort(standingsRank)
      .slice(
        0,
        Math.max(
          0,
          playoffCount - leaders.length
        )
      );

    for (const team of wildCards) {
      statusMap.set(
        team.ownerId,
        "Wild Card"
      );
    }
  } else {
    // Fallback when there are not
    // exactly two divisions.

    const playoffTeams = [
      ...standings
    ]
      .sort(standingsRank)
      .slice(0, playoffCount);

    for (const team of playoffTeams) {
      statusMap.set(
        team.ownerId,
        "Playoff Position"
      );
    }
  }

  return {
    divisions,
    statusMap,
    hasTwoDivisions
  };
}

// =====================================================
// WEEKLY RECAP
// =====================================================

function buildRecap(
  games,
  week,
  ownerMap
) {
  const unique = new Map();

  for (const game of games) {
    if (
      n(game.matchup_period) !== week ||
      !isFinal(game) ||
      valueOrNull(game.home_score) === null ||
      valueOrNull(game.away_score) === null
    ) {
      continue;
    }

    unique.set(
      pairKey(game),
      game
    );
  }

  if (!unique.size) {
    return null;
  }

  const results = [
    ...unique.values()
  ].map(game => {
    const awayId =
      n(game.away_owner_id);

    const homeId =
      n(game.home_owner_id);

    const awayScore =
      n(game.away_score);

    const homeScore =
      n(game.home_score);

    return {
      id: pairKey(game),
      awayId,
      homeId,

      awayName:
        ownerMap.get(awayId) ||
        "Away",

      homeName:
        ownerMap.get(homeId) ||
        "Home",

      awayScore,
      homeScore,

      margin:
        Math.abs(
          awayScore - homeScore
        ),

      total:
        awayScore + homeScore,

      winnerId: getWinner(game)
    };
  });

  const performances =
    results.flatMap(game => [
      {
        ownerId: game.awayId,
        name: game.awayName,
        score: game.awayScore
      },
      {
        ownerId: game.homeId,
        name: game.homeName,
        score: game.homeScore
      }
    ]);

  const decisive = results.filter(
    game =>
      game.awayScore !==
      game.homeScore
  );

  const blowout = [
    ...decisive
  ].sort(
    (a, b) =>
      b.margin - a.margin
  )[0] || null;

  const closest = [
    ...results
  ].sort(
    (a, b) =>
      a.margin - b.margin
  )[0];

  const shootout = [
    ...results
  ].sort(
    (a, b) =>
      b.total - a.total
  )[0];

  const totalPoints =
    performances.reduce(
      (sum, item) =>
        sum + item.score,
      0
    );

  const average =
    performances.length
      ? totalPoints /
        performances.length
      : 0;

  return {
    week,
    results,
    blowout,
    closest,
    shootout,
    average,
    totalPoints
  };
}

function RecapStat({
  label,
  name,
  value,
  detail
}) {
  return (
    <div className="dp-recap-stat">
      <span>{label}</span>

      <strong>{name}</strong>

      <b>{value}</b>

      {detail && (
        <small>{detail}</small>
      )}
    </div>
  );
}

async function readWeeklyMatchupState(season, week, games) {
  const state = new Map();
  if (!games?.size) return state;

  const suffix = `:${season}:${week}:`;
  const keys = [...games.keys()].flatMap(key => [`leader${suffix}${key}`, `pregame${suffix}${key}`]);
  const { data, error } = await supabaseAdmin.from("notification_state")
    .select("state_key,state_value")
    .in("state_key", keys);
  if (error) {
    console.error("Weekly matchup state unavailable:", error.message);
    return state;
  }

  for (const row of data || []) {
    const [kind, key] = row.state_key.split(suffix);
    const game = state.get(key) || {};
    if (kind === "leader") game.deficits = row.state_value?.deficits;
    if (kind === "pregame") game.projections = row.state_value;
    state.set(key, game);
  }
  return state;
}

function buildWeeklyImpact(standings, completedByWeek, week, playoffCount, schedule, matchupState, season) {
  if (!week || week < 2 || standings.length <= playoffCount) return null;

  const teams = new Map(standings.map(team => [
    team.ownerId,
    { ...team, seed: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0 },
  ]));

  function addGame(game) {
    const home = teams.get(n(game.home_owner_id));
    const away = teams.get(n(game.away_owner_id));
    if (!home || !away) return;
    const winner = getWinner(game);

    for (const [team, score] of [[home, game.home_score], [away, game.away_score]]) {
      team.pointsFor += n(score);
      if (winner === team.ownerId) team.wins += 1;
      else if (winner) team.losses += 1;
      else team.ties += 1;
    }
  }

  function snapshot() {
    const table = [...teams.values()];
    const { statusMap } = buildDivisionStandings(table, playoffCount);
    const tier = { "Division Leader": 0, "Wild Card": 1, "Playoff Position": 1, Outside: 2 };
    const sorted = table.sort((a, b) =>
      tier[statusMap.get(a.ownerId)] - tier[statusMap.get(b.ownerId)] || standingsRank(a, b)
    );
    return new Map(sorted.map((team, index) => [
      team.ownerId,
      { seed: index + 1, inPlayoffs: statusMap.get(team.ownerId) !== "Outside", wins: team.wins, losses: team.losses, ties: team.ties },
    ]));
  }

  for (const [gameWeek, games] of completedByWeek) {
    if (gameWeek >= week) continue;
    for (const game of games.values()) {
      if (!game.is_playoff && !game.is_consolation) addGame(game);
    }
  }

  const before = snapshot();
  const preWeekRanks = new Map([...teams.values()].sort(standingsRank).map((team, index) => [team.ownerId, index + 1]));
  const games = [...(completedByWeek.get(week)?.values() ?? [])]
    .filter(game => !game.is_playoff && !game.is_consolation);
  games.forEach(addGame);
  const after = snapshot();

  const margins = games.map(game => Math.abs(n(game.home_score) - n(game.away_score))).sort((a, b) => a - b);
  const largestMargin = margins.at(-1);
  const medianMargin = (margins[Math.floor((margins.length - 1) / 2)] + margins[Math.floor(margins.length / 2)]) / 2;
  const topScore = Math.max(...games.flatMap(game => [n(game.home_score), n(game.away_score)]));
  const remaining = [...new Map(schedule
    .filter(game => n(game.matchup_period) > week)
    .map(game => [`${game.matchup_period}:${pairKey(game)}`, [n(game.home_owner_id), n(game.away_owner_id)]])
  ).values()];
  const gamesLeft = new Map([...teams.keys()].map(id => [id, 0]));
  for (const [home, away] of remaining) {
    gamesLeft.set(home, (gamesLeft.get(home) ?? 0) + 1);
    gamesLeft.set(away, (gamesLeft.get(away) ?? 0) + 1);
  }

  // Compare each owner's record with the last qualifying team's record.
  function bubbleGap(table, id) {
    const cutoff = [...table.values()].find(row => row.seed === playoffCount);
    const row = table.get(id);
    return row.wins + row.ties / 2 - cutoff.wins - cutoff.ties / 2;
  }
  const scores = games.flatMap(game => [n(game.home_score), n(game.away_score)]);

  const record = table => new Map([...table].map(([id, row]) => [id, row.wins + row.ties / 2]));
  const actualRecords = record(after);
  const scheduleIsComplete = remaining.every(([home, away]) => teams.has(home) && teams.has(away)) &&
    new Set([...teams.values()].map(team => team.wins + team.losses + team.ties + gamesLeft.get(team.ownerId))).size === 1;
  const { hasTwoDivisions } = buildDivisionStandings([...teams.values()], playoffCount);

  function eliminatedOnRecord(id, records) {
    const maximum = records.get(id) + gamesLeft.get(id);
    const ahead = [...teams.values()].filter(team => records.get(team.ownerId) > maximum);
    return ahead.length >= playoffCount && (!hasTwoDivisions ||
      ahead.some(team => String(team.divisionId) === String(teams.get(id).divisionId)));
  }

  function hasPathOnRecord(id, records) {
    if (remaining.length > 14 || eliminatedOnRecord(id, records)) return false;
    const values = new Map(records);

    function search(index) {
      if (index === remaining.length) {
        const table = [...teams.values()].map(team => ({
          ...team,
          wins: values.get(team.ownerId) * 2,
          losses: 200 - values.get(team.ownerId) * 2,
          ties: 0,
          pointsFor: team.ownerId === id ? -Infinity : 0,
        }));
        return buildDivisionStandings(table, playoffCount).statusMap.get(id) !== "Outside";
      }

      const matchup = remaining[index];
      const winners = matchup.includes(id) ? [id] : matchup;
      return winners.some(winner => {
        values.set(winner, values.get(winner) + 1);
        const qualifies = search(index + 1);
        values.set(winner, values.get(winner) - 1);
        return qualifies;
      });
    }

    return search(0);
  }

  const gains = [];
  const slides = [];
  const weekTenTake = season === 2026 && week === 10;

  for (const game of games) {
    const winnerId = getWinner(game);
    if (!winnerId) continue;
    const homeId = n(game.home_owner_id);
    const awayId = n(game.away_owner_id);
    const loserId = winnerId === homeId ? awayId : homeId;

    const winnerRank = preWeekRanks.get(winnerId);
    const loserRank = preWeekRanks.get(loserId);
    const winnerBefore = before.get(winnerId);
    const loserBefore = before.get(loserId);
    const recordGap = (loserBefore?.wins ?? 0) + (loserBefore?.ties ?? 0) / 2 -
      (winnerBefore?.wins ?? 0) - (winnerBefore?.ties ?? 0) / 2;
    const state = matchupState.get(pairKey(game));
    const winnerProjection = valueOrNull(state?.projections?.[winnerId]);
    const loserProjection = valueOrNull(state?.projections?.[loserId]);
    const hasOpeningLine = winnerProjection !== null && loserProjection !== null;
    const projectionGap = hasOpeningLine ? loserProjection - winnerProjection : null;
    const upset = hasOpeningLine
      ? projectionGap >= 10
      : loserRank <= playoffCount && winnerRank > playoffCount && recordGap >= 2;

    const reverse = new Map(actualRecords);
    reverse.set(winnerId, reverse.get(winnerId) - 1);
    reverse.set(loserId, reverse.get(loserId) + 1);
    const saved = scheduleIsComplete && remaining.length > 0 &&
      eliminatedOnRecord(winnerId, reverse) && hasPathOnRecord(winnerId, actualRecords);
    const ended = scheduleIsComplete && eliminatedOnRecord(loserId, actualRecords) &&
      hasPathOnRecord(loserId, reverse);
    const deficit = n(state?.deficits?.[winnerId]);
    const comeback = deficit >= 15 ? deficit : 0;
    const margin = Math.abs(n(game.home_score) - n(game.away_score));
    const dominant = margin === largestMargin && margin >= 20 &&
      (Math.max(n(game.home_score), n(game.away_score)) === topScore || margin >= medianMargin * 1.5);

    for (const [id, opponentId, direction, candidates] of [
      [winnerId, loserId, 1, gains],
      [loserId, winnerId, -1, slides],
    ]) {
      const team = teams.get(id);
      const opponent = teams.get(opponentId);
      const previous = before.get(id);
      const current = after.get(id);
      if (!team || !opponent || !previous || !current) continue;
      const spots = direction * (previous.seed - current.seed);
      const crossed = direction * (Number(current.inPlayoffs) - Number(previous.inPlayoffs)) > 0;
      const rivalry = week === 11 && isRival(team.ownerName, opponent.ownerName);
      const seasonSwing = direction > 0 ? saved : ended;
      const leaguePick = weekTenTake && team.ownerName === (direction > 0 ? "Brent Fleischer" : "Reed Bushkuhl");
      const ground = direction * (bubbleGap(after, id) - bubbleGap(before, id));
      const points = n(id === homeId ? game.home_score : game.away_score);
      const scoringRank = 1 + scores.filter(score => direction * (score - points) > 0).length;
      const weeksLeft = gamesLeft.get(id);
      const nearCutoff = Math.abs(bubbleGap(before, id)) <= 1;
      const playoffRace = scheduleIsComplete && weeksLeft > 0 && weeksLeft <= 4 && nearCutoff;
      const directRace = playoffRace && Math.abs(recordGap) <= 1 && Math.abs(bubbleGap(before, opponentId)) <= 1;
      const raceSwing = playoffRace && ground > 0;
      const opponentLead = actualRecords.get(id) - actualRecords.get(opponentId);
      candidates.push({ team, opponent, previous, current, crossed, ground, weeksLeft, directRace, raceSwing, opponentLead, scoringRank, points, spots, upset, rivalry, winnerRank, loserRank, recordGap, projectionGap, seasonSwing, dominant, margin, comeback, leaguePick });
    }
  }

  const rank = (a, b) =>
    Number(b.leaguePick) - Number(a.leaguePick) ||
    Number(b.seasonSwing) - Number(a.seasonSwing) ||
    Number(b.directRace) - Number(a.directRace) ||
    Number(b.raceSwing) - Number(a.raceSwing) ||
    Number(b.upset) - Number(a.upset) ||
    b.comeback - a.comeback ||
    Number(b.dominant) - Number(a.dominant) ||
    (a.upset && b.upset ? (b.projectionGap ?? 0) - (a.projectionGap ?? 0) || b.recordGap - a.recordGap : 0) ||
    Number(b.crossed) - Number(a.crossed) ||
    b.ground - a.ground ||
    b.spots - a.spots ||
    a.scoringRank - b.scoringRank ||
    a.team.ownerName.localeCompare(b.team.ownerName);

  return { week, gain: gains.sort(rank)[0], slide: slides.sort(rank)[0] };
}

function weeklyImpactExplanation(pick, gained) {
  const team = first(pick.team.ownerName);
  const opponent = pick.opponent.ownerName === "Edward Wachtel" ? "Tres" : first(pick.opponent.ownerName);
  const result = `${team} ${gained ? "beat" : "lost to"} ${opponent}`;
  const playoffChange = pick.crossed
    ? gained ? "That put them in a playoff spot." : "That knocked them out of a playoff spot."
    : pick.previous.seed !== pick.current.seed
      ? `That ${pick.current.seed < pick.previous.seed ? "moved" : "dropped"} ${team} to No. ${pick.current.seed} in the playoff picture.`
      : "";

  if (pick.leaguePick && gained) {
    return `${team} stayed in the playoff race for another week by beating ${opponent}.`;
  }

  if (pick.seasonSwing) {
    return gained
      ? `${team} kept their playoff hopes alive by beating ${opponent}. With the rest of the week's results, a loss would have eliminated them.`
      : `${team} fell out of playoff contention after losing to ${opponent}. With the rest of the week's results, a win would have kept them alive.`;
  }

  if (pick.directRace) {
    const gap = Math.abs(pick.opponentLead);
    const position = gap === 0 ? `tied with ${opponent}`
      : `${gap === 1 ? "a game" : `${gap} games`} ${pick.opponentLead > 0 ? "ahead of" : "behind"} ${opponent}`;
    return `${result} with both teams chasing a playoff berth. That left ${team} ${position} with ${pick.weeksLeft === 1 ? "one game" : `${pick.weeksLeft} games`} left.`;
  }

  if (pick.raceSwing) {
    const distance = pick.ground === 1 ? "a game" : `${pick.ground} games`;
    return `${result} and ${gained ? "gained" : "lost"} ${distance} against the playoff cut line with ${pick.weeksLeft === 1 ? "one game" : `${pick.weeksLeft} games`} left.`;
  }

  if (pick.upset) {
    const upset = pick.projectionGap !== null
      ? `${result} after being projected to ${gained ? "lose" : "win"} by ${one(pick.projectionGap)} points.`
      : gained
        ? `No. ${pick.winnerRank} ${team} upset No. ${pick.loserRank} ${opponent}.`
        : `No. ${pick.loserRank} ${team} lost to No. ${pick.winnerRank} ${opponent} in the week's upset.`;
    return [upset, playoffChange].filter(Boolean).join(" ");
  }

  if (pick.comeback > 0) {
    const deficit = one(pick.comeback);
    const comeback = gained
      ? `${team} erased a ${deficit}-point deficit to beat ${opponent}.`
      : `${team} led ${opponent} by ${deficit} points during the matchup and still lost.`;
    return [comeback, playoffChange].filter(Boolean).join(" ");
  }

  if (pick.dominant) {
    return [`${result} by ${one(pick.margin)} points, the widest margin of the week.`, playoffChange].filter(Boolean).join(" ");
  }

  const matchup = pick.rivalry ? `${team} ${gained ? "beat" : "lost to"} rival ${opponent}.` : `${result}.`;
  if (!playoffChange && pick.scoringRank === 1) {
    return `${matchup} ${team} posted the week’s ${gained ? "highest" : "lowest"} score at ${one(pick.points)}.`;
  }
  return [matchup, playoffChange].filter(Boolean).join(" ");
}

function WeeklyImpact({ impact }) {
  if (!impact) return null;

  const awards = [
    { label: "Who Won the Week?", pick: impact.gain, gained: true },
    { label: "Who Lost the Week?", pick: impact.slide, gained: false },
  ];

  return (
    <HomeCategory category="week-impact" className="dp-week-results">
      <summary className="dp-home-category-toggle">
        <h2>Week {impact.week} Impact</h2>
      </summary>
      <div className="dp-week-results-grid">
        {awards.map(({ label, pick, gained }) => (
          <article className={`dp-week-award${gained ? "" : " dp-week-award-low"}`} key={label}>
            <h3>{label}</h3>
            {pick ? (
              <div className="dp-week-impact-owner">
                <p>{pick.team.ownerName}</p>
                <span>{weeklyImpactExplanation(pick, gained)}</span>
              </div>
            ) : (
              <span>{gained ? "No result stood out for the winners this week." : "No result stood out for the losing teams this week."}</span>
            )}
          </article>
        ))}
      </div>
    </HomeCategory>
  );
}

function AroundTheLeague({ recap }) {
  if (!recap) return null;

  const {
    week,
    results,
    blowout,
    closest,
    shootout,
    average,
    totalPoints
  } = recap;

  function winnerName(game) {
    if (!game) return "—";

    if (
      game.winnerId === game.awayId
    ) {
      return game.awayName;
    }

    if (
      game.winnerId === game.homeId
    ) {
      return game.homeName;
    }

    return "Tie";
  }

  return (
    <HomeCategory category="around-the-league" className="section-block">
      <summary className="section-heading dp-home-category-toggle">
        <div>
          <p className="eyebrow">
            WEEK {week} RECAP
          </p>

          <h2>Around the League</h2>
        </div>

        <span>
          {results.length} Final Matchups
        </span>
      </summary>

      <p className="dp-recap-description">
        The biggest performances,
        closest finishes, and standout
        results from Week {week}.
      </p>

      <div className="dp-recap-grid">

        {blowout && (
          <RecapStat
            label="💥 BIGGEST BLOWOUT"
            name={winnerName(blowout)}
            value={
              `${points(
                blowout.margin
              )} PTS`
            }
            detail="Largest winning margin"
          />
        )}

        {closest && (
          <RecapStat
            label="🔥 CLOSEST GAME"
            name={
              `${first(
                closest.awayName
              )} vs ${first(
                closest.homeName
              )}`
            }
            value={
              `${points(
                closest.margin
              )} PTS`
            }
            detail={
              `${points(
                closest.awayScore
              )} – ${points(
                closest.homeScore
              )}`
            }
          />
        )}

        {shootout && (
          <RecapStat
            label="🚀 HIGHEST-SCORING MATCHUP"
            name={
              `${first(
                shootout.awayName
              )} vs ${first(
                shootout.homeName
              )}`
            }
            value={
              `${points(
                shootout.total
              )} PTS`
            }
            detail="Combined team points"
          />
        )}

        <RecapStat
          label="📊 LEAGUE AVERAGE"
          name="Weekly Team Average"
          value={
            `${points(average)} PTS`
          }
          detail={
            `${points(
              totalPoints
            )} total league points`
          }
        />

      </div>

      <div className="dp-recap-results">
        <h3>
          Week {week} Results
        </h3>

        <div className="dp-recap-results-grid">
          {results.map(game => (
            <div
              className="dp-recap-result"
              key={game.id}
            >
              <span className="dp-recap-final">
                FINAL
              </span>

              <div
                className={
                  "dp-recap-result-team " +
                  (
                    game.winnerId === game.awayId
                      ? "winner"
                      : ""
                  )
                }
              >
                <Link
                  href={
                    `/owners/${game.awayId}`
                  }
                >
                  {game.awayName}
                </Link>

                <strong>
                  {points(game.awayScore)}
                </strong>
              </div>

              <div
                className={
                  "dp-recap-result-team " +
                  (
                    game.winnerId === game.homeId
                      ? "winner"
                      : ""
                  )
                }
              >
                <Link
                  href={
                    `/owners/${game.homeId}`
                  }
                >
                  {game.homeName}
                </Link>

                <strong>
                  {points(game.homeScore)}
                </strong>
              </div>
            </div>
          ))}
        </div>
      </div>
    </HomeCategory>
  );
}

// =====================================================
// PREGAME / LIVE PLAYERS
// =====================================================

const BENCH_SLOTS = new Set([
  "BE",
  "BN",
  "BENCH",
  "IR",
  "20",
  "21"
]);

const SLOT_NAMES = {
  0: "QB",
  2: "RB",
  3: "RB/WR",
  4: "WR",
  5: "WR/TE",
  6: "TE",
  16: "D/ST",
  17: "K",
  20: "BE",
  21: "IR",
  23: "FLEX"
};

function lineupSlot(entry) {
  const value =
    entry?.lineupSlot ??
    entry?.lineupSlotId ??
    entry?.lineup_slot_id ??
    entry?.slot ??
    null;

  if (value === null) {
    return null;
  }

  return (
    SLOT_NAMES[value] ||
    String(value).toUpperCase()
  );
}

const ESPN_LINEUP_ORDER = {
  TQB: 0, QB: 1, RB: 2, "RB/WR": 3, WR: 4, "WR/TE": 5,
  TE: 6, OP: 7, FLEX: 8, "D/ST": 9, K: 10, P: 11,
  BE: 12, BN: 12, IR: 13
};

function liveStarters(team) {
  const entries = team?.startingLineup ?? team?.starters ?? [];
  return Array.isArray(entries)
    ? entries.filter(entry => entry?.isStarter !== false)
        .sort((a, b) => (ESPN_LINEUP_ORDER[a.slot] ?? 50) - (ESPN_LINEUP_ORDER[b.slot] ?? 50))
    : [];
}

function liveBench(team) {
  const entries = team?.bench ?? [];
  return Array.isArray(entries) ? entries : [];
}

function PregamePlayers({
  title,
  players
}) {
  return (
    <div className="dp-players-panel">
      <div className="dp-players-heading">
        {title}
      </div>

      {players.length ? (
        players.map((player, index) => (
          <div
            className="dp-player-row"
            key={
              player.playerId ||
              index
            }
          >
            <strong>
              {player.name}
            </strong>

            <span>
              {player.position || "Player"}

              {valueOrNull(
                player.projection
              ) !== null
                ? ` · ${one(
                    player.projection
                  )} projected`
                : ""}

              {player.opponent
                ? ` · vs ${player.opponent}`
                : ""}
            </span>
          </div>
        ))
      ) : (
        <p className="dp-muted">
          Player projections unavailable.
        </p>
      )}
    </div>
  );
}

function NflTeamLogo({ code, size = 22, decorative = false, loading = "lazy" }) {
  const normalized = ({ WSH: "was", JAC: "jax", LA: "lar", OAK: "lv", SD: "lac", STL: "lar" })[String(code || "").toUpperCase()] || String(code || "").toLowerCase();
  if (!normalized) return null;
  return <img
    src={`https://a.espncdn.com/i/teamlogos/nfl/500/${normalized}.png`}
    alt={decorative ? "" : `${code} logo`}
    width={size}
    height={size}
    loading={loading}
    className="dp-nfl-logo"
  />;
}

function EspnLineupRows({ players, nflGames = {}, playerBoxScores = {} }) {
  return players.map((player, index) => {
    const actual = valueOrNull(player.currentPoints ?? player.actualPoints);
    const projected = valueOrNull(player.projectedPoints);
    const nflGame = nflGames[canonicalNflTeam(player.nflTeam)] || null;
    const started = nflGame?.state === "in" || nflGame?.state === "post";
    const gameStats = started ? playerBoxScores[String(player.playerId || player.id || "")] : null;
    return (
      <div className="dp-espn-player" key={player.id || index}>
        <span className="dp-espn-slot">{player.slot || "—"}</span>
        <span className="dp-espn-player-info">
          <span className="dp-player-identity">
            <span className="dp-nfl-logo-badge"><NflTeamLogo code={player.nflTeam} size={38} /></span>
            <strong>{player.name || player.fullName}</strong>
          </span>
          <small>{[player.nflTeam, player.position].filter(Boolean).join(" · ") || "NFL Player"}</small>
          {nflGame && (
            <>
              <small className="dp-espn-nfl-game">
                {nflGame.isHome ? "vs " : "@ "}{nflGame.opponent}
                {nflGame.state === "pre" && (
                  <>
                    {" · "}
                    {nflGame.kickoff ? new Intl.DateTimeFormat("en-US", {
                      timeZone: "America/Chicago", weekday: "short", month: "short",
                      day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"
                    }).format(new Date(nflGame.kickoff)) : nflGame.status}
                  </>
                )}
              </small>
              {nflGame.state === "in" && (
                <small className="dp-espn-nfl-game">
                  {nflGame.ownScore ?? "–"}-{nflGame.opponentScore ?? "–"} · {nflGame.status}
                </small>
              )}
              {nflGame.state === "post" && (
                <small className="dp-espn-nfl-game">FINAL · {nflGame.ownScore ?? "–"}-{nflGame.opponentScore ?? "–"}</small>
              )}
            </>
          )}
        </span>
        <span className={"dp-espn-stat-focus" + (started ? " dp-espn-stat-active" : "")}>
          {started ? (gameStats || "Stats pending") : null}
        </span>
        {started ? (
          <b className="dp-espn-number dp-espn-actual">{actual === null ? "—" : points(actual)}</b>
        ) : (
          <span className="dp-espn-number dp-espn-projection" title="Projected fantasy points">
            {projected === null ? "—" : one(projected)}
            <small>PROJ</small>
          </span>
        )}
      </div>
    );
  });
}

function LiveLineup({ name, team, nflGames = {}, playerBoxScores = {} }) {
  const starters = liveStarters(team);
  const bench = liveBench(team);
  return (
    <div className="dp-live-lineup dp-espn-lineup">
      <div className="dp-espn-team-title">{name} · LINEUP</div>
      <div className="dp-espn-columns">
        <span>POS</span><span>PLAYER</span><span>STATS</span><span>PTS / PROJ</span>
      </div>
      {starters.length ? <EspnLineupRows players={starters} nflGames={nflGames} playerBoxScores={playerBoxScores} /> : (
        <p className="dp-muted">ESPN lineup data is not available yet.</p>
      )}
      {bench.length > 0 && (
        <details className="dp-espn-bench">
          <summary>Bench ({bench.length}) <span>⌄</span></summary>
          <EspnLineupRows players={bench} nflGames={nflGames} playerBoxScores={playerBoxScores} />
        </details>
      )}

    </div>
  );
}

// =====================================================
// MATCHUP CARD
// =====================================================

function MatchupCard({
  matchup,
  live = false,
  featured = false,
  nflGames = {},
  playerBoxScores = {}
}) {
  const sides = [
    {
      ownerId: matchup.awayId,
      name: matchup.awayName,
      standing: matchup.awayStanding,
      intel: matchup.awayIntel,
      liveTeam: matchup.awayLive,

      score:
        matchup.awayLive?.currentPoints ??
        (
          live
            ? matchup.game.away_score
            : null
        )
    },
    {
      ownerId: matchup.homeId,
      name: matchup.homeName,
      standing: matchup.homeStanding,
      intel: matchup.homeIntel,
      liveTeam: matchup.homeLive,

      score:
        matchup.homeLive?.currentPoints ??
        (
          live
            ? matchup.game.home_score
            : null
        )
    }
  ];

  const matchupHeader = (
    <>
      <div className="dp-matchup-top">
        <span>
          {matchup.stageLabel || (matchup.rival &&
          matchup.week === 11
            ? "RIVALRY WEEK"
            : featured
            ? "FEATURED MATCHUP"
            : `WEEK ${matchup.week}`)}
        </span>

        <span>
          {live
            ? isFinal(matchup.game)
              ? "FINAL"
              : "LIVE SCORES"
            : "MATCHUP PREVIEW"}
        </span>
      </div>
      {((live && matchup.playoffImplications) || matchup.finaleGame) && (
        <div className="dp-playoff-implications-label">
          <span aria-hidden="true">◆</span> PLAYOFF IMPLICATIONS
          <small>{matchup.finaleGame ? "Final two playoff spots" : "Current playoff race"}</small>
        </div>
      )}

      {matchup.stageLabel && (matchup.placement === 1 ? (
        <div className="dp-postseason-stakes dp-postseason-payouts">
          <span>CHAMPIONSHIP · $500 IN PRIZES</span>
          <div><span>Winner · Champion <b>$320</b></span><span>Runner-up <b>$180</b></span></div>
        </div>
      ) : matchup.placement === 3 ? (
        <div className="dp-postseason-stakes dp-postseason-payouts dp-postseason-third">
          <span>THIRD PLACE ON THE LINE</span>
          <div><span>Winner · 3rd place <b>$100</b></span><span>Loser · 4th place</span></div>
        </div>
      ) : matchup.postseasonHighlight === "last" ? (
        <div className="dp-postseason-stakes">LAST PLACE ON THE LINE · Loser finishes 10th</div>
      ) : matchup.postseasonHighlight === "title" ? (
        <div className="dp-postseason-stakes dp-postseason-payouts">
          <span>CHAMPIONSHIP BRACKET</span>
          <div><span>Winner · Advances to final, guaranteed <b>$180+</b></span><span>Loser · Plays for <b>$100</b></span></div>
        </div>
      ) : matchup.placement === 5 || matchup.placement === 7 ? (
        <div className="dp-postseason-stakes dp-postseason-placement">Winner finishes {matchup.placement}th · Loser finishes {matchup.placement + 1}th</div>
      ) : null)}
      <div className="dp-matchup-versus">
        {sides.map((side, index) => (
          <div
            className="dp-matchup-versus-item"
            key={side.ownerId}
          >
            {index === 1 && (
              <span className="dp-vs">
                VS
              </span>
            )}

            <div className="dp-matchup-team">
              {live ? (
                <span className="dp-matchup-team-label">
                  {side.standing?.teamName || side.name}
                </span>
              ) : (
                <Link href={`/owners/${side.ownerId}`}>
                  {side.standing?.teamName || side.name}
                </Link>
              )}

              <small>
                {side.name}
              </small>

              <small className="dp-matchup-record">
                {record(side.standing)}
              </small>

              <div className="dp-team-live-totals">
                {valueOrNull(side.score) !== null && (
                  <strong>{points(side.score)}</strong>
                )}
                {live && valueOrNull(side.liveTeam?.liveProjectedPoints ?? side.intel?.projectedPoints) !== null && (
                  <small className="dp-team-projected">
                    Projected {one(side.liveTeam?.liveProjectedPoints ?? side.intel?.projectedPoints)}
                  </small>
                )}
              </div>

              {!live &&
                valueOrNull(
                  side.intel?.projectedPoints
                ) !== null && (
                  <small className="dp-gold">
                    Projected:{" "}
                    {one(
                      side.intel.projectedPoints
                    )}
                  </small>
                )}
            </div>
          </div>
        ))}
      </div>

    </>
  );

  return (
    <article
      className={
        "dp-matchup-card " +
        (featured ? "dp-featured-matchup" : "") +
        (((live && matchup.playoffImplications) || matchup.finaleGame) ? " dp-playoff-implications" : "") +
        (matchup.postseasonHighlight ? " dp-postseason-highlight dp-postseason-" + matchup.postseasonHighlight : "")
      }
    >
      {live ? (
        <details className="dp-live-matchup-details">
          <summary className="dp-live-matchup-summary">
            {matchupHeader}
            <div className="dp-matchup-expand-row">
              <span>Player lineups &amp; game stats</span>
              <span className="dp-matchup-expand-action">
                <span className="dp-matchup-expand-text">View lineup</span>
                <span className="dp-matchup-expand-chevron" aria-hidden="true">⌄</span>
              </span>
            </div>
          </summary>
          <MatchupLineupSwitcher awayName={first(sides[0].name)} homeName={first(sides[1].name)}>
            {sides.map(side => (
              <LiveLineup
                key={side.ownerId}
                name={first(side.name)}
                team={side.liveTeam}
                nflGames={nflGames}
                playerBoxScores={playerBoxScores}
              />
            ))}
          </MatchupLineupSwitcher>
        </details>
      ) : (
        <>
          {matchupHeader}

          <p className="dp-matchup-analysis">
            {matchup.analysis}
          </p>

          <p className="dp-matchup-series">
            {matchup.series}
          </p>

          <div className="dp-two-columns">
            {sides.map(side => (
              <PregamePlayers
                key={side.ownerId}
                title={
                  `${first(
                    side.name
                  )} · PLAYERS TO WATCH`
                }
                players={
                  side.intel
                    ?.impactPlayers
                    ?.slice(
                      0,
                      featured ? 3 : 2
                    ) || []
                }
              />
            ))}
          </div>
        </>
      )}
    </article>
  );
}

// =====================================================
// HOMEPAGE
// =====================================================

function buildDiscoveryFacts(league) {
  const facts = [];
  const names = new Map((league.owners || []).map(o => [Number(o.id), o.name]));
  const rows = league.historicalSeasonResults || [];
  const games = (league.matchups || []).filter(g => isFinal(g) && valueOrNull(g.home_score) !== null && valueOrNull(g.away_score) !== null);
  const fmt = x => Number(x).toFixed(2).replace(/\.00$/, "");
  const pct = (w,l,t) => (100*(w+t/2)/(w+l+t)).toFixed(1);
  const truth = v => v === true || v === 1 || v === "true";
  for (const [id, owner] of names) {
    const add = (key, category, title, body) => facts.push({id: id + ":" + key, ownerId: id, owner, category, title, body});
    const seasons = rows.filter(s => Number(s.owner_id) === id).sort((a,b)=>Number(a.season_year)-Number(b.season_year));
    const own = games.filter(g => Number(g.home_owner_id) === id || Number(g.away_owner_id) === id);
    const regular = own.filter(g => !g.is_playoff && !g.is_consolation && !/playoff|consolation/i.test(String(g.matchup_type || "")));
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
      if(playoffs.length) add("conversion","Postseason history","Making the most of October and beyond",owner+" reached the championship game in "+finals.length+" of "+playoffs.length+" archived playoff appearances ("+(100*finals.length/playoffs.length).toFixed(1)+"%).");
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

export default async function Home() {
  let league;

  try {
    league =
      await getLeagueData();
  } catch (error) {
    return (
      <main className="page-shell">
        <h1>
          Dirty P Fantasy Football
        </h1>

        <p>
          {error?.message ||
            "Unable to load league data."}
        </p>
      </main>
    );
  }

  const {
    currentSeason,
    currentWeek = 1,
    playoffTeamCount = PLAYOFF_TEAMS,

    owners = [],
    currentTeams = [],
    currentSeasonResults = [],
    currentSeasonMatchups = [],
    completedCurrentMatchups = [],
    historicalMatchups = [],
    matchups = [],
    unmatchedEspnOwners = []
  } = league;

  const season =
    n(currentSeason);

  const week =
    n(currentWeek);

  const ownerMap = new Map(
    owners.map(owner => [
      n(owner.id),
      owner.name
    ])
  );

  const standings = buildStandings(
    currentTeams,
    currentSeasonResults,
    owners
  );

  const standingsByOwner = new Map(
    standings.map(team => [
      team.ownerId,
      team
    ])
  );

  // Both divisions and current
  // playoff positions.

  const {
    divisions: divisionStandings,
    statusMap,
    hasTwoDivisions
  } = buildDivisionStandings(
    standings,
    n(playoffTeamCount) ||
      PLAYOFF_TEAMS
  );

  // ==================================================
  // COMPLETED WEEKLY MATCHUPS
  // ==================================================

  const completedGames = [
    ...completedCurrentMatchups,
    ...currentSeasonMatchups.filter(
      isFinal
    )
  ];

  const completedByWeek =
    new Map();

  for (const game of completedGames) {
    const gameWeek =
      n(game.matchup_period);

    if (
      gameWeek < 1 ||
      !isFinal(game) ||
      valueOrNull(
        game.home_score
      ) === null ||
      valueOrNull(
        game.away_score
      ) === null
    ) {
      continue;
    }

    if (
      !completedByWeek.has(gameWeek)
    ) {
      completedByWeek.set(
        gameWeek,
        new Map()
      );
    }

    completedByWeek
      .get(gameWeek)
      .set(
        pairKey(game),
        game
      );
  }

  const regularGames =
    currentSeasonMatchups.filter(
      game =>
        game.is_playoff !== true &&
        game.is_consolation !== true
    );

  const availableWeeks = [
    ...new Set(
      regularGames
        .map(game =>
          n(game.matchup_period)
        )
        .filter(item =>
          item > 0
        )
    )
  ].sort(
    (a, b) => a - b
  );

  const regularSeasonEnd = n(league.regularSeasonMatchupCount) ||
    availableWeeks[availableWeeks.length - 1] || 0;
  const isRegularSeason = regularSeasonEnd > 0 && week <= regularSeasonEnd;
  const showPlayoffRace = isRegularSeason && !regularSeasonFinished(league);
  const completedChampion = getCompletedSeasonChampion(league);
  const showSeasonWelcome = !completedChampion && week<=1 && currentTeams.length===10 && !unmatchedEspnOwners.length && completedCurrentMatchups.length===0;
  const postseasonGames = currentSeasonMatchups.filter(game =>
    n(game.matchup_period) > regularSeasonEnd &&
    (game.is_playoff || game.is_consolation)
  );
  // Never substitute an older round while ESPN is publishing the next bracket.
  // Dirty P has two postseason matchup periods; keep the final round visible
  // if ESPN's current period moves beyond the end of the season.
  const displayWeek = !isRegularSeason
    ? Math.min(week, regularSeasonEnd + 2)
    : availableWeeks.includes(week)
      ? week
      : availableWeeks.find(
          item => item >= week
        ) ||
        availableWeeks[
          availableWeeks.length - 1
        ] ||
        week;

  const weeklyGames =
    (isRegularSeason ? regularGames : postseasonGames).filter(
      game =>
        n(game.matchup_period) ===
        displayWeek
    );

  const completedWeeks = [
    ...completedByWeek.keys()
  ].sort(
    (a, b) => b - a
  );

  const recapWeek =
    completedWeeks.find(
      completedWeek => {
        const scheduled =
          regularGames.filter(
            game =>
              n(game.matchup_period) ===
              completedWeek
          );

        const scheduledCount =
          new Set(
            scheduled.map(pairKey)
          ).size;

        const completedCount =
          completedByWeek
            .get(completedWeek)
            ?.size || 0;

        return (
          scheduledCount > 0 &&
          completedCount >=
            scheduledCount
        );
      }
    );

  const recap = recapWeek
    ? buildRecap(
        [
          ...completedByWeek
            .get(recapWeek)
            .values()
        ],
        recapWeek,
        ownerMap
      )
    : null;

  // Only show the impact for the current ESPN matchup week.
  // Keep the previous week's recap separate, without querying its impact state.
  const showWeeklyImpact = recapWeek === week;
  const matchupState = showWeeklyImpact
    ? await readWeeklyMatchupState(season, recapWeek, completedByWeek.get(recapWeek))
    : null;
  const weeklyImpact = showWeeklyImpact
    ? buildWeeklyImpact(
        standings,
        completedByWeek,
        recapWeek,
        n(playoffTeamCount) || PLAYOFF_TEAMS,
        regularGames,
        matchupState,
        season
      )
    : null;

  // ==================================================
  // MATCHUP INTEL + LIVE SCORING
  // ==================================================

  let intel = null;

  let liveScores =
    new Map();

  let nflGames = {};
  let playerBoxScores = {};

  try {
    intel =
      await getMatchupIntel(
        displayWeek
      );
  } catch (error) {
    console.error(
      "Matchup intel failed:",
      error
    );
  }

  try {
    liveScores =
      await getEspnLiveScoreMap(
        season,
        displayWeek
      );
  } catch (error) {
    console.error(
      "Live scores failed:",
      error
    );
  }

  try {
    nflGames = await getNflGameMap(season, displayWeek);
  } catch (error) {
    console.error("NFL game information unavailable:", error);
  }

  try {
    playerBoxScores = await getNflPlayerBoxScores(nflGames);
  } catch (error) {
    console.error("NFL player box scores unavailable:", error);
  }

  const hasLivePoints = [
    ...liveScores.values()
  ].some(
    team =>
      valueOrNull(
        team?.currentPoints
      ) !== null &&
      n(team.currentPoints) > 0
  );

  const hasFinishedMatchup =
    weeklyGames.some(isFinal);

  const live = Boolean(
    intel?.weekStarted ||
    hasLivePoints ||
    hasFinishedMatchup
  );

  const pregame = !live;
  const scoreboardRefresh = getScoreboardRefresh(nflGames);
  const weekMoments = buildWeekHistory({
    games:league.historicalMatchups || [],
    owners:league.owners || [],
    week:displayWeek,
    currentSeason
  });
  const chicagoDay = Number(new Intl.DateTimeFormat("en-US",{
    timeZone:"America/Chicago",day:"numeric"
  }).format(new Date()));
  const featuredMoment = weekMoments.length
    ? weekMoments[chicagoDay % weekMoments.length] : null;
  const recordWatches = buildRecordWatches(league, displayWeek, liveScores)
    .filter(watch => live || !["week","margin"].includes(watch.kind));
  const playerWatches = showPlayoffRace && displayWeek===week ? await getPlayerRecordWatches(league,week,liveScores) : [];
  recordWatches.push(...playerWatches);
  // Future weeks deliberately use equal win probabilities. Only this week's
  // live scores and lineup projections affect matchup strength.
  const playoffOutlook = showPlayoffRace ? buildPlayoffPulse(league, week, displayWeek === week ? liveScores : new Map(), true, displayWeek === week ? nflGames : {}) : null;
  const playoffPulse = live && displayWeek === week ? playoffOutlook : null;
  const liveStandings = showPlayoffRace && live && displayWeek === week ? buildLiveStandings(standings, regularGames, displayWeek, liveScores, nflGames, n(playoffTeamCount) || PLAYOFF_TEAMS, league.playoffSeedingRule, league.regularSeasonMatchupCount) : null;
  const divisionRaces = showPlayoffRace && hasTwoDivisions ? buildDivisionRaces(divisionStandings, standings, regularGames, week, league.regularSeasonMatchupCount, liveStandings) : [];

  // The previous week's recap stays up through Wednesday in
  // the league's Central time zone, then disappears on Thursday.
  const centralWeekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "long"
  }).format(new Date());
  const recapWindowOpen = [
    "Monday",
    "Tuesday",
    "Wednesday"
  ].includes(centralWeekday);

  const showRecap = Boolean(
    !live &&
    recap &&
    recapWeek === displayWeek - 1 &&
    recapWindowOpen
  );

  function teamIntel(ownerId) {
    const espnTeamId =
      standingsByOwner
        .get(ownerId)
        ?.espnTeamId;

    return (
      intel?.teamMap
        ?.get(espnTeamId) ||
      null
    );
  }

  function teamLive(ownerId) {
    const espnTeamId =
      standingsByOwner
        .get(ownerId)
        ?.espnTeamId;

    return (
      liveScores.get(
        espnTeamId
      ) || null
    );
  }

  // ==================================================
  // RANK MATCHUPS
  // ==================================================

  const historical = (
    historicalMatchups.length
      ? historicalMatchups
      : matchups
  ).filter(
    game =>
      n(game.season_year) <
      season
  );

  // Automatically spotlight the unresolved playoff race on the final regular-season week.
  const finaleSpotlight = showPlayoffRace && week === regularSeasonEnd && displayWeek === regularSeasonEnd;
  const finaleStatus=new Map((playoffOutlook?.movers||[]).map(o=>[Number(o.ownerId),o.status]));
  const finaleContenders=new Map(standings.filter(t=>{
    const status=finaleStatus.get(Number(t.ownerId));
    if(status)return status!=="Clinched"&&status!=="Eliminated";
    const espn=currentTeams.find(x=>Number(x.owner_id)===Number(t.ownerId))?.espn_playoff_pct;
    return espn==null?statusMap.get(t.ownerId)==="Wild Card":Number(espn)>0&&Number(espn)<1;
  }).map(t=>[t.ownerName,first(t.ownerName)]));
  const finaleSpots=Math.max(0,(n(playoffTeamCount)||PLAYOFF_TEAMS)-[...finaleStatus.values()].filter(s=>s==="Clinched").length);
  const finaleLabel=finaleContenders.size>0?finaleContenders.size+" contenders · "+finaleSpots+" open playoff "+(finaleSpots===1?"spot":"spots"):"Final regular-season matchups";

  const postseasonRound = !isRegularSeason ? Math.max(1, displayWeek - regularSeasonEnd) : 0;
  const postseasonPlacement = new Map();
  if (postseasonRound >= 2) {
    const firstRound = postseasonGames.filter(game =>
      n(game.matchup_period) === regularSeasonEnd + 1);
    const titleRound = [...new Map(firstRound.filter(game =>
      !game.is_consolation && !game.is_third_place).map(game => [pairKey(game),game])).values()];
    const ladderRound = [...new Map(firstRound.filter(game =>
      game.is_consolation && !game.is_third_place).map(game => [pairKey(game),game])).values()];
    const winner = game => game.completed === true &&
      ["HOME", "AWAY"].includes(String(game.winner || "").toUpperCase())
      ? getWinner(game) : null;
    const loser = game => {
      const won = winner(game);
      return won ? (won === n(game.home_owner_id) ? n(game.away_owner_id) : n(game.home_owner_id)) : null;
    };
    const addPlacement = (a,b,place) => {
      if (a > 0 && b > 0 && a !== b)
        postseasonPlacement.set(pairKey({home_owner_id:a,away_owner_id:b}),place);
    };
    if (titleRound.length === 2) {
      addPlacement(winner(titleRound[0]),winner(titleRound[1]),1);
      addPlacement(loser(titleRound[0]),loser(titleRound[1]),3);
    }
    // ESPN's six-team consolation ladder starts 5v6, 7v8, 9v10.
    // Winners move up and losers move down, staying at the top/bottom
    // when already at the end. Validate the original seed pairings.
    // Use ESPN's published playoff seeds, never a local standings fallback.
    const officialSeeds = new Map(currentTeams.map(team =>
      [n(team.owner_id), n(team.playoff_seed)]));
    const seed = id => officialSeeds.get(n(id)) || 0;
    const gameSeeds = game => [seed(game.home_owner_id),seed(game.away_owner_id)].sort((a,b)=>a-b);
    ladderRound.sort((a,b)=>gameSeeds(a)[0]-gameSeeds(b)[0]);
    if (ladderRound.length === 3 && ladderRound.every((game,index) => {
      const seeds = gameSeeds(game);
      return seeds[0] === 5 + 2*index && seeds[1] === 6 + 2*index;
    })) {
      const [top,middle,bottom] = ladderRound;
      addPlacement(winner(top),winner(middle),5);
      addPlacement(loser(top),winner(bottom),7);
      addPlacement(loser(middle),loser(bottom),9);
    }
  }
  // Once ESPN has finalized the entire last round, its final standings
  // supersede all bracket-path labels (including commissioner overrides).
  const officialRanks = new Map(currentTeams.map(team =>
    [n(team.owner_id), n(team.espn_final_rank)]));
  const finalGames = [...new Map(postseasonGames.filter(game =>
    n(game.matchup_period) === regularSeasonEnd + 2)
    .map(game => [pairKey(game), game])).values()];
  const finalParticipants = new Set(finalGames.flatMap(game =>
    [n(game.home_owner_id), n(game.away_owner_id)]));
  const ranks = [...officialRanks.values()].sort((a,b) => a-b);
  const hasOfficialFinalRanks = postseasonRound >= 2 &&
    currentTeams.length === 10 && officialRanks.size === 10 &&
    ranks.every((rank,index) => rank === index + 1) &&
    finalGames.length === 5 && finalParticipants.size === 10 &&
    finalGames.every(game => game.completed === true);
  const officialPlacement = game => {
    const pair = [officialRanks.get(n(game.home_owner_id)),
      officialRanks.get(n(game.away_owner_id))].sort((a,b)=>a-b);
    return pair[0] > 0 && pair[0] % 2 === 1 && pair[1] === pair[0] + 1
      ? pair[0] : null;
  };
  const placementLabels = {1:"Championship",3:"3rd Place Game",5:"5th Place Game",7:"7th Place Game",9:"9th Place Game"};

  const rankedMatchups =
    weeklyGames
      .map(game => {
        const awayId =
          n(game.away_owner_id);

        const homeId =
          n(game.home_owner_id);

        const awayStanding =
          standingsByOwner.get(
            awayId
          );

        const homeStanding =
          standingsByOwner.get(
            homeId
          );

        const awayName =
          ownerMap.get(
            awayId
          ) || "Away";

        const homeName =
          ownerMap.get(
            homeId
          ) || "Home";

        const awaySeed =
          awayStanding?.seed ||
          999;

        const homeSeed =
          homeStanding?.seed ||
          999;

        const series =
          headToHead(
            historical,
            awayId,
            homeId
          );

        const rival =
          isRival(
            awayName,
            homeName
          );

        const playoffCount =
          n(playoffTeamCount) ||
          PLAYOFF_TEAMS;

        // Close to the qualification line, or competing for the top seeds.
        // This is a race indicator, not a mathematical clinching forecast.
        const isPlayoffRace = Boolean(
          displayWeek >= 8 &&
          !game.is_consolation &&
          (
            (awaySeed >= Math.max(1, playoffCount - 1) &&
             awaySeed <= playoffCount + 2) ||
            (homeSeed >= Math.max(1, playoffCount - 1) &&
             homeSeed <= playoffCount + 2)
          )
        );

        const contendersInGame = finaleSpotlight
          ? [awayName, homeName].filter(name => finaleContenders.has(name))
          : [];
        const finaleGame = contendersInGame.length > 0;
        const finaleNote = finaleGame
          ? contendersInGame.map(name => finaleContenders.get(name)).join(" and ") +
            (contendersInGame.length === 1 ? " is" : " are") +
            " in the playoff race. Final records and standings tiebreakers matter."
          : "";

        let hype = 0;

        if (
          awaySeed <= playoffCount &&
          homeSeed <= playoffCount
        ) {
          hype += 15;
        } else if (
          awaySeed <= playoffCount ||
          homeSeed <= playoffCount
        ) {
          hype += 7;
        }

        hype +=
          n(
            awayStanding?.wins
          ) +
          n(
            homeStanding?.wins
          );

        if (
          awaySeed < 999 &&
          homeSeed < 999
        ) {
          hype += Math.max(
            0,
            8 - Math.abs(
              awaySeed - homeSeed
            )
          );
        }

        if (
          rival &&
          displayWeek === 11
        ) {
          hype += 20;
        }

        if (
          Math.abs(
            series.aWins -
              series.bWins
          ) <= 2 &&
          series.aWins +
            series.bWins > 0
        ) {
          hype += 3;
        }

        const placement = postseasonRound >= 2
          ? (hasOfficialFinalRanks ? officialPlacement(game) :
              game.is_championship ? 1 : game.is_third_place ? 3 :
              postseasonPlacement.get(pairKey(game)))
          : null;
        const postseasonTitleGame = placement != null
          ? placement <= 3 : !game.is_consolation;
        const stageLabel = !isRegularSeason
          ? (placementLabels[placement] || (postseasonTitleGame
              ? (postseasonRound === 1 ? "Semifinal" : "Playoff Game")
              : "Consolation Game"))
          : null;
        const notes = finaleNote ? [finaleNote] : [];

        if (
          rival &&
          displayWeek === 11
        ) {
          notes.push(
            rivalryStory(
              awayName,
              homeName,
              series,
              awayStanding,
              homeStanding
            )
          );
        }

        if (
          awaySeed <= playoffCount &&
          homeSeed <= playoffCount
        ) {
          notes.push(
            `Both owners occupy playoff positions (#${awaySeed} and #${homeSeed}).`
          );
        }

        if (
          awayStanding &&
          homeStanding
        ) {
          notes.push(
            `${awayName} enters ${record(
              awayStanding
            )}, while ${homeName} is ${record(
              homeStanding
            )}.`
          );
        }

        return {
          game,
          awayId,
          homeId,
          awayName,
          homeName,
          awayStanding,
          homeStanding,

          awayIntel:
            teamIntel(awayId),

          homeIntel:
            teamIntel(homeId),

          awayLive:
            teamLive(awayId),

          homeLive:
            teamLive(homeId),

          rival,
          playoffImplications: showPlayoffRace && (finaleSpotlight ? finaleGame : isPlayoffRace),
          placement,
          postseasonHighlight: !isRegularSeason && (postseasonRound === 1 ? (postseasonTitleGame ? "title" : null) : placement === 1 ? "title" : placement === 9 ? "last" : null),
          stageLabel,
          postseasonTitleGame,
          finaleGame,
          finaleContenderCount: contendersInGame.length,
          week: displayWeek,
          hype,

          analysis:
            notes.join(" "),

          series:
            seriesText(
              series,
              awayName,
              homeName
            )
        };
      })
      .sort(
        (a, b) =>
          (!isRegularSeason ? (a.placement || 99) - (b.placement || 99) : 0) ||
          (b.finaleContenderCount - a.finaleContenderCount) || (b.hype - a.hype)
      );

  const featuredMatchups = !isRegularSeason ? [] : finaleSpotlight
    ? (rankedMatchups.some(matchup=>matchup.finaleGame)?rankedMatchups.filter(matchup => matchup.finaleGame):rankedMatchups)
    : rankedMatchups.slice(0, 1);

  const otherMatchups = isRegularSeason
    ? rankedMatchups.filter(matchup => !featuredMatchups.includes(matchup))
    : rankedMatchups;
  const playoffMatchups = !isRegularSeason ? rankedMatchups.filter(matchup => matchup.postseasonTitleGame) : [];
  const consolationMatchups = !isRegularSeason ? rankedMatchups.filter(matchup => !matchup.postseasonTitleGame) : [];
  const championshipSpotlight = postseasonRound >= 2 ? rankedMatchups.filter(matchup => matchup.postseasonHighlight) : [];

  // ==================================================
  // HOMEPAGE RENDER
  // ==================================================

  return (
    <main className="page-shell">
      <AutoRefresh
        enabled
        {...scoreboardRefresh}
      />

      <NflLogoRibbon ownerNames={Object.fromEntries(standings.map(team => [team.espnTeamId, team.ownerName]))} />

      <header className="owners-hero dp-home-hero">
        <Image className="dp-league-crest" src="/dirty-p-logo.png" alt="" width={120} height={120} priority />
        <div className="dp-league-heading">
          <p className="eyebrow">PEARLAND, TEXAS · EST. 2014</p>
          <h1>Dirty P Fantasy Football</h1>
          <div className="dp-header-history-links">
          <details className="dp-embedded-origin">
            <summary>League Origins</summary>
        <div className="dp-home-origin-copy" style={{ fontSize: 13, lineHeight: 1.6, maxWidth: 620, textAlign: "left" }}>
          <p>
            Dirty P started with a group of friends who grew up together in
            Pearland, Texas. Before we had a league of our own, we spent a few
            years playing fantasy football in a league that brought together
            people from our church.
          </p>

          <p>
            After the church league fizzled out, nine members of the youth
            group and their mentor started Dirty P in 2014. The original ten
            were Reed, Grant, Devin, David, Ryan, Austin, Jacob, Brent, Cody,
            and Tyler. Reed, Cody, Tyler, Ryan, Austin, Brent,
            and Jacob still play today.
          </p>
        </div>
          </details>
          {featuredMoment && <><span className="dp-header-history-separator" aria-hidden="true">·</span><Link href="/records#this-week-in-history" className="dp-history-header-link">This Week in History</Link></>}
          </div>
        </div>
        <div className="owners-count">
          <strong>{week}</strong>
          <span>CURRENT WEEK</span>
        </div>
      </header>


      <DidYouKnow facts={buildDiscoveryFacts(league)} />

      {showSeasonWelcome && (
        <section className="dp-season-welcome" aria-label={"Welcome to Dirty P "+season}>
          <div className="dp-season-welcome-kicker">A NEW SEASON · YEAR {season-2014+1}</div>
          <h2>Welcome to Dirty P {season}</h2>
          <p>Ten owners. One championship. A new chapter in league history.</p>
          <div className="dp-season-welcome-links"><Link href="/champions">Championship history →</Link><Link href="/goat">All-time GOAT rankings →</Link></div>
        </section>
      )}

      {/* ==========================================
          OWNER MAPPING WARNINGS
      ========================================== */}

      {unmatchedEspnOwners.length > 0 && (
        <section className="section-block">
          <div className="dp-panel">
            <h3>
              ESPN Owner Mapping Warning
            </h3>

            <p>
              Some ESPN owners could not be
              matched to the archive:
              {" "}
              {unmatchedEspnOwners
                .map(item =>
                  `${item.ownerName} (${item.teamName})`
                )
                .join(", ")}
            </p>
          </div>
        </section>
      )}

      {/* ==========================================
          LIVE SCOREBOARD
      ========================================== */}

      <SeasonPhaseTabs phase={completedChampion ? "offseason" : isRegularSeason ? "regular" : "playoffs"}
        regular={<>
          {!isRegularSeason && <p className="dp-season-phase-note">Regular season complete.</p>}
      {live && isRegularSeason && (
        <HomeCategory category="scoreboard" defaultOpen className="section-block">
          <summary className="section-heading dp-home-category-toggle">
            <div>
              <p className="eyebrow">
                LIVE · WEEK {displayWeek}{finaleSpotlight ? " · REGULAR SEASON FINALE" : ""}
              </p>

              <h2>
                Week {displayWeek} Scoreboard
              </h2>
            </div>

            <span>
              {scoreboardRefresh.intervalMs === 30000 ? "Refreshes every 30 seconds" : "Refreshes less often between games"}
            </span>
          </summary>

          <div className="page-nav" id="live-scoreboard"><Link href="/scoreboard">Weekly payout winners →</Link></div>

          <div className="dp-matchup-grid dp-live-matchup-grid">
            {rankedMatchups.map(
              matchup => (
                <MatchupCard
                  key={
                    pairKey(matchup.game)
                  }
                  matchup={matchup}
                  nflGames={nflGames}
                  playerBoxScores={playerBoxScores}
                  live
                />
              )
            )}
          </div>
        </HomeCategory>
      )}

      {/* ==========================================
          GAME OF THE WEEK
      ========================================== */}

      {pregame && isRegularSeason && (
        <HomeCategory category="featured-matchup" defaultOpen className="section-block">
          <summary className="section-heading dp-home-category-toggle">
            <div>
              <p className="eyebrow">
                WEEK {displayWeek} {finaleSpotlight ? "· REGULAR SEASON FINALE" : "SPOTLIGHT"}
              </p>

              <h2>
                {finaleSpotlight ? "Games to Watch" : "Game of the Week"}
              </h2>
            </div>

            <span>
              {finaleSpotlight ? finaleLabel : "Featured Fantasy Matchup"}
            </span>
          </summary>

          {featuredMatchups.length ? (
            finaleSpotlight ? (
              <div className="dp-matchup-grid">
                {featuredMatchups.map(matchup => (
                  <MatchupCard key={pairKey(matchup.game)} matchup={matchup} featured />
                ))}
              </div>
            ) : (
              <MatchupCard matchup={featuredMatchups[0]} featured />
            )
          ) : (
            <div className="dp-empty">
              {finaleSpotlight ? "Playoff-race matchups" : "Game of the Week"} will appear when the schedule is available.
            </div>
          )}
        </HomeCategory>
      )}

      {/* ==========================================
          MATCHUP PREVIEWS
      ========================================== */}

      {pregame && isRegularSeason && (
        <HomeCategory category="matchup-previews" className="section-block">
          <summary className="section-heading dp-home-category-toggle">
            <div>
              <p className="eyebrow">
                WEEK {displayWeek}
              </p>

              <h2>
                Matchup Previews
              </h2>
            </div>

            <span>
              Players to Watch · Head-to-Head
            </span>
          </summary>

          {otherMatchups.length ? (
            <div className="dp-matchup-grid">
              {otherMatchups.map(
                matchup => (
                  <MatchupCard
                    key={
                      pairKey(matchup.game)
                    }
                    matchup={matchup}
                  />
                )
              )}
            </div>
          ) : (
            <div className="dp-empty">
              Additional previews will
              appear when the weekly
              schedule is available.
            </div>
          )}
        </HomeCategory>
      )}


      {/* ==========================================
          TWO-DIVISION STANDINGS
      ========================================== */}

      <HomeCategory category="standings" preferenceScope={showPlayoffRace ? "home" : "home-postseason"} defaultOpen className="section-block">
        <summary className="section-heading dp-home-category-toggle">
          <div>
            <p className="eyebrow">
              {season} SEASON
            </p>

            <h2>
              {showPlayoffRace ? "Current Standings" : "Final Regular-Season Standings"}
            </h2>
          </div>

          <span>
            {standings.length} Owners{liveStandings ? " · LIVE POINTS" : ""}
          </span>
        </summary>

        <div className="dp-playoff-legend">
          <span>
            <i className="dp-legend-dot dp-legend-division" />
            {liveStandings?.liveFieldAvailable ? "Live Division Leader" : "Division Leader"}
          </span>

          <span>
            <i className="dp-legend-dot dp-legend-wildcard" />
            {liveStandings?.liveFieldAvailable ? "Live Wild Card" : "Wild Card"}
          </span>

          <span>
            <i className="dp-legend-dot dp-legend-outside" />
            {liveStandings?.liveFieldAvailable ? "Outside Live Playoffs" : "Outside Playoffs"}
          </span>
        </div>

        <div className="dp-divisions-grid">
          {divisionStandings.map(
            division => (
              <div
                className="dp-division-card"
                key={division.id}
              >
                <div className="dp-division-heading">
                  <h3>
                    {division.name}
                  </h3>

                  <span>
                    {division.teams.length}
                    {" "}Teams
                  </span>
                </div>

                <div className="dp-table-wrapper">
                  <table className="dp-standings-table">
                    <thead>
                      <tr>
                        <th>Seed</th>
                        <th>Owner / Team</th>
                        <th>W-L</th>
                        <th>{liveStandings ? "LIVE PF" : "PF"}</th>
                        <th>{liveStandings ? "LIVE PA" : "PA"}</th>
                        <th>Playoff Spot</th>
                      </tr>
                    </thead>

                    <tbody>
                      {division.teams.map(
                        team => {
                          const liveTeam = liveStandings?.byId.get(team.ownerId);
                          const status =
                            liveTeam?.liveStatus ??
                            statusMap.get(team.ownerId) ??
                            "Outside";
                          const isEliminated =
                            finaleStatus.get(Number(team.ownerId)) === "Eliminated" ||
                            (!showPlayoffRace && regularSeasonFinished(league) && !unmatchedEspnOwners.length && status === "Outside");

                          const isLeader =
                            !isEliminated && status ===
                            "Division Leader";

                          const isWildCard =
                            !isEliminated && status ===
                            "Wild Card";

                          const isPlayoff =
                            !isEliminated && status !==
                            "Outside";

                          return (
                            <tr
                              key={team.ownerId}
                              className={
                                isLeader
                                  ? "dp-row-division"
                                  : isPlayoff
                                  ? "dp-row-wildcard"
                                  : ""
                              }
                            >
                              <td>
                                #
                                {team.seed ||
                                  "—"}
                                {liveTeam?.projectedSeed && <small className="dp-live-standing-sub">Proj. #{liveTeam.projectedSeed}</small>}
                              </td>

                              <td>
                                <Link
                                  className="dp-standing-owner"
                                  href={
                                    `/owners/${team.ownerId}`
                                  }
                                >
                                  <strong>
                                    {team.ownerName}
                                  </strong>

                                  <span>
                                    {team.teamName}
                                  </span>
                                </Link>
                              </td>

                              <td>
                                {record(team)}
                              </td>

                              <td>
                                {points(liveTeam?.pf ?? team.pointsFor)}
                              </td>
                              <td>
                                {points(liveTeam?.pa ?? team.pointsAgainst)}
                              </td>

                              <td>
                                <span
                                  className={
                                    isEliminated
                                      ? "dp-status-eliminated"
                                      : isLeader
                                      ? "dp-status-division"
                                      : isPlayoff
                                      ? "dp-status-wildcard"
                                      : "dp-status-out"
                                  }
                                >
                                  {isEliminated
                                    ? "ELIMINATED"
                                    : isLeader
                                    ? "DIVISION"
                                    : isWildCard
                                    ? "WILD CARD"
                                    : isPlayoff
                                    ? "PLAYOFF"
                                    : "—"}
                                </span>
                                {!isEliminated && liveTeam?.projectedStatus && <small className="dp-live-standing-sub">Proj. {liveTeam.projectedStatus === "Outside" ? "OUT" : liveTeam.projectedStatus === "Division Leader" ? "DIV" : "WC"}</small>}
                              </td>
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </div>

        {liveStandings?.comparisons.length > 0 && (
          <div className="dp-live-standing-gaps">
            <strong>Live playoff cutline · points-for race</strong>
            {liveStandings.comparisons.map(c => (
              <div key={c.b}><b>{first(c.a)} {c.gap === 0 ? "tied with" : c.gap > 0 ? "leads" : "trails"} {first(c.b)}{c.gap === 0 ? "" : " by " + points(Math.abs(c.gap)) + " pts"}</b>
              <small>Projected scoring gap: {c.projectedGap === 0 ? "tied" : (c.projectedGap > 0 ? "+" : "−") + points(Math.abs(c.projectedGap)) + " pts"} · tied projected records; points edge may not decide every tiebreak.</small></div>
            ))}
          </div>
        )}
        <div className="dp-standings-bottom">
          <p className="dp-standings-note">
            {!showPlayoffRace ? "Final regular-season standings." : liveStandings ? !liveStandings.liveFieldAvailable ? "Live scoring is available, but the playoff field is unresolved. Highlights show official playoff positions until the live tiebreaker is resolved." : "PF and PA include actual live scores. W-L and seed are official; projected labels use projected scores. Highlights and playoff spots reflect who would qualify if actual live scores held. Updates with the live scoreboard." : hasTwoDivisions
              ? "Each division leader and the highest-ranked remaining wild cards currently occupy playoff spots. These are not clinched berths."
              : "Current playoff positions are based on ESPN seeding. These are not clinched berths."}
          </p>

          {showPlayoffRace && <Link
            href="/playoff-scenarios"
            className="dp-scenarios-link"
          >
            🏆 {season} Playoff Scenarios ↗
          </Link>}
        </div>
      </HomeCategory>

      {/* ==========================================
          LIVE PLAYOFF PULSE
      ========================================== */}

      {playoffPulse && (
        <HomeCategory category="playoff-pulse" className="section-block dp-live-feature-section">
          <summary className="section-heading dp-home-category-toggle">
            <div><p className="eyebrow">THE PLAYOFF RACE</p><h2>Live Playoff Pulse</h2></div>
            <Link href="/playoff-scenarios">Playoff scenarios →</Link>
          </summary>
          <div className="dp-playoff-pulse">
            <div className="dp-playoff-pulse-header">
              <strong>Live playoff odds</strong>
              <span>Week {displayWeek} · Regular season ends Week {playoffPulse.regularSeasonEnd}</span>
              
            </div>
            <div className="dp-playoff-pulse-rows">
              {playoffPulse.movers.map(owner => {
                const divisionContender = owner.divisionOdds != null &&
                  (owner.divisionOdds > 0 || owner.divisionBaseline > 0 || owner.divisionIfProjected > 0) &&
                  divisionRaces.some(race => race.contenders.some(contender => Number(contender.ownerId) === Number(owner.ownerId)));
                return (
                  <div className="dp-pulse-clean-row" key={owner.ownerId}>
                    <div className="dp-pulse-clean-owner">
                      <strong>{first(owner.name)}</strong>
                      <small>#{owner.seed || '—'} · {owner.status}</small>
                    </div>
                    <div className="dp-pulse-clean-track" role="progressbar" aria-label={owner.name + " playoff odds"} aria-valuenow={owner.after} aria-valuemin={0} aria-valuemax={100}>
                      <span style={{width: Math.max(0, Math.min(100, owner.after)) + "%"}}/>
                    </div>
                    <div className="dp-pulse-clean-odds">
                      <strong>{owner.after}%</strong>
                      {owner.change != null && owner.change !== 0 && <small className={owner.change > 0 ? "dp-pulse-up" : "dp-pulse-down"}>{owner.change > 0 ? "+" : ""}{owner.change} pp</small>}
                    </div>
                    {(divisionContender || (owner.ifProjected != null && owner.ifProjected !== owner.after)) && (
                      <div className="dp-pulse-clean-extra">
                        {divisionContender && <>
                          <span>Division title: <b>{owner.divisionOdds}%</b></span>
                          {owner.wildCardOdds != null && <span>Wild card: <b>{owner.wildCardConditional && owner.wildCardHits === 0 ? "Possible (0 sampled)" : owner.wildCardHits > 0 && owner.wildCardOdds === 0 ? "<1%" : owner.wildCardOdds === 0 ? "0% sampled" : owner.wildCardOdds + "%"}</b></span>}
                          {owner.wildCardExplanation && <span style={{flexBasis:"100%",lineHeight:1.45,whiteSpace:"normal"}}>{owner.wildCardExplanation}</span>}
                        </>}
                        {owner.ifProjected != null && owner.ifProjected !== owner.after && <span>If projections hold: <b>{owner.ifProjected}%</b></span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p>Live playoff odds update with current scores and projections. Changes are measured against the estimate without live results. Future matchups use 50/50 win odds. Division-title and wild-card odds are separate paths to a playoff berth; Zero sampled outcomes do not establish elimination. Conditional paths describe possible final records and required tiebreaks, not estimated odds. Clinches and eliminations are based on official results.</p>
          </div>
        </HomeCategory>
      )}

      {/* ==========================================
          LIVE RECORD WATCH
      ========================================== */}

      {showPlayoffRace && recordWatches.length > 0 && (
        <HomeCategory category="record-watch" className="section-block dp-live-feature-section">
          <summary className="section-heading dp-home-category-toggle">
            <div><p className="eyebrow">LEAGUE HISTORY · LIVE</p><h2>Live Record Watch</h2></div>
            <Link href="/records">All records →</Link>
          </summary>
          <div className="dp-live-record-grid">
            {recordWatches.map((watch, index) => (
              <div className="dp-live-record-card" key={watch.kind + "-" + index}>
                <div className="dp-live-feature-eyebrow">🔥 {watch.label}</div>
                <strong>{watch.title}</strong>
                <p>{watch.description}</p>
                <div className="dp-record-numbers">
                  <b>{watch.current.toFixed(watch.unit === "wins" ? 0 : 1)}</b>
                  <small>{watch.targetLabel || "Archive record"} {watch.record.toFixed(watch.unit === "wins" ? 0 : 1)}</small>
                </div>
                <div className="dp-record-progress" role="meter"
                  aria-label={watch.label}
                  aria-valuemin={0} aria-valuemax={watch.record}
                  aria-valuenow={Math.min(watch.current, watch.record)}>
                  <span style={{ width: Math.min(100, 100 * watch.current / Math.max(watch.record,1)) + "%" }}/>
                </div>
                <div className="dp-record-distance">
                  {watch.status || (watch.surpassed
                    ? (watch.final ? "New record in the archive!" : "Above the record mark — pending final score")
                    : watch.distance === 0
                      ? (watch.final ? "Archive record tied!" : "At the record mark")
                      : watch.distance.toFixed(watch.unit === "wins" ? 0 : 1) + (watch.unit === "wins" ? " wins" : " points") + " to tie the record")}
                </div>
              </div>
            ))}
          </div>
          <small className="dp-feature-disclaimer">
            Team and career milestones use official regular-season results. Player watches compare actual starter scoring with archived overall and position records; where older weekly scores are missing, current-season weekly benchmarks are used. Older season totals may include different scoring periods. Live scores can change until final.
          </small>
        </HomeCategory>
      )}

      {showPlayoffRace && <WeeklyImpact impact={weeklyImpact} />}

      {/* ==========================================
          AUTOMATIC WEEKLY RECAP
      ========================================== */}

      {showPlayoffRace && showRecap && (
        <AroundTheLeague
          recap={recap}
        />
      )}


        </>}
        playoffs={<>
      {!isRegularSeason && (
        <>
          {[
            ...(championshipSpotlight.length ? [{ category: "postseason-spotlight", title: "Championship & Last Place", games: championshipSpotlight }] : []),
            { category: "postseason-playoffs", title: "Playoff Games", games: playoffMatchups.filter(m => !championshipSpotlight.includes(m)) },
            { category: "postseason-consolation", title: "Consolation Games", games: consolationMatchups.filter(m => !championshipSpotlight.includes(m)) }
          ].map(group => (
            <HomeCategory key={group.category} category={group.category} preferenceScope={completedChampion ? "home-offseason" : "home-round-"+postseasonRound} defaultOpen={!completedChampion && (group.category === "postseason-spotlight" || (postseasonRound === 1 && group.category === "postseason-playoffs"))} className={"section-block" + (group.category === "postseason-spotlight" || (postseasonRound === 1 && group.category === "postseason-playoffs") ? " dp-postseason-priority" : "")} id={group.category === "postseason-playoffs" ? "live-scoreboard" : undefined}>
              <summary className="section-heading dp-home-category-toggle">
                <div>
                  <p className="eyebrow">ROUND {postseasonRound} · WEEK {displayWeek}</p>
                  <h2>{group.title}</h2>
                </div>
                <span>{completedChampion ? "Final results" : live ? "Live scores · Player lineups" : "Matchup previews"}</span>
              </summary>
              {group.games.length ? (
                <div className={"dp-matchup-grid" + (live ? " dp-live-matchup-grid" : "")}>
                  {group.games.map(matchup => (
                    <MatchupCard key={pairKey(matchup.game)} matchup={matchup}
                      live={live} nflGames={nflGames} playerBoxScores={playerBoxScores} />
                  ))}
                </div>
              ) : (
                <div className="dp-empty">Matchups will appear when ESPN publishes the bracket for this round.</div>
              )}
              {group.category === "postseason-playoffs" && (
                <div className="page-nav"><Link href="/scoreboard">Weekly payout winners →</Link></div>
              )}
            </HomeCategory>
          ))}
        </>
      )}


        </>}
        offseason={<>
      {completedChampion && (
        <section className="dp-season-champion" aria-label={completedChampion.season + " champion"}>
          <span className="dp-season-champion-trophy" aria-hidden="true">🏆</span>
          <p className="eyebrow">{completedChampion.season} DIRTY P CHAMPION</p>
          <h2>{completedChampion.name}</h2>
          {completedChampion.teamName && <p>{completedChampion.teamName}</p>}
          {completedChampion.runnerUp && completedChampion.winnerScore != null && completedChampion.runnerUpScore != null && <p>Defeated {completedChampion.runnerUp} · {points(completedChampion.winnerScore)} – {points(completedChampion.runnerUpScore)}</p>}
          <Link href={`/owners/${completedChampion.ownerId}`}>View champion profile →</Link>
          <Link href="/champions">Championship history →</Link>
        </section>
      )}


      {completedChampion && <HomeCategory category="season-recap" defaultOpen preferenceScope="home-offseason" className="section-block"><summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">{season} SEASON COMPLETE</p><h2>Season in Review</h2></div></summary><div className="dp-season-review-links"><Link href="/goat#season-ranking-review">GOAT ranking changes →</Link><Link href="/champions">Championship history →</Link><Link href="/records">Season records →</Link><Link href="/scoreboard">Weekly payout winners →</Link></div></HomeCategory>}


        </>}
      />

      {/* ==========================================
          THIS WEEK IN DIRTY P HISTORY
      ========================================== */}



      {/* ==========================================
          FOOTER
      ========================================== */}

      <footer className="site-footer">
        <strong>
          Dirty P Fantasy Football
        </strong>

        <span>
          The League Archive · Est. 2014
        </span>

        <p>
          Independent fantasy league archive.
          Not affiliated with or
          endorsed by ESPN.
        </p>
      </footer>

      {/* ==========================================
          ALL HOMEPAGE STYLES
      ========================================== */}

      <style>{`
        .dp-season-welcome{margin:16px 0 20px;padding:22px;border:1px solid var(--dp-gold-line);border-radius:15px;background:var(--dp-raised);}
        .dp-season-welcome-kicker{font-size:10px;color:var(--dp-gold);font-weight:850;letter-spacing:.09em;margin-bottom:8px;}
        .dp-season-welcome h2{margin:0;font-size:clamp(23px,4vw,34px);color:var(--dp-ink);line-height:1.15;}
        .dp-season-welcome p{margin:8px 0 14px;font-size:13px;line-height:1.5;color:var(--dp-muted);}
        .dp-season-welcome-links{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;font-weight:700;color:var(--dp-gold);}
        .dp-season-welcome-links a{color:inherit;}

        .dp-header-history-links { display:flex; flex-wrap:wrap; align-items:flex-start; gap:4px 8px; margin-top:8px; font-size:12px; line-height:1.5; color:inherit; }
        .dp-header-history-links .dp-embedded-origin { margin:0; padding:0; }
        .dp-header-history-links .dp-embedded-origin[open] { flex-basis:100%; }
        .dp-home-hero .dp-header-history-links .dp-embedded-origin > summary, .dp-home-hero .dp-header-history-links > a.dp-history-header-link, .dp-home-hero .dp-header-history-links > a.dp-history-header-link:visited, .dp-home-hero .dp-header-history-links > a.dp-history-header-link:hover { display:inline-block; cursor:pointer; font-family:inherit !important; font-size:12px !important; font-weight:600 !important; font-style:normal !important; line-height:18px !important; letter-spacing:normal !important; text-transform:none !important; color:#eef5e6 !important; text-decoration:underline; text-underline-offset:3px; list-style:none; padding:0; margin:0; }
        .dp-header-history-links .dp-embedded-origin summary::-webkit-details-marker { display:none; }
        .dp-header-history-links .dp-embedded-origin[open] ~ .dp-header-history-separator { display:none; }
        .dp-season-champion { text-align:center; padding:30px 16px; margin:18px 0 24px; border:2px solid #a77b29; border-radius:18px; background:var(--dp-soft); box-shadow:0 6px 22px rgba(167,123,41,.15); }
        .dp-season-champion-trophy { display:block; font-size:42px; }
        .dp-season-champion h2 { margin:8px 0; font-size:clamp(28px,5vw,46px); color:var(--dp-ink); }
        .dp-season-champion p { margin:6px 0; color:var(--dp-muted); }
        .dp-season-champion a { display:inline-block; margin:12px 8px 0; font-size:13px; font-weight:750; color:var(--dp-ink); }
        .dp-postseason-priority { padding: 16px; border: 2px solid #a77b29; border-radius: 18px; background: var(--dp-soft); }
        .dp-postseason-priority .section-heading h2 { font-size: clamp(22px, 3vw, 30px); }
        .dp-matchup-grid .dp-matchup-card.dp-postseason-highlight { border: 2px solid #a77b29; box-shadow: 0 5px 18px rgba(167,123,41,.18); }
        .dp-matchup-grid .dp-matchup-card.dp-postseason-last { border-color: #b74848; box-shadow: 0 5px 18px rgba(183,72,72,.16); }
        .dp-postseason-stakes { padding: 10px 14px; background: #78551c; color: #fff; font-size: 11px; font-weight: 800; letter-spacing: .3px; }
        .dp-postseason-last .dp-postseason-stakes { background: #993939; }
        .dp-postseason-payouts > div { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; margin-top: 8px; }
        .dp-postseason-payouts > div > span { min-width: 0; background: rgba(255,255,255,.12); border-radius: 7px; padding: 8px; line-height: 1.4; overflow-wrap: anywhere; }
        .dp-postseason-payouts b { display: block; font-size: 20px; letter-spacing: 0; }
        .dp-postseason-third, .dp-postseason-placement { background: var(--dp-raised); color: var(--dp-ink); border-bottom: 1px solid var(--dp-line); }
        .dp-postseason-third > div > span { background: var(--dp-soft); }
        .dp-gold {
          color: var(--dp-gold);
          font-size: 11px;
          font-weight: 800;
        }

        .dp-muted {
          color: var(--dp-muted);
          font-size: 12px;
          line-height: 1.6;
        }

        .dp-panel,
        .dp-empty {
          background: var(--dp-soft);
          border: 1px solid var(--dp-line);
          border-radius: 14px;
          padding: 22px;
          color: var(--dp-muted);
        }

        .dp-panel h3 {
          color: var(--dp-ink);
          font-size: 22px;
          margin: 10px 0;
        }

        .dp-empty {
          text-align: center;
        }

        /* DIVISION STANDINGS */

        .dp-playoff-legend {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px 18px;
          margin: 0 0 14px;
          color: var(--dp-muted);
          font-size: 11px;
        }

        .dp-playoff-legend > span {
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }

        .dp-legend-dot {
          display: inline-block;
          width: 9px;
          height: 9px;
          border-radius: 50%;
          flex-shrink: 0;
        }

        .dp-legend-division {
          background: #168044;
        }

        .dp-legend-wildcard {
          background: #e9ac00;
        }

        .dp-legend-outside {
          background: #788494;
        }

        .dp-divisions-grid {
          display: grid;
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
          gap: 14px;
        }

        .dp-division-card {
          background: var(--dp-soft);
          border: 1px solid var(--dp-line);
          border-radius: 14px;
          min-width: 0;
          overflow: hidden;
        }

        .dp-division-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding: 16px;
          border-bottom:
            1px solid var(--dp-line);
        }

        .dp-division-heading h3 {
          color: var(--dp-gold);
          font-size: 16px;
          margin: 0;
        }

        .dp-division-heading > span {
          color: var(--dp-muted);
          font-size: 11px;
        }

        .dp-division-card .dp-standings-table {
          min-width: 510px;
        }

        .dp-division-scenario { margin-top:12px; padding:12px; border:1px solid var(--dp-line); border-radius:10px; background:var(--dp-soft); font-size:12px; line-height:1.5; }
        .dp-division-scenario p { margin:8px 0; color:var(--dp-muted); }
        .dp-points-race { margin-top:16px; border:1px solid var(--dp-line); background:var(--dp-soft); padding:14px; border-radius:12px; }
        .dp-race-disclosure > .dp-race-toggle { cursor:pointer; list-style:none; position:relative; padding-right:24px; }
        .dp-race-disclosure > .dp-race-toggle::-webkit-details-marker { display:none; }
        .dp-race-disclosure > .dp-race-toggle::after { content:'▸'; position:absolute; right:2px; top:50%; transform:translateY(-50%); color:var(--dp-muted); font-size:18px; }
        .dp-race-disclosure[open] > .dp-race-toggle::after { content:'▾'; }
        .dp-points-race-heading { display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }
        .dp-points-race-heading h3 { margin:3px 0 0; font-size:17px; color:var(--dp-ink); }
        .dp-points-race-heading > span { font-size:11px; font-weight:800; color:var(--dp-muted); }
        .dp-points-race-note { font-size:12px; line-height:1.5; color:var(--dp-muted); margin:9px 0; }
        .dp-points-race-table { overflow-x:auto; }
        .dp-points-race-table table { width:100%; border-collapse:collapse; text-align:left; font-size:12px; font-variant-numeric:tabular-nums; }
        .dp-points-race-table th, .dp-points-race-table td { padding:9px 5px; border-bottom:1px solid var(--dp-line); }
        .dp-points-race-table th { font-size:10px; color:var(--dp-muted); white-space:nowrap; }
        .dp-points-race-table td:last-child, .dp-points-race-table th:last-child { text-align:right; white-space:nowrap; }
        .dp-points-race-table td small { display:block; color:var(--dp-muted); margin-top:3px; font-size:10px; }
        .dp-points-race-table tr.dp-live-division-winner td { background:rgba(42,166,88,.13); border-top:1px solid #329a59; border-bottom:1px solid #329a59; }
        .dp-points-race-table tr.dp-live-division-winner td:first-child { border-left:3px solid #329a59; }
        .dp-points-race-table tr.dp-live-division-winner td:last-child { border-right:1px solid #329a59; }
        .dp-points-race-table tr.dp-live-division-winner td:first-child small:first-of-type { color:var(--dp-green); font-weight:800; }
        .dp-points-race-table td small.dp-race-clinched { color:var(--dp-green); font-weight:800; }
        .dp-points-race-table tr:last-child td { border-bottom:0; }
        .dp-live-standing-sub { display:block; margin-top:4px; font-size:10px; color:var(--dp-muted); white-space:nowrap; }
        .dp-live-standing-gaps { margin-top:12px; border:1px solid var(--dp-line); background:var(--dp-soft); padding:12px; border-radius:10px; display:grid; gap:8px; font-size:12px; }
        .dp-live-standing-gaps small { display:block; color:var(--dp-muted); margin-top:4px; }

        .dp-division-card .dp-standings-table th,
        .dp-division-card .dp-standings-table td {
          padding: 13px 9px;
        }

        .dp-row-division > td {
          background: #b5edbb;
        }

        .dp-row-wildcard > td {
          background: #ffe380;
        }

        .dp-row-division > td:first-child {
          box-shadow: inset 5px 0 #168044;
        }

        .dp-row-wildcard > td:first-child {
          box-shadow: inset 5px 0 #e9ac00;
        }

        .dp-status-division,
        .dp-status-wildcard {
          font-size: 10px;
          font-weight: 900;
          white-space: nowrap;
        }

        .dp-status-division {
          color: var(--dp-green);
        }

        .dp-status-wildcard {
          color: var(--dp-gold);
        }

        .dp-table-wrapper {
          width: 100%;
          overflow-x: auto;
          background: var(--dp-soft);
          border: 1px solid var(--dp-line);
          border-radius: 14px;
        }

        .dp-standings-table {
          border-collapse: collapse;
          width: 100%;
          min-width: 560px;
        }

        .dp-standings-table th,
        .dp-standings-table td {
          text-align: left;
          padding: 15px 14px;
          border-bottom:
            1px solid var(--dp-line);
          font-size: 12px;
        }

        .dp-standings-table th {
          color: var(--dp-muted);
          font-size: 10px;
          letter-spacing: 0.7px;
        }

        .dp-standings-table td {
          color: var(--dp-ink);
        }

        .dp-standings-table tr:last-child td {
          border-bottom: 0;
        }

        .dp-standing-owner {
          display: flex;
          flex-direction: column;
          gap: 5px;
          color: var(--dp-ink);
          text-decoration: none;
        }

        .dp-standing-owner span {
          color: var(--dp-muted);
          font-size: 11px;
        }

        .dp-status-playoff {
          color: var(--dp-gold);
          font-weight: 800;
          font-size: 11px;
        }

        .dp-status-eliminated {
          color:var(--dp-red, #b42318);
          font-size:10px;
          font-weight:900;
          white-space:nowrap;
        }

        .dp-status-out {
          color: var(--dp-muted);
          font-weight: 700;
          font-size: 11px;
        }

        .dp-standings-bottom {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          margin-top: 12px;
        }

        .dp-standings-note {
          color: var(--dp-muted);
          font-size: 12px;
          line-height: 1.5;
          margin: 0;
        }

        .dp-scenarios-link {
          margin-left: auto;
          display: inline-flex;
          align-items: center;
          padding: 8px 12px;
          border: 1px solid var(--dp-gold-line);
          background: var(--dp-soft);
          border-radius: 7px;
          text-decoration: none;
          color: var(--dp-gold);
          font-size: 12px;
          font-weight: 800;
          white-space: nowrap;
        }

        .dp-scenarios-link:hover {
          background: var(--dp-raised);
        }

        /* WEEKLY RECAP */

        .dp-recap-description {
          font-size: 13px;
          color: var(--dp-muted);
          margin: 0 0 15px;
        }

        .dp-recap-grid {
          display: grid;
          grid-template-columns:
            repeat(3, minmax(0, 1fr));
          gap: 14px;
        }

        .dp-recap-stat {
          display: flex;
          flex-direction: column;
          gap: 9px;
          background: var(--dp-soft);
          border: 1px solid var(--dp-line);
          border-radius: 12px;
          padding: 19px;
        }

        .dp-recap-stat:first-child {
          border-color: var(--dp-gold-line);
        }

        .dp-recap-stat > span {
          font-size: 10px;
          letter-spacing: 0.7px;
          font-weight: 800;
          color: var(--dp-gold);
        }

        .dp-recap-stat > strong {
          color: var(--dp-ink);
          font-size: 15px;
        }

        .dp-recap-stat > b {
          font-size: 21px;
          color: var(--dp-gold);
        }

        .dp-recap-stat > small {
          color: var(--dp-muted);
          font-size: 11px;
        }

        .dp-recap-results {
          background: var(--dp-soft);
          border: 1px solid var(--dp-line);
          border-radius: 14px;
          padding: 20px;
          margin-top: 20px;
        }

        .dp-recap-results h3 {
          margin: 0 0 16px;
          color: var(--dp-ink);
        }

        .dp-recap-results-grid {
          display: grid;
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
          gap: 12px;
        }

        .dp-recap-result {
          background: var(--dp-raised);
          padding: 15px;
          border: 1px solid var(--dp-line);
          border-radius: 10px;
        }

        .dp-recap-final {
          display: block;
          color: var(--dp-muted);
          font-size: 10px;
          font-weight: 800;
          margin-bottom: 8px;
        }

        .dp-recap-result-team {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding: 7px 0;
          font-size: 12px;
          color: var(--dp-muted);
        }

        .dp-recap-result-team a {
          color: inherit;
          text-decoration: none;
        }

        .dp-recap-result-team.winner {
          color: var(--dp-gold);
          font-weight: 800;
        }

        /* MATCHUPS */

        .dp-matchup-grid {
          display: grid;
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
          gap: 16px;
        }

        .dp-live-matchup-grid { grid-template-columns:minmax(0,1fr); gap:22px; }
        .dp-matchup-card {
          min-width: 0;
          overflow: hidden;
          background: var(--dp-soft);
          border: 1px solid var(--dp-line);
          border-radius: 14px;
        }

        .dp-featured-matchup {
          border-color: var(--dp-gold-line);
        }

        .dp-matchup-top {
          display: flex;
          justify-content: space-between;
          gap: 8px;
          padding: 14px 17px;
          border-bottom: 1px solid var(--dp-pear-line);
          background: var(--dp-pear-wash);
          color: var(--dp-pear-ink);
          font-size: 10px;
          font-weight: 800;
        }

        .dp-featured-matchup .dp-matchup-top {
          background: var(--dp-gold-bg);
          border-color: var(--dp-gold-line);
          color: var(--dp-gold);
        }

        .dp-matchup-top span:last-child {
          color: var(--dp-muted);
        }

        .dp-matchup-versus {
          display: grid;
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
          padding: 20px 10px;
        }

        .dp-matchup-versus-item {
          position: relative;
          min-width: 0;
          text-align: center;
        }

        .dp-vs {
          position: absolute;
          left: 0;
          top: 50%;
          transform:
            translate(-50%, -50%);
          color: var(--dp-gold);
          font-weight: 900;
          font-size: 11px;
        }

        .dp-matchup-team {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 7px;
          padding: 0 10px;
        }

        .dp-matchup-team a {
          color: var(--dp-ink);
          font-size: 16px;
          font-weight: 800;
          text-decoration: none;
          overflow-wrap: anywhere;
        }

        .dp-matchup-team small {
          color: var(--dp-muted);
          font-size: 11px;
        }

        .dp-matchup-team strong {
          color: var(--dp-ink);
          font-size: 30px;
        }

        .dp-matchup-analysis,
        .dp-matchup-series {
          color: var(--dp-muted);
          text-align: center;
          padding: 0 18px 15px;
          font-size: 12px;
          line-height: 1.6;
        }

        .dp-matchup-series {
          border-top:
            1px solid var(--dp-line);
          padding: 13px;
          color: var(--dp-gold);
          margin: 0;
        }

        .dp-two-columns {
          display: grid;
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
          border-top:
            1px solid var(--dp-line);
        }

        .dp-two-columns > div + div {
          border-left:
            1px solid var(--dp-line);
        }

        .dp-players-panel,
        .dp-live-lineup {
          min-width: 0;
          padding: 14px;
        }

        .dp-players-heading,
        .dp-live-lineup h4 {
          font-size: 10px;
          font-weight: 900;
          color: var(--dp-gold);
          margin: 0 0 14px;
        }

        .dp-player-row {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 9px 0;
          border-bottom:
            1px solid var(--dp-line);
          font-size: 11px;
        }

        .dp-player-row strong {
          color: var(--dp-ink);
        }

        .dp-player-row span {
          color: var(--dp-muted);
        }

        /* ESPN-style scoring grid: position, player, projected, actual. */
        .dp-live-statline { color:var(--dp-gold)!important; font-size:10px; line-height:1.5; }
        .dp-player-identity { display:flex; align-items:center; gap:11px; flex-wrap:nowrap; }
        .dp-nfl-logo-badge {
          display:inline-flex; flex:0 0 49px; width:49px; height:49px;
          justify-content:center; align-items:center; border-radius:12px;
          background:linear-gradient(145deg,#ffffff,#e9edf2);
          border:1px solid var(--dp-line); box-shadow:0 3px 10px rgba(31, 49, 72, 0.16);
        }
        .dp-nfl-logo-badge .dp-nfl-logo { width:38px; height:38px; object-fit:contain; }
        @media(max-width:550px) {
          .dp-nfl-logo-badge { flex-basis:42px; width:42px; height:42px; border-radius:10px; }
          .dp-nfl-logo-badge .dp-nfl-logo { width:33px; height:33px; }
          .dp-live-columns .dp-player-identity { gap:7px; }
        }
        .dp-player-opponent { display:flex; align-items:center; min-height:22px; }
        .dp-player-identity strong { min-width:0; overflow-wrap:anywhere; }
        .dp-player-game { color:var(--dp-muted); font-size:10px; }
        .dp-player-game strong { color:var(--dp-ink); font-size:10px; }
        .dp-nfl-logo { object-fit:contain; flex-shrink:0; vertical-align:middle; }
        .dp-broadcast-network { color:var(--dp-gold)!important; }
        .dp-nfl-watch { color:var(--dp-muted); text-decoration:underline; font-size:10px; font-weight:700; width:fit-content; }
                .dp-espn-lineup { padding: 0; }
        .dp-espn-team-title { padding: 13px 12px; color: var(--dp-gold); font-size: 11px; letter-spacing: .7px; font-weight: 900; }
        .dp-espn-columns, .dp-espn-player {
          display: grid;
          grid-template-columns: 34px minmax(0, 1fr) minmax(105px, 1fr) 53px;
          align-items: center;
          column-gap: 7px;
        }
        .dp-espn-columns {
          background: var(--dp-soft);
          border-top: 1px solid var(--dp-deep-line);
          border-bottom: 1px solid var(--dp-deep-line);
          color: var(--dp-muted);
          padding: 9px 10px;
          font-size: 10px;
          font-weight: 800;
        }
        .dp-espn-columns span:nth-child(3), .dp-espn-columns span:nth-child(4) { text-align: right; }
        .dp-espn-stat-focus { min-width:0; white-space:normal; text-align:right; overflow-wrap:anywhere; line-height:1.35; font-variant-numeric:tabular-nums; color:var(--dp-muted); font-size:12px; font-weight:700; }
        .dp-espn-stat-active { font-size:13px; font-weight:900; color:var(--dp-gold); letter-spacing:.08px; }
        .dp-espn-player:has(.dp-espn-stat-active) { min-height:94px; }
        .dp-espn-player:has(.dp-espn-stat-active) .dp-espn-actual { font-size:17px; color:var(--dp-ink); font-weight:900; }
        .dp-espn-player {
          min-height: 52px;
          padding: 9px 10px;
          background: var(--dp-raised);
          border-bottom: 1px solid var(--dp-deep-line);
        }
        .dp-espn-player:nth-child(even) { background: var(--dp-raised); }
        .dp-espn-slot { color: var(--dp-gold); font-size: 10px; font-weight: 900; }
        .dp-espn-player-info { min-width: 0; display: grid; gap: 4px; }
        .dp-espn-player-info strong { font-size: 11px; color: var(--dp-ink); overflow-wrap: anywhere; }
        .dp-espn-player-info small { font-size: 10px; color: var(--dp-muted); }
        .dp-espn-number { text-align: right; font-variant-numeric: tabular-nums; color: var(--dp-muted); font-size: 11px; }
        .dp-espn-projection { display:flex; flex-direction:column; align-items:flex-end; gap:3px; font-weight:800; color:var(--dp-ink); font-size:13px; }
        .dp-espn-projection small { color:var(--dp-muted); font-size:9px; font-weight:700; letter-spacing:.4px; }
        .dp-espn-actual { color: var(--dp-ink); font-size: 12px; }
        .dp-espn-bench { background: var(--dp-soft); }
        .dp-espn-bench > summary { list-style: none; display: flex; align-items: center; justify-content: space-between; padding: 12px; cursor: pointer; color: var(--dp-gold); font-weight: 800; font-size: 11px; }
        .dp-espn-bench > summary::-webkit-details-marker { display: none; }
        .dp-espn-bench[open] > summary span { transform: rotate(180deg); }
        @media(max-width: 480px) {
          .dp-espn-columns, .dp-espn-player { grid-template-columns: 27px minmax(0, 1fr) minmax(83px, .95fr) 47px; column-gap: 5px; }
          .dp-espn-stat-active { font-size:12px; }
          .dp-espn-player:has(.dp-espn-stat-active) .dp-espn-actual { font-size:15px; }
          .dp-espn-columns, .dp-espn-player { padding-left: 6px; padding-right: 6px; }
          .dp-espn-player-info strong { font-size: 10px; }
        }

        /* Readable live fantasy scoreboard: one full-width matchup per card. */
        .dp-live-matchup-grid .dp-matchup-card { border-color:var(--dp-deep-line); box-shadow:0 5px 20px rgba(31, 49, 72, 0.13); }
        .dp-live-matchup-grid .dp-matchup-versus { padding:22px 14px; background:var(--dp-raised); }
        .dp-live-columns { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .dp-live-columns .dp-espn-team-title { font-size:14px; padding:17px 15px; }
        .dp-live-columns .dp-espn-columns, .dp-live-columns .dp-espn-player {
          grid-template-columns:38px minmax(0,1.2fr) minmax(0,1.15fr) 73px;
          column-gap:12px; padding-left:14px; padding-right:14px;
        }
        .dp-live-columns .dp-espn-columns { font-size:11px; padding-top:12px; padding-bottom:12px; }
        .dp-live-columns .dp-espn-player { padding-top:13px; padding-bottom:13px; min-height:82px; }
        .dp-live-columns .dp-espn-player-info { gap:6px; }
        .dp-live-columns .dp-player-identity { gap:8px; }
        .dp-live-columns .dp-player-identity strong { font-size:14px; line-height:1.35; }
        .dp-live-columns .dp-espn-player-info small { font-size:12px; line-height:1.4; }
        .dp-live-columns .dp-espn-slot { font-size:12px; }
        .dp-live-columns .dp-espn-stat-focus { font-size:13px; line-height:1.5; }
        .dp-live-columns .dp-espn-stat-active { font-size:15px; }
        .dp-live-columns .dp-espn-actual { font-size:18px; color:var(--dp-ink); }
        .dp-live-columns .dp-espn-projection { font-size:18px; }
        .dp-live-columns .dp-espn-projection small { font-size:10px; }
        @media(max-width:1050px) {
          .dp-live-columns { grid-template-columns:minmax(0,1fr); }
          .dp-live-columns>div+div { border-left:0; border-top:3px solid var(--dp-deep-line); }
          .dp-live-columns .dp-espn-columns,.dp-live-columns .dp-espn-player { grid-template-columns:37px minmax(0,1.3fr) minmax(105px,1fr) 70px; }
        }
        @media(max-width:550px) {
          .dp-live-columns .dp-espn-columns,.dp-live-columns .dp-espn-player {
            grid-template-columns:28px minmax(0,1.15fr) minmax(85px,1fr) 54px; gap:6px; padding-left:8px; padding-right:8px;
          }
          .dp-live-columns .dp-espn-player { padding-top:12px; padding-bottom:12px; }
          .dp-live-columns .dp-player-identity strong { font-size:12px; }
          .dp-live-columns .dp-espn-player-info small { font-size:11px; }
          .dp-live-columns .dp-espn-stat-active { font-size:13px; }
          .dp-live-columns .dp-espn-actual { font-size:16px; }
          .dp-live-columns .dp-espn-projection { font-size:16px; }
          .dp-live-columns .dp-espn-team-title { font-size:13px; }
        }


        /* Collapsible, easy-to-scan scoreboard on all screen sizes. */
        .dp-live-matchup-details > summary {
          display:block; list-style:none; cursor:pointer;
          outline-offset:-3px;
        }
        .dp-live-matchup-details > summary::-webkit-details-marker { display:none; }
        .dp-live-matchup-details > summary:focus-visible {
          outline:2px solid var(--dp-gold-line); border-radius:12px;
        }
        .dp-live-matchup-grid .dp-matchup-top { padding:12px 18px; }
        .dp-live-matchup-grid .dp-matchup-versus { padding:18px 14px; }
        .dp-live-matchup-grid .dp-matchup-team-label {
          color:var(--dp-ink); font-size:17px; font-weight:900;
          line-height:1.3; overflow-wrap:anywhere;
        }
        .dp-live-matchup-grid .dp-matchup-team strong {
          font-size:clamp(30px,3vw,38px); letter-spacing:-.6px;
          font-variant-numeric:tabular-nums;
        }
        .dp-matchup-expand-row {
          display:flex; justify-content:space-between; align-items:center;
          gap:10px; padding:11px 18px 12px; border-top:1px solid var(--dp-deep-line);
          color:var(--dp-muted); font-size:12px; font-weight:750;
          background:var(--dp-raised);
        }
        .dp-matchup-expand-action { display:flex;align-items:center;gap:10px;color:var(--dp-gold); }
        .dp-matchup-expand-chevron {
          display:inline-flex; justify-content:center; align-items:center;
          width:24px; height:24px; border-radius:7px;
          background:var(--dp-strong); color:var(--dp-ink); font-size:22px;
          transition:transform .18s;
        }
        .dp-live-matchup-details[open] .dp-matchup-expand-chevron { transform:rotate(180deg); }
        .dp-live-matchup-details[open] .dp-matchup-expand-text::after { content:""; }
        .dp-live-matchup-details > .dp-live-columns { border-top:1px solid var(--dp-deep-line); }
        @media(max-width:700px) {
          .dp-live-matchup-grid { gap:13px; }
          .dp-live-matchup-grid .dp-matchup-card { border-radius:16px; }
          .dp-live-matchup-grid .dp-matchup-top { padding:10px 13px; font-size:10px; }
          .dp-live-matchup-grid .dp-matchup-versus { padding:16px 7px 14px; }
          .dp-live-matchup-grid .dp-matchup-team { padding:0 4px; gap:5px; }
          .dp-live-matchup-grid .dp-matchup-team-label { font-size:13px; line-height:1.25; }
          .dp-live-matchup-grid .dp-matchup-team small { font-size:11px; line-height:1.3; }
          .dp-live-matchup-grid .dp-matchup-record { display:none; }
          .dp-live-matchup-grid .dp-matchup-team strong { font-size:30px; line-height:1.1; }
          .dp-live-matchup-grid .dp-team-projected { font-size:11px; }
          .dp-matchup-expand-row { padding:11px 13px; font-size:12px; }
          .dp-live-columns .dp-espn-columns { display:none; }
          .dp-live-columns .dp-espn-team-title {
            padding:15px 12px; font-size:14px; background:var(--dp-raised);
            border-bottom:1px solid var(--dp-deep-line);
          }
          .dp-live-columns .dp-espn-player {
            display:grid;
            grid-template-columns:26px minmax(0,1fr) 66px;
            grid-template-areas:"slot player points" ". stats points";
            align-items:center;
            column-gap:10px; row-gap:5px;
            padding:13px 12px; min-height:85px;
          }
          .dp-live-columns .dp-espn-slot {
            grid-area:slot; align-self:center; font-size:11px;
          }
          .dp-live-columns .dp-espn-player-info {
            grid-area:player; gap:3px;
          }
          .dp-live-columns .dp-espn-player-info small {
            font-size:11.5px; color:var(--dp-muted); line-height:1.4;
          }
          .dp-live-columns .dp-player-identity { gap:9px; }
          .dp-live-columns .dp-player-identity strong { font-size:14px; line-height:1.3; }
          .dp-live-columns .dp-espn-stat-focus {
            grid-area:stats; text-align:left; line-height:1.45;
            color:var(--dp-gold); font-size:14px; overflow-wrap:break-word;
          }
          .dp-live-columns .dp-espn-stat-focus:not(.dp-espn-stat-active) { display:none; }
          .dp-live-columns .dp-espn-stat-active { font-size:14px; font-weight:850; }
          .dp-live-columns .dp-espn-number {
            grid-area:points; text-align:right; align-self:center;
            font-size:18px; font-weight:900;
          }
          .dp-live-columns .dp-espn-projection { font-size:18px; }
          .dp-live-columns .dp-espn-projection small { font-size:10px; }
          .dp-live-columns .dp-espn-player:has(.dp-espn-stat-active) { min-height:97px; }
          .dp-live-columns .dp-espn-player:has(.dp-espn-stat-active) .dp-espn-actual { font-size:18px; }
          .dp-live-columns .dp-nfl-logo-badge {
            flex:0 0 42px; width:42px; height:42px;
          }
          .dp-live-columns .dp-nfl-logo-badge .dp-nfl-logo { width:33px; height:33px; }
          .dp-live-columns .dp-espn-bench > summary { font-size:13px; padding:15px 12px; }
        }


        /* On phones, open one team at a time. Desktop keeps both lineups. */
        .dp-matchup-mobile-tabs { display:none; }
        @media(max-width:700px) {
          .dp-matchup-mobile-tabs {
            display:grid; grid-template-columns:repeat(2,minmax(0,1fr));
            gap:8px; padding:11px 12px; background:var(--dp-soft);
            border-bottom:1px solid var(--dp-deep-line);
          }
          .dp-matchup-mobile-tabs button {
            padding:12px 7px; min-height:45px;
            border:1px solid var(--dp-deep-line); border-radius:10px;
            background:var(--dp-raised); color:var(--dp-muted);
            font-size:13px; font-family:inherit; font-weight:850;
            overflow-wrap:anywhere; cursor:pointer;
          }
          .dp-matchup-mobile-tabs button.dp-selected {
            color:#131821; background:#edc379; border-color:var(--dp-gold-line);
          }
          .dp-matchup-mobile-tabs button:focus-visible { outline:2px solid var(--dp-line); outline-offset:2px; }
          .dp-matchup-lineup-switcher .dp-live-columns { display:block; }
          .dp-matchup-side-0 .dp-live-columns > :nth-child(2) { display:none; }
          .dp-matchup-side-1 .dp-live-columns > :nth-child(1) { display:none; }
          .dp-matchup-lineup-switcher .dp-live-columns > div { border:0; }
        }

        .dp-live-matchup-grid .dp-matchup-card.dp-playoff-implications {
          border:2px solid var(--dp-green-line);
          box-shadow:0 0 0 1px rgba(55,180,112,.22), 0 4px 20px rgba(31, 49, 72, 0.15);
        }
        .dp-playoff-implications-label {
          display:flex; align-items:center; gap:7px;
          padding:9px 16px;
          color:var(--dp-green); background:var(--dp-green-bg);
          font-size:11px; font-weight:900; letter-spacing:.55px;
        }
        .dp-playoff-implications-label small {
          margin-left:auto; color:var(--dp-green);
          font-size:10px; font-weight:600; letter-spacing:0;
        }
        @media(max-width:600px){
          .dp-playoff-implications-label { padding:9px 12px; font-size:10px; }
          .dp-playoff-implications-label small { font-size:9px; }
        }


        /* Compact live features; never compete with the scoreboard. */
        .dp-live-feature-section { margin-bottom:24px; }
        .dp-live-record-grid { display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr)); gap:13px; }
        .dp-live-record-card {
          padding:19px;border:1px solid var(--dp-gold-line);border-radius:14px;
          background:linear-gradient(140deg,var(--dp-raised),var(--dp-soft));min-width:0;
        }
        .dp-live-feature-eyebrow {color:var(--dp-gold);font-size:10px;letter-spacing:.8px;font-weight:900;margin-bottom:11px;}
        .dp-live-record-card>strong {display:block;font-size:16px;line-height:1.35;color:var(--dp-ink);}
        .dp-live-record-card p {color:var(--dp-muted);font-size:12px;line-height:1.5;min-height:30px;margin:8px 0 14px;}
        .dp-record-numbers {display:flex;align-items:baseline;justify-content:space-between;gap:12px;}
        .dp-record-numbers b {font-size:30px;font-weight:900;color:var(--dp-ink);font-variant-numeric:tabular-nums;}
        .dp-record-numbers small {color:var(--dp-gold);font-size:11px;}
        .dp-record-progress {height:9px;background:var(--dp-strong);border-radius:20px;margin:10px 0;overflow:hidden;}
        .dp-record-progress span {display:block;height:100%;background:#e9bd67;border-radius:20px;}
        .dp-record-distance {color:var(--dp-gold);font-size:12px;font-weight:750;}
        .dp-feature-disclaimer {display:block;color:var(--dp-muted);font-size:11px;margin-top:9px;line-height:1.5;}
        .dp-pulse-clean-row {display:grid;grid-template-columns:minmax(110px, 1fr) minmax(0, 2.5fr) minmax(75px, auto);align-items:center;gap:6px 18px;padding:12px 0;border-bottom:1px solid var(--dp-green-line);min-width:0;}
        .dp-pulse-clean-row:last-child {border-bottom:0;}
        .dp-pulse-clean-owner,.dp-pulse-clean-odds {display:flex;flex-direction:column;gap:4px;min-width:0;}
        .dp-pulse-clean-owner strong {font-size:15px;color:var(--dp-ink);}
        .dp-pulse-clean-owner small,.dp-pulse-clean-odds small {font-size:11px;color:var(--dp-muted);}
        .dp-pulse-clean-odds {align-items:flex-end;text-align:right;font-variant-numeric:tabular-nums;}
        .dp-pulse-clean-odds strong {font-size:22px;color:var(--dp-ink);}
        .dp-pulse-clean-odds .dp-pulse-up {color:var(--dp-green);}
        .dp-pulse-clean-odds .dp-pulse-down {color:var(--dp-red);}
        .dp-pulse-clean-track {width:100%;min-width:0;height:9px;border-radius:8px;background:var(--dp-green-line);overflow:hidden;}
        .dp-pulse-clean-track span {display:block;height:100%;max-width:100%;border-radius:8px;background:#5bc68c;}
        .dp-pulse-clean-extra {grid-column:2/-1;display:flex;flex-wrap:wrap;gap:5px 16px;font-size:11px;color:var(--dp-muted);}
        .dp-pulse-clean-extra b {color:var(--dp-ink);}
        @media(max-width:550px) {
          .dp-pulse-clean-row {grid-template-columns:minmax(0,1fr) auto;gap:8px 12px;}
          .dp-pulse-clean-owner {grid-column:1;grid-row:1;}
          .dp-pulse-clean-odds {grid-column:2;grid-row:1;}
          .dp-pulse-clean-track {grid-column:1/-1;grid-row:2;}
          .dp-pulse-clean-extra {grid-column:1/-1;}
        }
        .dp-playoff-pulse {padding:20px;background:var(--dp-green-bg);border:1px solid var(--dp-green-line);border-radius:14px;}
        .dp-playoff-pulse-header {display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:18px;flex-wrap:wrap;}
        .dp-playoff-pulse-header strong {font-size:15px;color:var(--dp-ink);}
        .dp-playoff-pulse-header span {color:var(--dp-green);font-size:11px;}
        .dp-playoff-pulse-rows {display:grid;gap:13px;}
        .dp-pulse-paths { grid-column:1/-1; display:flex; flex-wrap:wrap; justify-content:flex-end; gap:6px 16px; font-size:11px; color:var(--dp-muted); }
        .dp-pulse-paths b { color:var(--dp-ink); }
        .dp-pulse-if-projected { border-left:1px solid var(--dp-line); padding-left:8px; }
        .dp-playoff-pulse-row {display:grid;grid-template-columns:95px minmax(55px,1fr) minmax(210px,240px);align-items:center;gap:13px;}
        .dp-playoff-pulse-owner {display:flex;flex-direction:column;gap:4px;min-width:0;}
        .dp-playoff-pulse-owner strong {color:var(--dp-ink);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
        .dp-playoff-pulse-owner small {color:var(--dp-green);font-size:10px;}
        .dp-playoff-pulse-track {height:10px;border-radius:8px;background:var(--dp-green-bg);overflow:hidden;}
        .dp-playoff-pulse-track span {display:block;height:100%;border-radius:8px;background:#5bc68c;}
        .dp-playoff-pulse-comparison {display:flex;justify-content:flex-end;align-items:center;gap:10px;font-variant-numeric:tabular-nums;white-space:nowrap;}
        .dp-playoff-pulse-value {display:flex;flex-direction:column;gap:3px;align-items:center;}
        .dp-playoff-pulse-value small {font-size:10px;color:var(--dp-green);}
        .dp-playoff-pulse-value b {font-size:16px;color:var(--dp-green);}
        .dp-playoff-pulse-value strong {font-size:19px;color:var(--dp-ink);}
        .dp-pulse-arrow {color:var(--dp-green);font-size:17px;}
        .dp-playoff-pulse-delta {font-size:11px;color:var(--dp-green);text-align:right;min-width:35px;}
        .dp-playoff-pulse-comparison .dp-pulse-up {color:var(--dp-green);}
        .dp-playoff-pulse-comparison .dp-pulse-down {color:var(--dp-red);}
        .dp-playoff-pulse>p {font-size:11px;line-height:1.6;color:var(--dp-green);border-top:1px solid var(--dp-green-line);padding-top:13px;margin:19px 0 0;}
        @media(max-width:550px) {
          .dp-playoff-pulse {padding:15px 12px;}
          .dp-playoff-pulse-row {grid-template-columns:1fr 1fr;gap:7px 10px;padding:7px 0;border-bottom:1px solid var(--dp-green-line);}
          .dp-playoff-pulse-owner {grid-column:1;grid-row:1;}
          .dp-playoff-pulse-comparison {grid-column:2;grid-row:1;gap:5px;justify-content:flex-end;}
          .dp-playoff-pulse-value small {font-size:9px;}
          .dp-playoff-pulse-value b,.dp-playoff-pulse-value strong {font-size:16px;}
          .dp-playoff-pulse-delta {font-size:10px;min-width:26px;}
          .dp-playoff-pulse-track {grid-column:1 / -1;grid-row:2;}
          .dp-playoff-pulse-header {gap:5px;}
          .dp-live-record-card {padding:15px;}
        }

        .dp-live-player {
          display: grid;
          grid-template-columns:
            36px minmax(0, 1fr) 50px;
          align-items: center;
          gap: 6px;
          padding: 10px 0;
          border-bottom:
            1px solid var(--dp-line);
        }

        .dp-live-slot {
          color: var(--dp-gold);
          font-size: 10px;
          font-weight: 800;
        }

        .dp-live-player-name {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
        }

        .dp-live-player-name strong {
          color: var(--dp-ink);
          font-size: 11px;
          overflow-wrap: anywhere;
        }

        .dp-live-player-name small {
          color: var(--dp-muted);
          font-size: 10px;
        }

        .dp-live-player > b {
          color: var(--dp-ink);
          text-align: right;
          font-size: 12px;
        }

        @media(max-width:1100px) {
          .dp-divisions-grid {
            grid-template-columns: 1fr;
          }
        }

        @media(max-width:1000px) {
          .dp-recap-grid {
            grid-template-columns:
              repeat(2, minmax(0, 1fr));
          }
        }

        @media(max-width:850px) {
          .dp-matchup-grid {
            grid-template-columns: 1fr;
          }
        }

        @media(max-width:600px) {
          .dp-recap-results-grid {
            grid-template-columns: 1fr;
          }
        }

        @media(max-width:480px) {
          .dp-recap-grid {
            grid-template-columns: 1fr;
          }

          .dp-live-lineup,
          .dp-players-panel {
            padding: 10px;
          }

          .dp-live-player {
            grid-template-columns:
              28px minmax(0, 1fr) 43px;
            gap: 4px;
          }

          .dp-matchup-team a {
            font-size: 12px;
          }

          .dp-matchup-team strong {
            font-size: 23px;
          }
        }
        /* Home and live-score layout tuned for iPad-sized screens. */
        @media (min-width:700px) and (max-width:1199px) {
          .dp-recap-grid {
            grid-template-columns:repeat(2,minmax(0,1fr));
            gap:12px;
          }
          .dp-recap-stat {padding:16px;}
          .dp-live-record-grid {
            grid-template-columns:repeat(2,minmax(0,1fr));
            gap:12px;
          }
          .dp-live-record-card {padding:17px;}
          .dp-live-matchup-grid { gap:18px; }
          .dp-live-matchup-grid .dp-matchup-versus {
            padding:17px 13px;
          }
          .dp-matchup-top {padding:12px 15px;}
          .dp-matchup-expand-row {padding:12px 14px;}
          .dp-playoff-pulse-row {
            grid-template-columns:100px minmax(50px,1fr) minmax(200px,230px);
            gap:10px;
          }
          .dp-live-columns .dp-espn-team-title {
            padding:14px 13px;
          }
          .dp-live-columns .dp-espn-player {
            padding-top:11px;
            padding-bottom:11px;
          }
        }
        @media (min-width:701px) and (max-width:1050px) {
          .dp-live-columns {grid-template-columns:minmax(0,1fr);}
          .dp-live-columns > div + div {
            border-left:0;
            border-top:3px solid var(--dp-deep-line);
          }
          .dp-live-columns .dp-espn-columns,
          .dp-live-columns .dp-espn-player {
            grid-template-columns:37px minmax(0,1.3fr) minmax(105px,1fr) 70px;
            column-gap:10px;
          }
        }
        @media (min-width:700px) and (max-width:899px) {
          .dp-divisions-grid {grid-template-columns:minmax(0,1fr);}
          .dp-matchup-grid {grid-template-columns:minmax(0,1fr);}
          .dp-playoff-pulse-row {
            grid-template-columns:90px minmax(42px,1fr) minmax(165px,210px);
            gap:8px;
          }
        }
        @media (min-width:900px) and (max-width:1100px) {
          .dp-divisions-grid {grid-template-columns:minmax(0,1fr);}
        }
        @media (min-width:900px) and (max-width:1199px) {
          .dp-matchup-grid:not(.dp-live-matchup-grid) {grid-template-columns:repeat(2,minmax(0,1fr));}
        }

      `}</style>
    </main>
  );
}
