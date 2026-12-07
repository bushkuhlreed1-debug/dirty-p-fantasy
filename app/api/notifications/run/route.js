import { NextResponse } from "next/server";

import { supabaseAdmin } from "../../../../lib/supabaseAdmin";
import { sendPush } from "../../../../lib/push";
import { getLeagueData } from "../../../../lib/leagueData";
import { getMatchupIntel } from "../../../../lib/matchupIntel";
import { getEspnLiveScoreMap } from "../../../../lib/espnLiveScore";
import { readPushPreferences, notificationCategory, matchesPlayer } from "../../../../lib/pushPreferences";
import { buildRecordWatches, buildPlayoffPulse } from "../../../../lib/liveFeatures";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NFL_SCOREBOARD =
  "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

const NFL_SUMMARY =
  "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary";

// =====================================================
// GENERAL HELPERS
// =====================================================

function numberOrNull(value) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return null;
  }

  const result = Number(value);

  return Number.isFinite(result) ? result : null;
}

function num(value) {
  return numberOrNull(value) ?? 0;
}

function score(value) {
  const valueNumber = numberOrNull(value);

  return valueNumber === null
    ? null
    : valueNumber.toFixed(2);
}

function firstName(name = "") {
  return (
    String(name || "").trim().split(" ")[0] ||
    "Owner"
  );
}

function normalize(value = "") {
  return String(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function matchupKey(game) {
  const away = Number(game.away_owner_id);
  const home = Number(game.home_owner_id);

  return `${Math.min(away, home)}-${Math.max(away, home)}`;
}

function isFinal(game) {
  const winner = String(game?.winner || "")
    .toUpperCase();

  return (
    game?.completed === true ||
    game?.is_final === true ||
    String(game?.status || "").toUpperCase() ===
      "FINAL" ||
    ["HOME", "AWAY", "TIE"].includes(winner)
  );
}

// =====================================================
// SUPABASE NOTIFICATION STATE
//
// Used to prevent duplicate notifications.
// =====================================================

async function getState(stateKey) {
  const { data, error } = await supabaseAdmin
    .from("notification_state")
    .select("state_value")
    .eq("state_key", stateKey)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data?.state_value || null;
}

async function setState(stateKey, stateValue) {
  const { error } = await supabaseAdmin
    .from("notification_state")
    .upsert(
      {
        state_key: stateKey,
        state_value: stateValue,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "state_key",
      }
    );

  if (error) {
    throw error;
  }
}

// =====================================================
// PUSH SUBSCRIPTIONS
// =====================================================

async function loadSubscriptions() {
  const { data, error } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, owner_id, endpoint, p256dh, auth")
    .eq("enabled", true);

  if (error) {
    throw error;
  }

  const byOwner = new Map();

  const withPrefs = await Promise.all((data || []).map(async subscription => {
    try {
      return {...subscription, preferences:await readPushPreferences(subscription.endpoint)};
    } catch (error) {
      console.error("Unable to load per-device push preferences",error);
      // Fail closed rather than send unrequested notifications.
      return null;
    }
  }));

  for (const subscription of withPrefs.filter(Boolean)) {
    const ownerId = Number(subscription.owner_id);

    if (!ownerId) {
      continue;
    }

    if (!byOwner.has(ownerId)) {
      byOwner.set(ownerId, []);
    }

    byOwner.get(ownerId).push(subscription);
  }

  return byOwner;
}

async function pushToOwner(
  subscriptionsByOwner,
  ownerId,
  payload,
  playerName = null
) {
  const subscriptions =
    subscriptionsByOwner.get(Number(ownerId)) || [];

  let sent = 0;
  const category = payload.category || notificationCategory(payload);

  for (const subscription of subscriptions) {
    if (category && subscription.preferences?.[category] === false) continue;
    if (playerName && !matchesPlayer(subscription.preferences || {}, playerName)) continue;
    try {
      await sendPush(subscription, payload);
      sent++;
    } catch (error) {
      console.error(
        "Push notification failed:",
        error
      );

      if (
        error?.statusCode === 404 ||
        error?.statusCode === 410
      ) {
        await supabaseAdmin
          .from("push_subscriptions")
          .delete()
          .eq("id", subscription.id);
      }
    }
  }

  return sent;
}

// =====================================================
// ESPN HTTP
// =====================================================

async function getJson(url, options = {}) {
  const response = await fetch(url, {
    cache: "no-store",
    ...options,
  });

  if (!response.ok) {
    throw new Error(
      `ESPN request failed: ${response.status}`
    );
  }

  return response.json();
}

// =====================================================
// NFL EVENTS
// =====================================================

async function getNflEvents(season, week) {
  const url =
    `${NFL_SCOREBOARD}` +
    `?dates=${season}` +
    `&seasontype=2` +
    `&week=${week}` +
    `&limit=100`;

  const data = await getJson(url);

  return Array.isArray(data?.events)
    ? data.events
    : [];
}

function eventState(event) {
  return event?.status?.type?.state || "";
}

function eventDay(event) {
  if (!event?.date) {
    return "";
  }

  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      weekday: "long",
    }).format(new Date(event.date));
  } catch {
    return "";
  }
}

// =====================================================
// NFL GAME SUMMARY
// =====================================================

async function getNflSummary(event, season, week) {
  const cacheKey =
    `nfl-summary:${season}:${week}:${event.id}`;

  if (eventState(event) === "post") {
    const cached = await getState(cacheKey);

    if (cached?.summary) {
      return cached.summary;
    }
  }

  const data = await getJson(
    `${NFL_SUMMARY}?event=${event.id}`
  );

  const compact = {
    scoringPlays: Array.isArray(data?.scoringPlays)
      ? data.scoringPlays
      : [],

    boxscore: {
      players: Array.isArray(data?.boxscore?.players)
        ? data.boxscore.players
        : [],
    },
    drives: {
      previous: Array.isArray(data?.drives?.previous)
        ? data.drives.previous.map(d=>({plays:(d.plays || []).map(p=>({
          id:p.id, text:p.text, shortText:p.shortText, statYardage:p.statYardage, type:p.type,
        }))}))
        : [],
      current: data?.drives?.current?.plays ? {plays:data.drives.current.plays.map(p=>({
        id:p.id, text:p.text, shortText:p.shortText,statYardage:p.statYardage,type:p.type,
      }))} : null,
    },
  };

  if (eventState(event) === "post") {
    await setState(cacheKey, {
      summary: compact,
    });
  }

  return compact;
}

// =====================================================
// ESPN FANTASY POINTS PER PLAYER
// =====================================================

