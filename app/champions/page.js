import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { getLeagueData } from "../../lib/leagueData";
import { getCompletedSeasonChampion } from "../../lib/completedSeasonChampion";
import HomeCategory from "../components/HomeCategory";

export const dynamic = "force-dynamic";



// =====================================================
// HELPERS
// =====================================================

const n = (value) =>
  Number.isFinite(Number(value)) ? Number(value) : 0;

const valid = (value) =>
  value !== null &&
  value !== undefined &&
  value !== "" &&
  Number.isFinite(Number(value));

const fmt = (value, digits = 2) =>
  n(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const norm = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

function gamesPlayed(row) {
  return n(row?.wins) + n(row?.losses) + n(row?.ties);
}

function winPct(row) {
  const total = gamesPlayed(row);

  return total
    ? (n(row.wins) + n(row.ties) / 2) / total
    : null;
}

function record(row) {
  if (!row) return "—";

  const base = `${n(row.wins)}-${n(row.losses)}`;

  return n(row.ties)
    ? `${base}-${n(row.ties)}`
    : base;
}

function signed(value) {
  if (!valid(value)) return "—";

  return `${n(value) >= 0 ? "+" : ""}${fmt(value)}`;
}

// =====================================================
// FETCH HISTORICAL DATA
// =====================================================

async function fetchAll(table, season) {
  const rows = [];

  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .lt("season_year", season)
      .order("season_year", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + 499);

    if (error) throw new Error(error.message);

    rows.push(...(data || []));

    if (!data || data.length < 500) break;
  }

  return rows;
}

// =====================================================
// MATCHUP HELPERS
// =====================================================

function winnerId(game) {
  if (
    !valid(game.home_score) ||
    !valid(game.away_score)
  ) {
    return null;
  }

  const winner = String(game.winner || "")
    .trim()
    .toUpperCase();

  if (winner === "HOME") return n(game.home_owner_id);
  if (winner === "AWAY") return n(game.away_owner_id);
  if (winner === "TIE") return null;

  if (n(game.home_score) > n(game.away_score)) {
    return n(game.home_owner_id);
  }

  if (n(game.away_score) > n(game.home_score)) {
    return n(game.away_owner_id);
  }

  return null;
}

function winningMargin(game, ownerId) {
  if (!game || winnerId(game) !== ownerId) {
    return null;
  }

  return Math.abs(
    n(game.home_score) - n(game.away_score)
  );
}

function playedBy(game, ownerId) {
  return (
    n(game.home_owner_id) === ownerId ||
    n(game.away_owner_id) === ownerId
  );
}

function roundOf(game) {
  const type = norm(game.matchup_type);
  const tier = norm(game.playoff_tier);

  if (
    game.is_third_place === true ||
    type.includes("third_place") ||
    type.includes("3rd_place")
  ) {
    return "third_place";
  }

  if (
    type.includes("consolation") ||
    type.includes("loser") ||
    tier.includes("consolation") ||
    tier.includes("loser") ||
    tier.includes("toilet")
  ) {
    return "consolation";
  }

  if (
    game.is_championship === true ||
    [
      "championship",
      "championship_game",
      "title_game",
      "final",
    ].includes(type)
  ) {
    return "championship";
  }

  if (
    type.includes("semifinal") ||
    type.includes("semi_final")
  ) {
    return "semifinal";
  }

  if (
    [
      "playoff",
      "playoffs",
      "opening_round",
      "first_round",
    ].includes(type) ||
    (
      game.is_playoff === true &&
      [
        "winners_bracket",
        "winner_bracket",
        "championship_bracket",
      ].includes(tier)
    )
  ) {
    return "playoff";
  }

  return "regular";
}

function matchupWeek(game) {
  return n(
    game.matchup_period ??
    game.scoring_period_start
  );
}

function scoringWeeks(game) {
  if (
    valid(game.scoring_period_start) &&
    valid(game.scoring_period_end)
  ) {
    return Math.max(
      1,
      n(game.scoring_period_end) -
        n(game.scoring_period_start) +
        1
    );
  }

  return 1;
}

// =====================================================
// ANALYZE CHAMPIONSHIP SEASONS
//
// 1. REGULAR-SEASON WINNING PERCENTAGE
// 2. REGULAR-SEASON SCORING DOMINANCE
// 3. PLAYOFF DOMINANCE
//
// EACH CATEGORY HAS EQUAL WEIGHT.
// =====================================================

function calculateSeasons(seasons, results, matchups) {
  return seasons.map((season) => {
    const year = n(season.year);
    const ownerId = n(season.champion?.id);

    const leagueResults = results.filter(
      (row) => n(row.season_year) === year
    );

    const championResult = leagueResults.find(
      (row) => n(row.owner_id) === ownerId
    );

    // League-average weekly team score.
    // This accounts for scoring differences
    // between 0-PPR and full-PPR seasons.

    const scoredTeams = leagueResults.filter(
      (row) =>
        gamesPlayed(row) > 0 &&
        valid(row.points_for) &&
        valid(row.points_against)
    );

    const totalLeaguePoints = scoredTeams.reduce(
      (sum, row) => sum + n(row.points_for),
      0
    );

    const totalLeagueGames = scoredTeams.reduce(
      (sum, row) => sum + gamesPlayed(row),
      0
    );

    const leagueAverage =
      totalLeagueGames > 0
        ? totalLeaguePoints / totalLeagueGames
        : null;

    // CATEGORY 1: WINNING PERCENTAGE

    const totalGames = gamesPlayed(championResult);

    const winningPercentage =
      championResult && totalGames > 0
        ? winPct(championResult) * 100
        : null;

    // CATEGORY 2: REGULAR-SEASON DOMINANCE
    // Includes wins and losses.

    const totalPointDifferential =
      championResult &&
      valid(championResult.points_for) &&
      valid(championResult.points_against)
        ? n(championResult.points_for) -
          n(championResult.points_against)
        : null;

    const avgPointDifferential =
      totalPointDifferential !== null && totalGames > 0
        ? totalPointDifferential / totalGames
        : null;

    const regularDominance =
      avgPointDifferential !== null && leagueAverage > 0
        ? (avgPointDifferential / leagueAverage) * 100
        : null;

    // CATEGORY 3: PLAYOFF DOMINANCE

    const ownerGames = matchups.filter(
      (game) =>
        n(game.season_year) === year &&
        playedBy(game, ownerId)
    );

    const championship = ownerGames
      .filter(
        (game) =>
          roundOf(game) === "championship" &&
          winnerId(game) === ownerId
      )
      .sort(
        (a, b) => matchupWeek(b) - matchupWeek(a)
      )[0] || null;

    // Historical semifinal matchups may
    // simply be labeled "playoff".

    const semifinal = ownerGames
      .filter((game) => {
        const type = roundOf(game);

        return (
          (type === "semifinal" || type === "playoff") &&
          winnerId(game) === ownerId &&
          championship &&
          matchupWeek(game) < matchupWeek(championship)
        );
      })
      .sort(
        (a, b) => matchupWeek(b) - matchupWeek(a)
      )[0] || null;

    const semifinalMargin = semifinal
      ? winningMargin(semifinal, ownerId)
      : null;

    const championshipMargin = championship
      ? winningMargin(championship, ownerId)
      : null;

    const combinedPlayoffMargin =
      semifinalMargin !== null &&
      championshipMargin !== null
        ? semifinalMargin + championshipMargin
        : null;

    const playoffScoringWeeks =
      semifinal && championship
        ? scoringWeeks(semifinal) +
          scoringWeeks(championship)
        : null;

    const playoffDominance =
      combinedPlayoffMargin !== null &&
      leagueAverage > 0 &&
      playoffScoringWeeks > 0
        ? (
            combinedPlayoffMargin /
            (leagueAverage * playoffScoringWeeks)
          ) * 100
        : null;

    const complete =
      Boolean(championResult) &&
      totalGames > 0 &&
      scoredTeams.length >= 2 &&
      leagueAverage > 0 &&
      winningPercentage !== null &&
      regularDominance !== null &&
      playoffDominance !== null;

    return {
      season,
      year,
      ownerId,
      championResult,
      semifinal,
      championship,
      complete,

      record: record(championResult),
      winningPercentage,
      avgPointDifferential,
      regularDominance,

      semifinalMargin,
      championshipMargin,
      combinedPlayoffMargin,
      playoffDominance,

      winRank: null,
      regularRank: null,
      playoffRank: null,
      rankTotal: null,
    };
  });
}

// =====================================================
// RANK ALL CHAMPIONSHIP SEASONS
// =====================================================