async function getFantasyPointsByTeam(season, week) {
  const leagueId =
    process.env.ESPN_LEAGUE_ID?.trim();

  const espnS2 =
    process.env.ESPN_S2?.trim();

  const espnSwid =
    process.env.ESPN_SWID?.trim();

  if (!leagueId) {
    return new Map();
  }

  const cookies = [];

  if (espnS2) {
    cookies.push(`espn_s2=${espnS2}`);
  }

  if (espnSwid) {
    cookies.push(`SWID=${espnSwid}`);
  }

  const url =
    "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/" +
    `seasons/${season}/segments/0/leagues/${leagueId}` +
    `?scoringPeriodId=${week}` +
    `&view=mRoster` +
    `&view=mTeam`;

  try {
    const data = await getJson(url, {
      headers: cookies.length
        ? {
            Cookie: cookies.join("; "),
          }
        : {},
    });

    const result = new Map();

    for (const team of data?.teams || []) {
      const playerMap = new Map();

      for (const entry of team?.roster?.entries || []) {
        const playerId = String(
          entry?.playerId ??
          entry?.playerPoolEntry?.id ??
          ""
        );

        if (!playerId) {
          continue;
        }

        const stats =
          entry?.playerPoolEntry?.player?.stats || [];

        const actualStat = stats.find(
          (stat) =>
            Number(stat?.scoringPeriodId) === week &&
            Number(stat?.statSourceId) === 0 &&
            (
              stat?.seasonId === undefined ||
              Number(stat.seasonId) === season
            )
        );

        const points = numberOrNull(
          actualStat?.appliedTotal ??
          entry?.playerPoolEntry?.appliedStatTotal
        );

        if (points !== null) {
          playerMap.set(playerId, points);
        }
      }

      result.set(Number(team.id), playerMap);
    }

    return result;
  } catch (error) {
    console.error(
      "Fantasy points lookup failed:",
      error
    );

    return new Map();
  }
}

// =====================================================
// LIVE FANTASY MATCHUP SCORES
//
// FIX:
//
// Do not use Supabase game.away_score or
// game.home_score for live notifications.
//
// Those values may be stale or missing.
//
// Use ESPN live team totals directly.
// =====================================================

async function getLiveFantasyScores(season, week) {
  try {
    return await getEspnLiveScoreMap(
      season,
      week
    );
  } catch (error) {
    console.error(
      "Unable to load live fantasy scores:",
      error
    );

    return new Map();
  }
}

// =====================================================
// FORMAT A FANTASY MATCHUP SCORE
//
// If either score is missing, omit the
// entire score line.
//
// A genuine 0.00 is allowed when ESPN
// explicitly reports it.
//
// We never convert missing values to zero.
// =====================================================

function formatLiveMatchupScore({
  awayId,
  homeId,
  ownerId,
  ownerMap,
  teamByOwner,
  liveScores,
}) {
  const awayTeam = teamByOwner.get(awayId);
  const homeTeam = teamByOwner.get(homeId);

  const awayEspnId = Number(
    awayTeam?.espnTeamId ??
    awayTeam?.espn_team_id ??
    awayTeam?.id ??
    0
  );

  const homeEspnId = Number(
    homeTeam?.espnTeamId ??
    homeTeam?.espn_team_id ??
    homeTeam?.id ??
    0
  );

  if (!awayEspnId || !homeEspnId) {
    return null;
  }

  const awayLive = liveScores.get(awayEspnId);
  const homeLive = liveScores.get(homeEspnId);

  if (!awayLive || !homeLive) {
    return null;
  }

  const awayScore = numberOrNull(
    awayLive.currentPoints
  );

  const homeScore = numberOrNull(
    homeLive.currentPoints
  );

  if (
    awayScore === null ||
    homeScore === null
  ) {
    return null;
  }

  const awayName = firstName(
    ownerMap.get(awayId)
  );

  const homeName = firstName(
    ownerMap.get(homeId)
  );

  // Show the receiving owner first.

  if (Number(ownerId) === Number(homeId)) {
    return (
      `${homeName} ${score(homeScore)} · ` +
      `${awayName} ${score(awayScore)}`
    );
  }

  return (
    `${awayName} ${score(awayScore)} · ` +
    `${homeName} ${score(homeScore)}`
  );
}

// =====================================================
// NFL TOUCHDOWN PLAYS
// =====================================================

function scoringPlaysFromSummary(summary, eventId) {
  const plays = Array.isArray(summary?.scoringPlays)
    ? summary.scoringPlays
    : [];

  return plays
    .filter((play) => {
      const type = String(
        play?.type?.text || ""
      ).toLowerCase();

      const text = String(
        play?.text ||
        play?.shortText ||
        ""
      ).toLowerCase();

      return (
        type.includes("touchdown") ||
        text.includes("touchdown")
      );
    })
    .map((play, index) => {
      const participants = Array.isArray(
        play?.participants
      )
        ? play.participants
        : [];

      const participantIds = participants
        .map((participant) =>
          String(
            participant?.athlete?.id ??
            participant?.id ??
            ""
          )
        )
        .filter(Boolean);

      return {
        key: `${eventId}:${play?.id || index}`,
        eventId,
        scoringTeamId: numberOrNull(play?.team?.id),

        text:
          play?.text ||
          play?.shortText ||
          "Touchdown",

        participantIds,
      };
    });
}

// =====================================================
// DETERMINE WHETHER A STARTER SCORED
// =====================================================

function starterMatchesPlay(starter, play) {
  const playerId = String(
    starter?.playerId ??
    starter?.id ??
    ""
  );

  if (
    playerId &&
    play.participantIds.includes(playerId)
  ) {
    return true;
  }

  const fullName = normalize(starter?.name);

  if (!fullName) {
    return false;
  }

  const playText = normalize(play.text);

  if (playText.includes(fullName)) {
    return true;
  }

  const pieces = String(starter?.name || "")
    .trim()
    .split(/\s+/);

  if (pieces.length < 2) {
    return false;
  }

  const lastName = normalize(
    pieces[pieces.length - 1]
  );

  return (
    lastName.length >= 4 &&
    playText.includes(lastName)
  );
}

// =====================================================
// PLAYER BOX SCORE MATCHING
// =====================================================

function athleteMatchesStarter(athlete, starter) {
  const athleteId = String(
    athlete?.id || ""
  );

  const starterId = String(
    starter?.playerId ??
    starter?.id ??
    ""
  );

  if (
    athleteId &&
    starterId &&
    athleteId === starterId
  ) {
    return true;
  }

  const athleteName = normalize(
    athlete?.displayName ||
    athlete?.fullName ||
    athlete?.shortName
  );

  const starterName = normalize(
    starter?.name
  );

  return Boolean(
    athleteName &&
    starterName &&
    (
      athleteName === starterName ||
      athleteName.includes(starterName) ||
      starterName.includes(athleteName)
    )
  );
}

// =====================================================
// EXTRACT PLAYER BOX SCORE STATS
// =====================================================

function extractPlayerBoxStats(summary, starter) {
  const result = {};

  for (
    const teamBlock of
    summary?.boxscore?.players || []
  ) {
    for (
      const category of
      teamBlock?.statistics || []
    ) {
      const categoryName = String(
        category?.name ||
        category?.displayName ||
        ""
      ).toLowerCase();

      const labels =
        category?.labels ||
        category?.names ||
        [];

      for (const row of category?.athletes || []) {
        if (
          !athleteMatchesStarter(
            row?.athlete || {},
            starter
          )
        ) {
          continue;
        }

        if (!result[categoryName]) {
          result[categoryName] = {};
        }

        const values = row?.stats || [];

        for (
          let index = 0;
          index < Math.max(
            labels.length,
            values.length
          );
          index++
        ) {
          const label =
            labels[index] ||
            `STAT${index}`;

          result[categoryName][label] =
            values[index];
        }
      }
    }
  }

  return result;
}