function assignRanks(rows, field, destination) {
  const sorted = [...rows].sort(
    (a, b) => n(b[field]) - n(a[field])
  );

  let position = 0;

  while (position < sorted.length) {
    let end = position + 1;

    while (
      end < sorted.length &&
      Math.abs(
        n(sorted[end][field]) -
        n(sorted[position][field])
      ) < 0.0000001
    ) {
      end++;
    }

    const averageRank =
      ((position + 1) + end) / 2;

    for (let index = position; index < end; index++) {
      sorted[index][destination] = averageRank;
    }

    position = end;
  }
}

function findMostDominantChampion(
  seasons,
  results,
  matchups
) {
  const all = calculateSeasons(
    seasons,
    results,
    matchups
  );

  const eligible = all.filter(
    (row) => row.complete
  );

  assignRanks(
    eligible,
    "winningPercentage",
    "winRank"
  );

  assignRanks(
    eligible,
    "regularDominance",
    "regularRank"
  );

  assignRanks(
    eligible,
    "playoffDominance",
    "playoffRank"
  );

  eligible.forEach((row) => {
    row.rankTotal =
      row.winRank +
      row.regularRank +
      row.playoffRank;
  });

  // Lowest combined rank wins.
  // Tie breakers preserve existing behavior.

  eligible.sort(
    (a, b) =>
      a.rankTotal - b.rankTotal ||
      b.regularDominance - a.regularDominance ||
      b.playoffDominance - a.playoffDominance ||
      b.winningPercentage - a.winningPercentage ||
      a.year - b.year
  );

  return {
    champion: eligible[0] || null,
    rankings: eligible,
    all,
    eligibleCount: eligible.length,
    incompleteCount: all.length - eligible.length,
  };
}

// =====================================================
// MAIN CHAMPIONS PAGE
// =====================================================

export default async function ChampionsPage() {
  let seasons=[],teams=[],results=[],games=[];
  let live=null, liveUnavailable=false;
  try { live=await getLeagueData(); } catch { liveUnavailable=true; }
  try {
    // If ESPN is unavailable, still show the stored completed championship archive.
    const year=live?.currentSeason ?? (new Date().getUTCFullYear()+(new Date().getUTCMonth()>=7?1:0));
    const [s,t,r,g]=await Promise.all([
      supabase.from("seasons").select("year,championship_score,champion:champion_owner_id(id,name),runner_up:runner_up_owner_id(id,name)").not("champion_owner_id","is",null).order("year",{ascending:false}),
      supabase.from("teams").select("season_year,owner_id,team_name").lt("season_year",year+1),
      fetchAll("season_results",year+1),fetchAll("matchups",year+1),
    ]);
    if(s.error)throw s.error;if(t.error)throw t.error;
    seasons=s.data||[];teams=t.data||[];results=r;games=g;
    const official=live&&getCompletedSeasonChampion(live);
    if(official){
      const y=official.season;
      const currentGames=live.completedCurrentMatchups.filter(g=>Number(g.season_year)===y);
      const final=currentGames.find(g=>g.is_championship);
      const runnerId=final?(Number(final.home_owner_id)===official.ownerId?Number(final.away_owner_id):Number(final.home_owner_id)):null;
      seasons=[{year:y,champion:{id:official.ownerId,name:official.name},runner_up:{id:runnerId,name:official.runnerUp},championship_score:fmt(official.winnerScore)+"–"+fmt(official.runnerUpScore)},...seasons.filter(s=>Number(s.year)!==y)];
      teams=[...teams.filter(t=>Number(t.season_year)!==y),...live.currentTeams.map(t=>({...t,season_year:y}))];
      results=[...results.filter(r=>Number(r.season_year)!==y),...live.currentSeasonResults];
      games=[...games.filter(g=>Number(g.season_year)!==y),...currentGames];
    }
  } catch(error){return <main className="page-shell"><h1>Champions</h1><p>Unable to load championship history: {error.message}</p><Link href="/">← Home</Link></main>;}
  const names=new Map(teams.map(t=>[t.season_year+":"+t.owner_id,t.team_name]));
  const teamName=(year,id)=>names.get(year+":"+id)||"Team name unavailable";
  const {champion,rankings,all,eligibleCount,incompleteCount}=findMostDominantChampion(seasons,results,games);
  const latest=seasons[0];
  const titleCounts=new Map();
  for(const s of seasons){if(!s.champion?.id)continue;const row=titleCounts.get(s.champion.id)||{...s.champion,years:[]};row.years.push(s.year);titleCounts.set(s.champion.id,row);}
  const leaders=[...titleCounts.values()].sort((a,b)=>b.years.length-a.years.length||a.name.localeCompare(b.name));
  const analysis=new Map(all.map(r=>[r.year,r]));
  const ownerName=id=>live?.owners?.find(o=>Number(o.id)===Number(id))?.name||seasons.flatMap(s=>[s.champion,s.runner_up]).find(o=>Number(o?.id)===Number(id))?.name||null;
  const gameLine=(g,label)=>g&&<div className="dp-hoc-game"><span>{label}</span><div><strong>{ownerName(g.home_owner_id)||g.home_team_name||"Home"} <b>{fmt(g.home_score)}</b></strong><strong>{ownerName(g.away_owner_id)||g.away_team_name||"Away"} <b>{fmt(g.away_score)}</b></strong></div></div>;
  return <main className="page-shell dp-hoc">
    <header className="site-header"><div className="site-title"><Link href="/"><strong>DIRTY P FANTASY FOOTBALL</strong></Link><span>THE LEAGUE ARCHIVE · EST. 2014</span></div></header>
    <section className="owners-hero"><div><p className="eyebrow">THE DIRTY P HALL OF CHAMPIONS</p><h1>Champions</h1><p>Every title, every champion, every era.</p></div><div className="dp-hoc-hero-stats"><div><b>{seasons.length}</b><small>Titles</small></div><div><b>{leaders.length}</b><small>Champions</small></div><div><b>{latest?.year||"—"}</b><small>Latest title</small></div></div></section>
    <nav className="page-nav"><Link href="/">← Home</Link><Link href="/goat">GOAT Rankings →</Link></nav>
    {liveUnavailable&&<p className="dp-hoc-note">Live ESPN data is unavailable; showing the saved archive.</p>}
    {latest&&<section className="owners-section"><div className="section-heading"><div><p className="eyebrow">REIGNING CHAMPION</p><h2>{latest.year} League Champion</h2></div></div><article className="dp-hoc-crown"><span className="dp-hoc-trophy" aria-hidden="true">🏆</span><div><Link href={"/owners/"+latest.champion.id}><h3>{latest.champion.name}</h3></Link><p>{teamName(latest.year,latest.champion.id)}</p></div><div className="dp-hoc-crown-stats"><div><small>REGULAR SEASON</small><b>{analysis.get(latest.year)?.record||"—"}</b></div><div><small>FINAL SCORE</small><b>{latest.championship_score||"—"}</b></div></div><p className="dp-hoc-runner">Runner-up: {latest.runner_up?.name||"—"}</p></article></section>}
    <HomeCategory category="titles" preferenceScope="champions" className="owners-section"><summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">THE TROPHY CASE</p><h2>Championship Leaderboard</h2></div><span>{leaders.length} owners</span></summary><div className="dp-hoc-list">{leaders.map((o,i)=><Link className="dp-hoc-leader" href={"/owners/"+o.id} key={o.id}><span className="dp-hoc-rank">#{leaders.findIndex(x=>x.years.length===o.years.length)+1}</span><div><strong>{o.name}</strong><small>{o.years.join(" · ")}</small></div><b>{o.years.length} {o.years.length===1?"title":"titles"}</b></Link>)}</div></HomeCategory>
    <section className="owners-section"><div className="section-heading"><div><p className="eyebrow">YEAR BY YEAR</p><h2>Championship History</h2></div><span>{seasons.length} seasons</span></div><div className="dp-hoc-list">{seasons.map(s=>{const a=analysis.get(s.year);const semi=games.filter(g=>Number(g.season_year)===Number(s.year)&&["semifinal","playoff"].includes(roundOf(g))&&(!a?.championship||matchupWeek(g)<matchupWeek(a.championship))).sort((x,y)=>matchupWeek(x)-matchupWeek(y));return <details className="dp-hoc-season" key={s.year}><summary><b className="dp-hoc-year">{s.year}</b><div><strong>{s.champion?.name||"—"}</strong><small>{teamName(s.year,s.champion?.id)}</small></div><div className="dp-hoc-score"><b>{s.championship_score||"—"}</b><small>vs {s.runner_up?.name||"—"}</small></div><span aria-hidden="true">⌄</span></summary><div className="dp-hoc-season-detail"><div className="dp-hoc-record"><span>Regular-season record</span><b>{a?.record||"—"}</b></div>{semi.map((g,i)=><div key={g.id||i}>{gameLine(g,"Semifinal")}</div>)}{gameLine(a?.championship,"Championship")}{!a?.championship&&<p>Championship matchup details unavailable.</p>}<div className="dp-hoc-links"><Link href={"/owners/"+s.champion?.id}>Champion profile →</Link>{s.runner_up?.id&&<Link href={"/owners/"+s.runner_up.id}>Runner-up profile →</Link>}</div></div></details>})}</div></section>
    <section className="owners-section" id="most-dominant-champion"><div className="section-heading"><div><p className="eyebrow">SPECIAL RECOGNITION</p><h2>Most Dominant Champion</h2></div></div>
      {champion?<article className="dp-hoc-crown"><span className="dp-hoc-trophy" aria-hidden="true">🏆</span><div><p className="dp-hoc-gold">#{1} ALL-TIME · {champion.year}</p><Link href={"/owners/"+champion.ownerId}><h3>{champion.season.champion.name}</h3></Link><p>{teamName(champion.year,champion.ownerId)}</p></div><div className="dp-hoc-dominance-stats"><div><small>RECORD</small><b>{champion.record}</b></div><div><small>AVG. POINT DIFF.</small><b>{signed(champion.avgPointDifferential)}</b></div><div><small>PLAYOFF MARGIN</small><b>{signed(champion.combinedPlayoffMargin)}</b></div></div></article>:<p>No complete championship data available.</p>}
      <HomeCategory category="dominance-rankings" preferenceScope="champions" className="dp-hoc-rankings"><summary><strong>All championship seasons ranked</strong><span>{eligibleCount} seasons · ⌄</span></summary><div className="dp-hoc-table-wrap"><table><thead><tr><th>Rank / season</th><th>Win %</th><th>Reg. dom.</th><th>Playoff dom.</th><th>Rank sum</th></tr></thead><tbody>{rankings.map((r,i)=><tr key={r.year}><th><b>#{i+1} · {r.year}</b><small>{r.season.champion.name}</small></th><td>{r.winningPercentage.toFixed(1)}%</td><td>{r.regularDominance.toFixed(1)}%</td><td>{r.playoffDominance.toFixed(1)}%</td><td><b>{r.rankTotal}</b></td></tr>)}</tbody></table></div></HomeCategory>
      <HomeCategory category="dominance-formula" preferenceScope="champions" className="dp-hoc-rankings"><summary><strong>How dominance is calculated</strong><span>⌄</span></summary><div className="dp-hoc-formula"><p>Three equally weighted categories: regular-season winning percentage, average regular-season point differential relative to the league average, and combined semifinal and championship margin relative to the league average per scoring week.</p><p>Each season is ranked in all three categories. Lowest combined rank wins; tied category ranks are averaged. Ties in total are broken by regular-season dominance, playoff dominance, win percentage, then earlier season. This adjusts for differences between scoring eras.</p></div></HomeCategory>
      {incompleteCount>0&&<p className="dp-hoc-note">{incompleteCount} championship season(s) excluded from dominance rankings because data is incomplete.</p>}
    </section>
    <footer className="site-footer"><strong>Dirty P Fantasy Football</strong><span>The League Archive · Est. 2014</span><p>Independent fantasy league archive. Not affiliated with or endorsed by ESPN.</p></footer>
    <style>{`
      .dp-hoc-hero-stats{display:flex;gap:18px;flex-wrap:wrap}.dp-hoc-hero-stats>div{display:grid;gap:4px}.dp-hoc-hero-stats b{font-size:27px;color:var(--dp-gold);line-height:1}.dp-hoc-hero-stats small{font-size:10px;text-transform:uppercase;letter-spacing:.05em}
      .dp-hoc-crown{display:grid;grid-template-columns:auto 1fr;gap:14px;padding:20px;border:1px solid var(--dp-gold-line);border-radius:14px;background:var(--dp-raised);align-items:center}.dp-hoc-trophy{font-size:28px;padding:12px;border:1px solid var(--dp-gold-line);border-radius:12px}.dp-hoc-crown h3{margin:0;font-size:22px;color:var(--dp-ink)}.dp-hoc-crown a{text-decoration:none}.dp-hoc-crown p{margin:4px 0;font-size:12px;color:var(--dp-muted)}.dp-hoc-crown .dp-hoc-gold{color:var(--dp-gold);font-weight:800;font-size:10px}.dp-hoc-crown-stats,.dp-hoc-dominance-stats{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:1px solid var(--dp-line);border-radius:10px;overflow:hidden}.dp-hoc-dominance-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.dp-hoc-crown-stats>div,.dp-hoc-dominance-stats>div{padding:12px 8px;display:flex;flex-direction:column;gap:8px;text-align:center;background:var(--dp-soft)}.dp-hoc-crown-stats>div+div,.dp-hoc-dominance-stats>div+div{border-left:1px solid var(--dp-line)}.dp-hoc-crown-stats small,.dp-hoc-dominance-stats small{font-size:9px;color:var(--dp-muted);font-weight:750}.dp-hoc-crown-stats b,.dp-hoc-dominance-stats b{font-size:16px;margin-top:auto;color:var(--dp-ink)}.dp-hoc-runner{grid-column:1/-1}
      .dp-hoc-list{display:grid;gap:8px}.dp-hoc-leader,.dp-hoc-season{border:1px solid var(--dp-line);border-radius:11px;background:var(--dp-soft);color:var(--dp-ink);overflow:hidden}.dp-hoc-leader{display:grid;grid-template-columns:32px 1fr auto;gap:10px;align-items:center;padding:13px;text-decoration:none}.dp-hoc-rank,.dp-hoc-year{color:var(--dp-gold);font-weight:850}.dp-hoc-leader small,.dp-hoc-season small{display:block;color:var(--dp-muted);font-size:11px;margin-top:4px;overflow-wrap:anywhere}.dp-hoc-leader b{font-size:13px}.dp-hoc-season summary{display:grid;grid-template-columns:48px minmax(0,1fr) minmax(72px,auto) 12px;gap:9px;align-items:center;padding:14px;cursor:pointer;list-style:none}.dp-hoc-season summary::-webkit-details-marker,.dp-hoc-rankings summary::-webkit-details-marker{display:none}.dp-hoc-season summary>div{min-width:0}.dp-hoc-season strong{font-size:14px}.dp-hoc-score{text-align:right;font-size:12px;font-variant-numeric:tabular-nums}.dp-hoc-score b{white-space:nowrap}.dp-hoc-season[open] summary>span{transform:rotate(180deg)}.dp-hoc-season-detail{padding:12px 14px;border-top:1px solid var(--dp-line)}.dp-hoc-record{display:flex;justify-content:space-between;font-size:12px;gap:10px}.dp-hoc-game{border-top:1px solid var(--dp-line);margin-top:10px;padding-top:10px}.dp-hoc-game>span{font-size:10px;font-weight:750;color:var(--dp-muted);text-transform:uppercase}.dp-hoc-game>div{display:grid;gap:6px;margin-top:6px}.dp-hoc-game strong{display:flex;justify-content:space-between;gap:12px;font-size:12px;font-weight:600}.dp-hoc-links{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:12px;font-size:12px;color:var(--dp-gold)}.dp-hoc-rankings{border:1px solid var(--dp-line);border-radius:10px;margin-top:10px;background:var(--dp-soft);overflow:hidden}.dp-hoc-rankings summary{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:13px;cursor:pointer;list-style:none;font-size:13px}.dp-hoc-rankings summary span{font-size:11px;color:var(--dp-muted)}.dp-hoc-table-wrap{overflow-x:auto}.dp-hoc-table-wrap table{width:100%;border-collapse:collapse;font-size:12px;min-width:420px}.dp-hoc-table-wrap th,.dp-hoc-table-wrap td{padding:10px 8px;text-align:right;border-top:1px solid var(--dp-line)}.dp-hoc-table-wrap th:first-child{text-align:left}.dp-hoc-table-wrap small{display:block;font-weight:500;color:var(--dp-muted);margin-top:3px}.dp-hoc-formula{padding:12px;border-top:1px solid var(--dp-line);font-size:12px;line-height:1.6;color:var(--dp-muted)}.dp-hoc-note{font-size:12px;color:var(--dp-muted)}
      @media(max-width:600px){.dp-hoc-hero-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;gap:12px}.dp-hoc-hero-stats b{font-size:23px}.dp-hoc-crown{padding:14px;gap:10px}.dp-hoc-season summary{padding:12px 10px;grid-template-columns:40px minmax(0,1fr) minmax(64px,auto) 10px;gap:6px}.dp-hoc-season strong{font-size:12px}.dp-hoc-score{font-size:11px}.dp-hoc-crown h3{font-size:19px}.dp-hoc-dominance-stats b{font-size:14px}}
    `}</style>
  </main>;
}