function findPlayerBoxStats(starter, summaries) {
  for (const summary of summaries) {
    const stats = extractPlayerBoxStats(
      summary,
      starter
    );

    if (Object.keys(stats).length) {
      return stats;
    }
  }

  return {};
}

// =====================================================
// FORMAT PLAYER STAT LINE
// =====================================================

function normalizeStatKey(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function getStat(category, aliases) {
  const wanted = aliases.map(normalizeStatKey);

  for (
    const [key, value] of
    Object.entries(category || {})
  ) {
    if (
      wanted.includes(normalizeStatKey(key))
    ) {
      return value;
    }
  }

  return null;
}

function findCategory(stats, part) {
  const name = Object.keys(stats || {})
    .find((key) => key.includes(part));

  return name ? stats[name] : {};
}

function addStat(parts, value, label, positiveOnly = false) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return;
  }

  if (
    positiveOnly &&
    num(value) <= 0
  ) {
    return;
  }

  parts.push(`${value} ${label}`);
}

function buildPlayerStatLine(starter, boxStats) {
  const position = String(
    starter?.position || ""
  ).toUpperCase();

  const passing = findCategory(boxStats, "pass");
  const rushing = findCategory(boxStats, "rush");
  const receiving = findCategory(boxStats, "receiv");
  const fumbles = findCategory(boxStats, "fum");
  const kicking = findCategory(boxStats, "kick");

  const passYds = getStat(passing, ["YDS"]);
  const passTd = getStat(passing, ["TD"]);
  const interceptions = getStat(passing, ["INT"]);
  const compAtt = getStat(passing, [
    "C/ATT",
    "CMP/ATT",
    "COMP/ATT",
  ]);

  const carries = getStat(rushing, [
    "CAR",
    "ATT",
  ]);

  const rushYds = getStat(rushing, ["YDS"]);
  const rushTd = getStat(rushing, ["TD"]);

  const receptions = getStat(receiving, [
    "REC",
  ]);

  const recYds = getStat(receiving, ["YDS"]);

  const targets = getStat(receiving, [
    "TGTS",
    "TGT",
  ]);

  const recTd = getStat(receiving, ["TD"]);

  const parts = [];

  if (position === "QB") {
    addStat(parts, compAtt, "CMP/ATT");
    addStat(parts, passYds, "PASS YDS");
    addStat(parts, passTd, "PASS TD", true);
    addStat(parts, interceptions, "INT", true);
    addStat(parts, carries, "CAR", true);

    if (num(carries) > 0) {
      addStat(parts, rushYds, "RUSH YDS");
    }

    addStat(parts, rushTd, "RUSH TD", true);
  } else if (position === "RB") {
    addStat(parts, carries, "CAR");
    addStat(parts, rushYds, "RUSH YDS");
    addStat(parts, rushTd, "RUSH TD", true);
    addStat(parts, receptions, "REC");
    addStat(parts, recYds, "REC YDS");
    addStat(parts, targets, "TGTS");
    addStat(parts, recTd, "REC TD", true);
  } else if (
    position === "WR" ||
    position === "TE"
  ) {
    addStat(parts, receptions, "REC");
    addStat(parts, recYds, "REC YDS");
    addStat(parts, targets, "TGTS");
    addStat(parts, recTd, "REC TD", true);

    if (num(carries) > 0) {
      addStat(parts, carries, "CAR");
      addStat(parts, rushYds, "RUSH YDS");
    }

    addStat(parts, rushTd, "RUSH TD", true);
  } else if (position === "K") {
    addStat(
      parts,
      getStat(kicking, [
        "FG",
        "FGM/A",
        "FGM/FGA",
      ]),
      "FG"
    );

    addStat(
      parts,
      getStat(kicking, [
        "XP",
        "XPM/A",
        "XPM/XPA",
      ]),
      "XP"
    );

    addStat(
      parts,
      getStat(kicking, [
        "LONG",
        "LNG",
      ]),
      "LONG"
    );
  } else {
    addStat(parts, carries, "CAR", true);
    addStat(parts, rushYds, "RUSH YDS", true);
    addStat(parts, rushTd, "RUSH TD", true);
    addStat(parts, receptions, "REC", true);
    addStat(parts, recYds, "REC YDS", true);
    addStat(parts, recTd, "REC TD", true);
  }

  const fumblesLost = getStat(fumbles, [
    "LOST",
    "FUMLOST",
    "FUMBLESLOST",
  ]);

  addStat(
    parts,
    fumblesLost,
    "FUM LOST",
    true
  );

  return parts.join(" · ");
}

// =====================================================
// MAIN NOTIFICATION RUNNER
// =====================================================


 // Determine actual berth guarantees without using ESPN's playoff badge or projected odds.
 // Dirty P uses two division winners and two wild cards.
 function clinchedOwners(league) {
   const teams=league.currentTeams||[], end=Number(league.regularSeasonMatchupCount), slots=Number(league.playoffTeamCount);
   if(!end||slots!==4||teams.length<=slots||league.unmatchedEspnOwners?.length)return [];
   const ids=teams.map((_,i)=>i), index=new Map(teams.map((t,i)=>[Number(t.owner_id),i])), divisions=new Map();
   if(index.size!==teams.length||index.has(0)||index.has(NaN))return [];
   for(const i of ids){
     const d=teams[i].division_id;
     if(d==null||d==="")return [];
     const k=String(d);if(!divisions.has(k))divisions.set(k,[]);divisions.get(k).push(i);
   }
   if(divisions.size!==2)return [];
   const groups=[...divisions.values()], rows=ids.map(()=>({record:0,pf:0})), seen=ids.map(()=>new Set()), pending=[];
   const schedule=[...new Map((league.currentSeasonMatchups||[]).filter(g=>!g.is_playoff&&!g.is_consolation&&!g.is_championship&&!g.is_third_place&&Number(g.matchup_period)>0&&Number(g.matchup_period)<=end&&index.has(Number(g.home_owner_id))&&index.has(Number(g.away_owner_id))&&Number(g.home_owner_id)!==Number(g.away_owner_id)).map(g=>[[Number(g.matchup_period),...[Number(g.home_owner_id),Number(g.away_owner_id)].sort((a,b)=>a-b)].join(":"),g])).values()];
   for(const g of schedule){
     const h=index.get(Number(g.home_owner_id)),a=index.get(Number(g.away_owner_id)),w=Number(g.matchup_period);
     if(seen[h].has(w)||seen[a].has(w))return [];
     seen[h].add(w);seen[a].add(w);
     if(!isFinal(g)){pending.push({h,a});continue;}
     const hs=numberOrNull(g.home_score),as=numberOrNull(g.away_score),winner=String(g.winner||"").toUpperCase();
     if(hs===null||as===null||!["HOME","AWAY","TIE"].includes(winner))return [];
     rows[h].pf+=hs;rows[a].pf+=as;
     rows[h].record+=winner==="HOME"?1:winner==="TIE"?.5:0;
     rows[a].record+=winner==="AWAY"?1:winner==="TIE"?.5:0;
   }
   if(seen.some(s=>s.size!==end))return [];
   const pfRule=!pending.length&&/TOTAL_POINTS|POINTS_FOR|POINTS_SCORED/.test(String(league.playoffSeedingRule||"").toUpperCase());
   const compare=(a,b)=>rows[a].record-rows[b].record||(pfRule?Math.round(rows[a].pf*100)-Math.round(rows[b].pf*100):0);
   const guaranteed=new Set(ids);
   function check(){
     const leaders=groups.map(group=>group.filter(i=>group.every(j=>compare(i,j)>=0)));
     // Consider every possible division winner, then assume any unresolved
     // wild-card tiebreak can go against the target.
     for(const a of leaders[0])for(const b of leaders[1]){
       for(const i of [...guaranteed]){
         if(i===a||i===b)continue;
         if(ids.filter(j=>j!==i&&j!==a&&j!==b&&compare(j,i)>=0).length>=slots-2)guaranteed.delete(i);
       }
     }
   }
   if(pending.length<=9){
     function visit(k){
       if(!guaranteed.size)return;
       if(k===pending.length){check();return;}
       const {h,a}=pending[k];
       for(const x of [0,.5,1]){
         rows[h].record+=x;rows[a].record+=1-x;visit(k+1);rows[h].record-=x;rows[a].record-=1-x;
       }
     }
     visit(0);
   }else{
     // Safe early-season bound; never call an unresolved tie a clinch.
     const left=ids.map(()=>0);for(const g of pending){left[g.h]++;left[g.a]++;}
     for(const i of ids){
       const group=groups.find(g=>g.includes(i));
       const winsDivision=group.every(j=>j===i||rows[i].record>rows[j].record+left[j]);
       const guaranteedWild=ids.filter(j=>j!==i&&rows[j].record+left[j]>=rows[i].record).length<slots-2;
       if(!winsDivision&&!guaranteedWild)guaranteed.delete(i);
     }
   }
   // Once the real semifinal bracket exists it is authoritative, including
   // leagues with a non-PF or unavailable tiebreak rule.
   const bracket=new Set();
   if(!pending.length&&Number(league.currentWeek)>end){
     for(const g of league.currentSeasonMatchups||[]){
       if(Number(g.matchup_period)===end+1&&g.is_playoff&&!g.is_consolation&&!g.is_third_place&&index.has(Number(g.home_owner_id))&&index.has(Number(g.away_owner_id))&&Number(g.home_owner_id)!==Number(g.away_owner_id)){
         bracket.add(index.get(Number(g.home_owner_id)));bracket.add(index.get(Number(g.away_owner_id)));
       }
     }
   }
   const official=bracket.size===slots;
   return [...(official?bracket:guaranteed)].map(i=>({ownerId:Number(teams[i].owner_id),name:teams[i].owner_name||(league.owners||[]).find(o=>Number(o.id)===Number(teams[i].owner_id))?.name||"Owner",basis:official?"official bracket":pending.length?"mathematically guaranteed":"final regular-season results"}));
 }

async function runNotifications() {
  const league = await getLeagueData();

  const season = Number(
    league.currentSeason
  );

  const week = Number(
    league.currentWeek
  );

  const owners = league.owners || [];
  const teams = league.currentTeams || [];

  const matchups = (
    league.currentSeasonMatchups || []
  ).filter(
    (game) =>
      Number(game.matchup_period) === week
  );



  const ownerMap = new Map(
    owners.map((owner) => [
      Number(owner.id),
      owner.name,
    ])
  );

  const teamByOwner = new Map();

  for (const team of teams) {
    const ownerId = Number(
      team.owner_id ??
      team.ownerId ??
      0
    );

    if (ownerId) {
      teamByOwner.set(ownerId, team);
    }
  }

  const subscriptions =
    await loadSubscriptions();

  let pushesSent = 0;

  // League-wide playoff berth alerts, once per qualifying owner and device per season.
  try{
    for(const clinched of clinchedOwners(league)){
      for(const devices of subscriptions.values())for(const device of devices){
        if(device.preferences?.playoffClinch===false)continue;
        const key="playoff-clinch:"+season+":"+clinched.ownerId+":"+device.id;
        const {error:claimError}=await supabaseAdmin.from("notification_state").insert({state_key:key,state_value:{sent:true,basis:clinched.basis},updated_at:new Date().toISOString()});
        if(claimError?.code==="23505")continue;
        if(claimError)throw claimError;
        try{
          await sendPush(device,{category:"playoffClinch",title:"🏆 PLAYOFF BERTH CLINCHED",body:clinched.name+" has secured a Dirty P playoff spot. "+(clinched.basis==="mathematically guaranteed"?"No remaining outcome can knock them out.":clinched.basis==="official bracket"?"The playoff bracket confirms it.":"Confirmed by final regular-season results."),tag:"playoff-clinch:"+season+":"+clinched.ownerId,url:"/playoff-scenarios"});
          pushesSent++;
        }catch(error){
          await supabaseAdmin.from("notification_state").delete().eq("state_key",key);
          if(error?.statusCode===404||error?.statusCode===410)await supabaseAdmin.from("push_subscriptions").delete().eq("id",device.id);
          console.error("Playoff clinch push failed",error);
        }
      }
    }
  }catch(error){console.error("Playoff clinch check failed",error);}
  if(!matchups.length)return {ok:true,season,week,matchups:0,pushesSent};


  // ===================================================
  // MATCHUP INTEL
  // ===================================================

  let intel = null;

  try {
    intel = await getMatchupIntel(week);
  } catch (error) {
    console.error(
      "Matchup intel error:",
      error
    );
  }

  function ownerIntel(ownerId) {
    const team = teamByOwner.get(
      Number(ownerId)
    );

    if (!team || !intel) {
      return null;
    }

    const espnTeamId = Number(
      team.espnTeamId ??
      team.espn_team_id ??
      team.id ??
      0
    );

    return (
      intel?.teamMap?.get(espnTeamId) ||
      null
    );
  }

  function espnTeamIdForOwner(ownerId) {
    const team = teamByOwner.get(
      Number(ownerId)
    );

    return Number(
      team?.espnTeamId ??
      team?.espn_team_id ??
      team?.id ??
      0
    );
  }

  function matchupScore(game, ownerId) {
    return formatLiveMatchupScore({
      awayId: Number(game.away_owner_id),
      homeId: Number(game.home_owner_id),
      ownerId,
      ownerMap,
      teamByOwner,
      liveScores,
    });
  }

  // ===================================================
  // LOAD LIVE ESPN FANTASY SCORES
  //
  // FIX: This is our source for live scores.
  // ===================================================

  const liveScores = await getLiveFantasyScores(
    season,
    week
  );

  // ===================================================
  // LOAD NFL EVENTS
  // ===================================================

  const nflEvents = await getNflEvents(
    season,
    week
  );

  // Keep the latest observed projection before the first NFL kickoff.
  if (nflEvents.length && nflEvents.every(event =>
    eventState(event) === "pre" && Date.parse(event.date) > Date.now()
  )) {
    for (const game of matchups) {
      if (isFinal(game)) continue;
      const awayId = Number(game.away_owner_id);
      const homeId = Number(game.home_owner_id);
      const away = numberOrNull(ownerIntel(awayId)?.projectedPoints);
      const home = numberOrNull(ownerIntel(homeId)?.projectedPoints);
      if (!(away > 0 && home > 0)) continue;

      const key = `pregame:${season}:${week}:${matchupKey(game)}`;
      const saved = await getState(key);
      if (saved?.[awayId] !== away || saved?.[homeId] !== home) {
        await setState(key, { [awayId]: away, [homeId]: home });
      }
    }
  }

  const summaries = [];
  const summaryByEvent = new Map();

  for (const event of nflEvents) {
    if (eventState(event) === "pre") {
      continue;
    }

    try {
      const summary = await getNflSummary(
        event,
        season,
        week
      );

      summaries.push(summary);

      summaryByEvent.set(
        String(event.id),
        summary
      );
    } catch (error) {
      console.error(
        "NFL summary error:",
        event.id,
        error
      );
    }
  }

  const fantasyPoints = await getFantasyPointsByTeam(
    season,
    week
  );

  // ===================================================
  // CUSTOM PLAYER ALERTS: receptions, milestones, and
  // big plays. Each category uses persistent baselines
  // to avoid replaying events from before activation.
  // ===================================================

  // Group simultaneous QB/RB/WR alerts per player and owner, then filter each part
  // by the receiving device's preferences before sending a single push.
  const groupedSkillAlerts = new Map();
  const skillGameTotals = new Map();
  function queueSkillAlert(ownerId, name, payload) {
    const key = ownerId + ":" + normalize(name);
    if (!groupedSkillAlerts.has(key)) groupedSkillAlerts.set(key, {ownerId,name,parts:[]});
    groupedSkillAlerts.get(key).parts.push(payload);
  }
  // RB/WR/QB remain eligible regardless of lineup slot. Also include other
  // skill-position players used in an ESPN flex slot (e.g. a tight end).
  function yardageRole(player) {
    const pos=String(player?.position || "").toUpperCase();
    if (["QB","RB","WR"].includes(pos)) return pos;
    const slot=Number(player?.lineupSlotId ?? player?.slotId ?? -1);
    if (["TE","FLEX","RB/WR","WR/TE","OP"].includes(pos) &&
        [3,5,7,22,23,24].includes(slot)) return "FLEX";
    return null;
  }
  async function skillAlert(ownerId, starter, payload) {
    if (yardageRole(starter)) {
      queueSkillAlert(ownerId, starter.name, payload);
      return 0;
    }
    return pushToOwner(subscriptions,ownerId,payload,starter.name);
  }

  const allPlays = [];
  for (const event of nflEvents) {
    if (eventState(event)==="pre") continue;
    const summary=summaryByEvent.get(String(event.id));
    if (!summary) continue;
    const drives=[
      ...(summary.drives?.previous || []),
      ...(summary.drives?.current ? [summary.drives.current] : [])
    ];
    for (const drive of drives) {
      for(const play of drive?.plays || []) {
        const text=String(play.text || play.shortText || "");
        const yards=numberOrNull(play.statYardage);
        const kind=String(play.type?.text || "").toLowerCase();
        if(yards===null || yards<20 || !/pass|rush|run|scrambl/i.test(kind+" "+text))continue;
        allPlays.push({
          key:String(event.id)+":"+String(play.id||normalize(text)).slice(0,130),
          text,yards
        });
      }
    }
  }
  const bigSeenKey="custom-big-play:"+season+":"+week;
  const bigBaseline=await getState(bigSeenKey);
  const previousBig=new Set(bigBaseline?.seen || []);
  const currentBig=new Set(allPlays.map(p=>p.key));

  for (const game of matchups) {
    for (const ownerId of [Number(game.away_owner_id),Number(game.home_owner_id)]) {
      const starters=ownerIntel(ownerId)?.starters || [];
      const teamPoints=fantasyPoints.get(espnTeamIdForOwner(ownerId)) || new Map();
      for(const starter of starters) {
        const name=starter?.name;
        if(!name)continue;
        const playerId=String(starter?.playerId || starter?.id || normalize(name));
        const box=findPlayerBoxStats(starter,summaries);

        const recStat=getStat(findCategory(box,"receiv"),["REC","RECEPTIONS"]);
        const receptions=numberOrNull(recStat);
        const positionForTotals=yardageRole(starter);
        if (positionForTotals==="QB") {
          const passingBox=findCategory(box,"pass");
          const rushingBox=findCategory(box,"rush");
          const passing=numberOrNull(getStat(passingBox,["YDS","YARDS"]));
          const rushing=numberOrNull(getStat(rushingBox,["YDS","YARDS"]));
          const passTD=numberOrNull(getStat(passingBox,["TD","TDS","TOUCHDOWNS"]));
          const rushTD=numberOrNull(getStat(rushingBox,["TD","TDS","TOUCHDOWNS"]));
          const totals=[];
          if(passing!==null) totals.push(passing+" PASS YDS");
          if(rushing!==null) totals.push(rushing+" RUSH YDS");
          if(passTD!==null) totals.push(passTD+" PASS TD");
          if(rushTD!==null) totals.push(rushTD+" RUSH TD");
          if(totals.length) skillGameTotals.set(ownerId+":"+normalize(name),totals.join(" · "));
        } else if (["RB","WR","FLEX"].includes(positionForTotals)) {
          const rushing=numberOrNull(getStat(findCategory(box,"rush"),["YDS","YARDS"]));
          const receiving=numberOrNull(getStat(findCategory(box,"receiv"),["YDS","YARDS"]));
          const totals=[];
          if (receptions!==null) totals.push(receptions+" REC");
          if (receiving!==null) totals.push(receiving+" REC YDS");
          if (rushing!==null) totals.push(rushing+" RUSH YDS");
          if (receiving!==null && rushing!==null) totals.push((receiving+rushing)+" TOTAL YDS");
          if (totals.length) skillGameTotals.set(ownerId+":"+normalize(name),totals.join(" · "));
        }
        if(receptions!==null) {
          const key="custom-rec:"+season+":"+week+":"+ownerId+":"+playerId;
          const old=await getState(key);
          if(old && receptions>num(old.count)){
            const delta=receptions-num(old.count);
            pushesSent+=await skillAlert(ownerId,starter,{
              category:"receptions",
              title:"🏈 RECEPTION — "+name,
              body:delta===1 ?
                name+" caught a pass · "+receptions+" total receptions" :
                name+" added "+delta+" catches · "+receptions+" total receptions",
              tag:key+":"+receptions,url:"/"
            });
          }
          if(!old || receptions!==num(old.count))await setState(key,{count:receptions});
        }

        // RB/WR/flex: 10-yard rushing and receiving milestones; QB: 50-yard passing and rushing milestones.
        // Keep a high-water mark so negative plays/stat corrections do not repeat alerts.
        const yardagePosition = yardageRole(starter);
        if (yardagePosition) {
          const nflEvent = nflEvents.find(event =>
            (event.competitions?.[0]?.competitors || []).some(competitor =>
              Number(competitor.team?.id) === Number(starter.proTeamId)
            )
          );
          const playerSummary = nflEvent && summaryByEvent.get(String(nflEvent.id));
          const pregame = nflEvent && eventState(nflEvent) === "pre";
          const liveBox = playerSummary && (playerSummary.boxscore?.players || []).length > 0;
          const key = "custom-"+yardagePosition.toLowerCase()+"-yards:"+season+":"+week+":"+ownerId+":"+playerId;
          const old = await getState(key);
          const next = {...(old || {})};
          const yardageStep = yardagePosition === "QB" ? 50 : 10;
          // Migrate stored QB 10-yard bucket counts exactly once without replaying
          // old milestones or suppressing new 50-yard milestones.
          if (yardagePosition === "QB" && next.yardageStep !== 50) {
            for (const kind of ["pass", "rush"]) {
              const previous = numberOrNull(next[kind]);
              if (previous !== null) next[kind] = Math.floor(previous / 5);
            }
            next.yardageStep = 50;
          }
          const yardageStats = yardagePosition === "QB" ? [
            ["pass", "pass", "PASSING"],
            ["rush", "rush", "RUSHING"]
          ] : [
            ["rush", "rush", "RUSHING"],
            ["rec", "receiv", "RECEIVING"]
          ];
          for (const [kind, category, label] of yardageStats) {
            const yards = numberOrNull(getStat(findCategory(box, category), ["YDS", "YARDS"]));
            // Seed zero before kickoff or when the active game's box score has
            // not yet recorded this stat. On a first mid-game observation,
            // send one current milestone, never a backlog of past thresholds.
            if (yards === null && !pregame && !liveBox) continue;
            if (yards === null && next[kind] !== undefined) continue;
            const level = Math.max(0, Math.floor((yards ?? 0) / yardageStep));
            const previous = numberOrNull(next[kind]);
            const gameState = nflEvent ? eventState(nflEvent) : starter.nflGameState;
            const crossed = previous !== null ? level > previous : gameState === "in" && level > 0;
            if (crossed) {
              pushesSent += await skillAlert(ownerId, starter, {
                category: yardagePosition === "RB" ? "rbYardage" : yardagePosition === "QB" ? "qbYardage" : "wrYardage",
                title: "🏈 " + label + " YARDS — " + name,
                body: label[0] + label.slice(1).toLowerCase() + ": " + yards + " total yards",
                tag: key + ":" + kind + ":" + (yardageStep === 50 ? "50yd:" : "") + level,
                url: "/"
              });
            }
            next[kind] = Math.max(previous ?? 0, level);
          }
          if (Object.keys(next).length && JSON.stringify(next) !== JSON.stringify(old)) {
            await setState(key, next);
          }
        }

        const actual=teamPoints.has(playerId) ?
          numberOrNull(teamPoints.get(playerId)) :
          numberOrNull(liveScores.get(espnTeamIdForOwner(ownerId))?.startingLineup?.find(p=>String(p.playerId || p.id)===playerId)?.actualPoints);
        if(actual!==null){
          const key="custom-points:"+season+":"+week+":"+ownerId+":"+playerId;
          const old=await getState(key);
          const crossed=[10,20,30].filter(level=>actual>=level && old && num(old.points)<level);
          for(const level of crossed) {
            pushesSent+=await skillAlert(ownerId,starter,{
              category:"milestones",title:"⭐ POINT MILESTONE — "+name,
              body:name+" reached "+level+" fantasy points (now "+actual.toFixed(1)+").",
              tag:key+":"+level,url:"/"
            });
          }
          if(!old || actual!==num(old.points))await setState(key,{points:actual});
        }

        if (bigBaseline) for(const play of allPlays) {
          if(previousBig.has(play.key))continue;
          if(!starterMatchesPlay(starter,{
            participantIds:[],text:play.text
          }))continue;
          // Do not misattribute QB pass yardage to the passer.
          if(String(starter.position||"").toUpperCase()==="QB" &&
             /pass/i.test(play.text) && !/scrambl/i.test(play.text))continue;
          pushesSent+=await skillAlert(ownerId,starter,{
            category:"bigPlays",title:"💥 BIG PLAY — "+name,
            body:play.text,tag:"custom-big:"+play.key+":"+ownerId,url:"/"
          });
        }
      }
    }
  }

  await setState(bigSeenKey,{seen:[...currentBig].slice(-1000)});

  // Record notifications are targeted to the owner's own record watch;
  // send one approach alert and, if reached, a separate new-record alert.
  for(const watch of buildRecordWatches(league,week,liveScores)){
    if(!watch.ownerId)continue;
    const phase=watch.surpassed?"broken":"approaching";
    const key="custom-record:"+season+":"+week+":"+watch.kind+":"+watch.ownerId+":"+phase;
    if(await getState(key))continue;
    pushesSent+=await pushToOwner(subscriptions,watch.ownerId,{
      category:"recordWatch",title:watch.surpassed?"🏆 RECORD WATCH — NEW MARK":"🔥 RECORD WATCH",
      body:watch.title+". "+watch.current.toFixed(1)+" / "+watch.record.toFixed(1)+" points.",
      tag:key,url:"/"
    });
    await setState(key,{sent:true});
  }

  const pulse=buildPlayoffPulse(league,week,liveScores,Boolean(intel?.weekStarted));
  if(pulse) for(const owner of pulse.movers){
    if(Math.abs(owner.change)<10)continue;
    const direction=owner.change>0?"rise":"fall";
    const step=Math.floor(Math.abs(owner.change)/10)*10;
    const key="custom-playoff:"+season+":"+week+":"+owner.ownerId+":"+direction+":"+step;
    if(await getState(key))continue;
    pushesSent+=await pushToOwner(subscriptions,owner.ownerId,{
      category:"playoffPulse",title:"📈 PLAYOFF PULSE",
      body:owner.name+": "+owner.before+"% benchmark → "+owner.after+"% live estimate ("+
        (owner.change>0?"+":"")+owner.change+" percentage points).",
      tag:key,url:"/"
    });
    await setState(key,{sent:true});
  }

  // ===================================================
  // MATCHUP START NOTIFICATIONS
  // ===================================================

  for (const game of matchups) {
    const awayId = Number(
      game.away_owner_id
    );

    const homeId = Number(
      game.home_owner_id
    );

    const awayName =
      ownerMap.get(awayId) || "Away";

    const homeName =
      ownerMap.get(homeId) || "Home";

    const starters = [
      ...(ownerIntel(awayId)?.starters || []),
      ...(ownerIntel(homeId)?.starters || []),
    ];

    const started = starters.some(
      (player) =>
        player?.nflGameState === "in" ||
        player?.nflGameState === "post"
    );

    if (!started) {
      continue;
    }

    const key =
      `start:${season}:${week}:${matchupKey(game)}`;

    if (await getState(key)) {
      continue;
    }

    const awayScoreText = matchupScore(
      game,
      awayId
    );

    const homeScoreText = matchupScore(
      game,
      homeId
    );

    const awayBody =
      `Your Week ${week} matchup vs ` +
      `${firstName(homeName)} is underway.` +
      (awayScoreText
        ? ` ${awayScoreText}`
        : "");

    const homeBody =
      `Your Week ${week} matchup vs ` +
      `${firstName(awayName)} is underway.` +
      (homeScoreText
        ? ` ${homeScoreText}`
        : "");

    pushesSent += await pushToOwner(
      subscriptions,
      awayId,
      {
        title: "🏈 MATCHUP START",
        body: awayBody,
        tag: key,
        url: "/",
      }
    );

    pushesSent += await pushToOwner(
      subscriptions,
      homeId,
      {
        title: "🏈 MATCHUP START",
        body: homeBody,
        tag: key,
        url: "/",
      }
    );

    await setState(key, {
      sent: true,
    });
  }

  // ===================================================
  // TOUCHDOWN NOTIFICATIONS
  //
  // FIX:
  //
  // Previously used game.away_score and
  // game.home_score.
  //
  // Now uses live ESPN fantasy totals.
  //
  // If scores are unavailable, the touchdown
  // alert still sends without a fake score.
  // ===================================================

  const touchdownPlays = [];

  for (const event of nflEvents) {
    const summary = summaryByEvent.get(
      String(event.id)
    );

    if (!summary) {
      continue;
    }

    touchdownPlays.push(
      ...scoringPlaysFromSummary(
        summary,
        event.id
      )
    );
  }

  const tdStateKey =
    `td-seen:${season}:${week}`;

  const oldTdState = await getState(
    tdStateKey
  );

  const currentKeys = touchdownPlays.map(
    (play) => play.key
  );

  if (!oldTdState) {
    // First run establishes a baseline.
    // Prevents old touchdowns being sent
    // immediately after deploying.

    await setState(tdStateKey, {
      seen: currentKeys,
    });
  } else {
    const seen = new Set(
      oldTdState.seen || []
    );

    const newPlays = touchdownPlays.filter(
      (play) => !seen.has(play.key)
    );

    for (const play of newPlays) {
      for (const game of matchups) {
        const awayId = Number(
          game.away_owner_id
        );

        const homeId = Number(
          game.home_owner_id
        );

        for (const ownerId of [
          awayId,
          homeId,
        ]) {
          const starters =
            ownerIntel(ownerId)?.starters || [];

          const matched = starters.filter(
            (starter) =>
              // Passing and rushing TDs count for QBs, not an opponent's defensive TD.
              (String(starter.position || "").toUpperCase() !== "QB" ||
                !play.scoringTeamId || !Number(starter.proTeamId) ||
                Number(starter.proTeamId) === play.scoringTeamId) &&
              starterMatchesPlay(
                starter,
                play
              )
          );

          if (!matched.length) {
            continue;
          }

          const grouped = matched.filter(player => yardageRole(player));
          const ungrouped = matched.filter(player => !grouped.includes(player));
          const names = [...new Set(ungrouped.map(player => player.name))];

          const scoreText = matchupScore(
            game,
            ownerId
          );

          // Include the scoring play.
          // Do not substitute stale 0-0 scores.

          const body = [
            play.text,
            scoreText,
          ]
            .filter(Boolean)
            .join("\n");

          for (const player of grouped) {
            queueSkillAlert(ownerId,player.name,{
              category:"touchdowns",title:`🔥 TOUCHDOWN — ${player.name}`,
              body,tag:`td:${play.key}:${ownerId}:${normalize(player.name)}`,url:"/"
            });
          }
          if (names.length) pushesSent += await pushToOwner(
            subscriptions,
            ownerId,
            {
              title:
                `🔥 TOUCHDOWN — ${names.join(" + ")}`,

              body,

              tag:
                `td:${play.key}:${ownerId}`,

              url: "/",
            },
            names
          );
        }
      }

      seen.add(play.key);
    }

    await setState(tdStateKey, {
      seen: [...seen].slice(-250),
    });
  }

  // Deliver one QB/RB/WR notification per player for changes observed in this poll.
  // Filter individual alert parts before composing, so disabled categories stay disabled.
  for (const {ownerId,name,parts} of groupedSkillAlerts.values()) {
    for (const subscription of subscriptions.get(Number(ownerId)) || []) {
      const prefs = subscription.preferences || {};
      if (!matchesPlayer(prefs,name)) continue;
      const enabled = parts.filter(part => prefs[part.category] !== false);
      if (!enabled.length) continue;
      const priority = ["touchdowns","receptions","qbYardage","rbYardage","wrYardage","bigPlays","milestones"];
      const ordered = [...enabled].sort((a,b)=>priority.indexOf(a.category)-priority.indexOf(b.category));
      const primary = ordered[0];
      const totals=skillGameTotals.get(ownerId+":"+normalize(name));
      // A single game-total line replaces repetitive threshold/catch messages.
      // Keep the scoring play and any other enabled alert details.
      const details=totals?ordered.filter(part=>part.category!=="receptions"):ordered;
      const lines = [...new Set(details.flatMap(part=>String(part.body || "").split("\n")).filter(Boolean))];
      if(totals) lines.push("Game totals: "+totals);
      const tag = primary.tag + ":combined";
      pushesSent += await pushToOwner(new Map([[Number(ownerId),[subscription]]]),ownerId,{
        category:primary.category,
        title:primary.title,
        body:lines.join("\n"),
        tag,url:"/"
      },name);
    }
  }

  // ===================================================
  // PLAYER FINAL NOTIFICATIONS
  // ===================================================

  const playerBaselineKey =
    `player-final-baseline:${season}:${week}`;

  const playerBaseline = await getState(
    playerBaselineKey
  );

  if (!playerBaseline) {
    // Establish baseline for players who
    // were already final before deployment.

    for (const game of matchups) {
      for (const ownerId of [
        Number(game.away_owner_id),
        Number(game.home_owner_id),
      ]) {
        const starters =
          ownerIntel(ownerId)?.starters || [];

        for (const player of starters) {
          if (
            player?.nflGameState !== "post"
          ) {
            continue;
          }

          const playerId = String(
            player?.playerId ||
            player?.id ||
            normalize(player?.name)
          );

          if (!playerId) {
            continue;
          }

          await setState(
            `player-final:${season}:${week}:${ownerId}:${playerId}`,
            {
              baseline: true,
            }
          );
        }
      }
    }

    await setState(playerBaselineKey, {
      initialized: true,
    });
  } else {
    for (const game of matchups) {
      for (const ownerId of [
        Number(game.away_owner_id),
        Number(game.home_owner_id),
      ]) {
        const starters =
          ownerIntel(ownerId)?.starters || [];

        const fantasyTeamId =
          espnTeamIdForOwner(ownerId);

        const teamPoints =
          fantasyPoints.get(fantasyTeamId) ||
          new Map();

        for (const player of starters) {
          if (
            player?.nflGameState !== "post"
          ) {
            continue;
          }

          const playerId = String(
            player?.playerId ||
            player?.id ||
            normalize(player?.name)
          );

          if (!playerId) {
            continue;
          }

          const stateKey =
            `player-final:${season}:${week}:${ownerId}:${playerId}`;

          if (await getState(stateKey)) {
            continue;
          }

          const actualPoints = teamPoints.has(
            playerId
          )
            ? teamPoints.get(playerId)
            : null;

          const projection = numberOrNull(
            player?.projection
          );

          const boxStats = findPlayerBoxStats(
            player,
            summaries
          );

          const statLine = buildPlayerStatLine(
            player,
            boxStats
          );

          let body =
            player?.name ||
            "Your starter";

          if (actualPoints !== null) {
            body +=
              ` — ${actualPoints.toFixed(1)} fantasy pts`;
          }

          if (
            projection !== null &&
            projection > 0
          ) {
            if (actualPoints !== null) {
              const difference =
                actualPoints - projection;

              body +=
                ` · ${difference >= 0 ? "+" : ""}` +
                `${difference.toFixed(1)} vs proj`;
            } else {
              body +=
                ` · ${projection.toFixed(1)} projected`;
            }
          }

          if (statLine) {
            body += `\n${statLine}`;
          }

          pushesSent += await pushToOwner(
            subscriptions,
            ownerId,
            {
              title: "📊 PLAYER FINAL",
              body,
              tag: stateKey,
              url: "/",
            },
            player.name
          );

          await setState(stateKey, {
            sent: true,
            player: player?.name || null,
            points: actualPoints,
            stats: statLine || null,
          });
        }
      }
    }
  }

  // ===================================================
  // LEAD CHANGE NOTIFICATIONS
  //
  // Only after both teams score 50 points.
  //
  // Use live ESPN totals rather than
  // potentially stale database scores.
  // ===================================================

  for (const game of matchups) {
    const awayId = Number(
      game.away_owner_id
    );

    const homeId = Number(
      game.home_owner_id
    );

    const awayTeamId =
      espnTeamIdForOwner(awayId);

    const homeTeamId =
      espnTeamIdForOwner(homeId);

    const awayScore = numberOrNull(
      liveScores.get(awayTeamId)?.currentPoints
    );

    const homeScore = numberOrNull(
      liveScores.get(homeTeamId)?.currentPoints
    );

    if (
      awayScore === null ||
      homeScore === null ||
      awayScore < 50 ||
      homeScore < 50
    ) {
      continue;
    }

    const stateKey =
      `leader:${season}:${week}:${matchupKey(game)}`;

    const currentLeader =
      awayScore > homeScore
        ? awayId
        : homeScore > awayScore
        ? homeId
        : null;

    const oldState = await getState(
      stateKey
    );

    const deficits = { ...oldState?.deficits };
    if (!isFinal(game)) {
      const trailingId = currentLeader === awayId ? homeId : awayId;
      if (currentLeader) {
        deficits[trailingId] = Math.max(deficits[trailingId] || 0, Math.abs(homeScore - awayScore));
      }
    }
    const nextState = { leader: currentLeader, deficits };

    if (!oldState) {
      await setState(stateKey, nextState);
      continue;
    }

    const oldLeader = oldState.leader
      ? Number(oldState.leader)
      : null;

    if (
      currentLeader &&
      oldLeader &&
      currentLeader !== oldLeader
    ) {
      const leaderName =
        ownerMap.get(currentLeader) ||
        "A team";

      const scoreText = matchupScore(
        game,
        currentLeader
      );

      const body =
        `${firstName(leaderName)} takes the lead.` +
        (scoreText ? ` ${scoreText}` : "");

      const tag =
        `lead:${season}:${week}:` +
        `${matchupKey(game)}:${currentLeader}`;

      pushesSent += await pushToOwner(
        subscriptions,
        awayId,
        {
          title: "🔄 LEAD CHANGE",
          body,
          tag,
          url: "/",
        }
      );

      pushesSent += await pushToOwner(
        subscriptions,
        homeId,
        {
          title: "🔄 LEAD CHANGE",
          body,
          tag,
          url: "/",
        }
      );
    }

    await setState(stateKey, nextState);
  }

  // ===================================================
  // THURSDAY + SUNDAY UPDATES
  // ===================================================

  const dayGroups = [
    {
      day: "Thursday",
      title: "🏈 THURSDAY UPDATE",
      slug: "thursday",
    },
    {
      day: "Sunday",
      title: "🏈 SUNDAY UPDATE",
      slug: "sunday",
    },
  ];

  for (const group of dayGroups) {
    const dayEvents = nflEvents.filter(
      (event) =>
        eventDay(event) === group.day
    );

    if (!dayEvents.length) {
      continue;
    }

    const complete = dayEvents.every(
      (event) =>
        eventState(event) === "post"
    );

    if (!complete) {
      continue;
    }

    for (const game of matchups) {
      const awayId = Number(
        game.away_owner_id
      );

      const homeId = Number(
        game.home_owner_id
      );

      const stateKey =
        `${group.slug}:${season}:${week}:` +
        `${matchupKey(game)}`;

      if (await getState(stateKey)) {
        continue;
      }

      // ESPN may be delayed. Do not invent
      // a score for these updates.

      const scoreText = matchupScore(
        game,
        awayId
      );

      const body =
        scoreText ||
        `Week ${week} fantasy matchup update.`;

      pushesSent += await pushToOwner(
        subscriptions,
        awayId,
        {
          title: group.title,
          body,
          tag: stateKey,
          url: "/",
        }
      );

      pushesSent += await pushToOwner(
        subscriptions,
        homeId,
        {
          title: group.title,
          body,
          tag: stateKey,
          url: "/",
        }
      );

      await setState(stateKey, {
        sent: true,
      });
    }
  }

  // ===================================================
  // FANTASY MATCHUP FINAL
  // ===================================================

  for (const game of matchups) {
    if (!isFinal(game)) {
      continue;
    }

    const awayId = Number(
      game.away_owner_id
    );

    const homeId = Number(
      game.home_owner_id
    );

    const awayName =
      ownerMap.get(awayId) ||
      "Away";

    const homeName =
      ownerMap.get(homeId) ||
      "Home";

    const stateKey =
      `final:${season}:${week}:` +
      `${matchupKey(game)}`;

    if (await getState(stateKey)) {
      continue;
    }

    // Final scores can come from the
    // completed matchup record.

    const awayScore = numberOrNull(
      game.away_score
    );

    const homeScore = numberOrNull(
      game.home_score
    );

    if (
      awayScore === null ||
      homeScore === null
    ) {
      continue;
    }

    let body;

    if (awayScore === homeScore) {
      body =
        `${firstName(awayName)} ${score(awayScore)} · ` +
        `${firstName(homeName)} ${score(homeScore)}`;
    } else {
      const awayWon =
        awayScore > homeScore;

      const winnerName =
        awayWon ? awayName : homeName;

      const loserName =
        awayWon ? homeName : awayName;

      const winnerScore =
        Math.max(awayScore, homeScore);

      const loserScore =
        Math.min(awayScore, homeScore);

      body =
        `${firstName(winnerName)} defeats ` +
        `${firstName(loserName)} · ` +
        `${score(winnerScore)} – ` +
        `${score(loserScore)}`;
    }

    pushesSent += await pushToOwner(
      subscriptions,
      awayId,
      {
        title: "🏆 FINAL",
        body,
        tag: stateKey,
        url: "/",
      }
    );

    pushesSent += await pushToOwner(
      subscriptions,
      homeId,
      {
        title: "🏆 FINAL",
        body,
        tag: stateKey,
        url: "/",
      }
    );

    await setState(stateKey, {
      sent: true,
    });
  }

  // ===================================================
  // RESULT
  // ===================================================

  return {
    ok: true,
    season,
    week,
    matchups: matchups.length,
    pushesSent,
  };
}

// =====================================================
// API ROUTES
// =====================================================

export async function GET() {
  try {
    const result =
      await runNotifications();

    return NextResponse.json(
      result
    );
  } catch (error) {
    console.error(
      "Notification runner error:",
      error
    );

    return NextResponse.json(
      {
        ok: false,
        error:
          error?.message ||
          "Notification runner failed.",
      },
      {
        status: 500,
      }
    );
  }
}

export async function POST() {
  return GET();
}
