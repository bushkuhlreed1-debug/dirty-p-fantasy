import Link from "next/link";
import { getLeagueData } from "../../lib/leagueData";
import { historicalGoatTimeline, GOAT_POINTS, regularSeasonBonuses, regularSeasonAwardCutoff, thirdPlaceWinsByOwner } from "../../lib/goatTimeline";
import { getCompletedSeasonChampion } from "../../lib/completedSeasonChampion";
import HomeCategory from "../components/HomeCategory";
import OwnerComparison from "../owners/OwnerComparison";
import FranchiseStock from "../components/FranchiseStock";
import { buildFranchiseStock } from "../../lib/discoveryResearch";

export const dynamic = "force-dynamic";

// ======================================================
// GOAT SCORING SYSTEM
// ======================================================



// ======================================================
// HELPERS
// ======================================================

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function formatRecord(wins, losses, ties = 0) {
  const w = num(wins);
  const l = num(losses);
  const t = num(ties);

  return t > 0 ? `${w}-${l}-${t}` : `${w}-${l}`;
}

function formatNumber(value) {
  return num(value).toLocaleString("en-US", {
    maximumFractionDigits: 2,
  });
}

function getWinPct(wins, losses, ties = 0) {
  const total = num(wins) + num(losses) + num(ties);

  if (!total) return 0;

  return ((num(wins) + num(ties) * 0.5) / total) * 100;
}

function normalize(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

// ======================================================
// QUALIFYING GOAT PLAYOFF GAMES
//
// ONLY THESE WINS COUNT:
//
// 1. Semifinal wins
// 2. Championship game wins
//
// NEVER COUNT:
//
// 1. Third-place games
// 2. Consolation bracket games
//
// A generic playoff game is treated as a semifinal
// only if its bracket classification supports the
// four-team championship bracket.
//
// Third-place classification always takes priority.
// ======================================================

function getGoatPlayoffRound(game) {
  const type = normalize(game.matchup_type);
  const tier = normalize(game.playoff_tier);

  const isThirdPlace =
    game.is_third_place === true ||
    type.includes("third_place") ||
    type.includes("thirdplace") ||
    type.includes("3rd_place") ||
    type.includes("3rdplace") ||
    type.includes("bronze");

  if (isThirdPlace) {
    return null;
  }

  const isConsolation =
    game.is_consolation === true ||
    type.includes("consolation") ||
    type.includes("loser") ||
    type.includes("toilet") ||
    tier.includes("consolation") ||
    tier.includes("loser") ||
    tier.includes("toilet");

  if (isConsolation) {
    return null;
  }

  const isChampionship =
    game.is_championship === true ||
    type === "championship" ||
    type === "championship_game" ||
    type === "final" ||
    type === "finals" ||
    type === "title_game";

  if (isChampionship) {
    return "championship";
  }

  const isSemifinal =
    type.includes("semifinal") ||
    type.includes("semi_final") ||
    type === "opening_round" ||
    type === "first_round" ||
    type === "round_1";

  if (isSemifinal) {
    return "semifinal";
  }

  // Historical imports may label the opening round
  // simply as "playoff" rather than "semifinal".
  //
  // Within Dirty P's four-team championship bracket,
  // that generic first round is a semifinal.
  //
  // This deliberately does NOT classify every
  // is_playoff=true game as a qualifying victory.

  const genericChampionshipBracket =
    type === "playoff" ||
    type === "playoffs" ||
    type === "winners_bracket" ||
    type === "winner_bracket" ||
    type === "winners_bracket_game";

  const supportedWinnerTier =
    tier === "winners_bracket" ||
    tier === "winner_bracket" ||
    tier === "championship_bracket";

  if (
    genericChampionshipBracket &&
    (
      supportedWinnerTier ||
      game.is_playoff === true
    )
  ) {
    return "semifinal";
  }

  return null;
}

// ======================================================
// ACTUAL PLAYOFF RECORD (NOT THE GOAT POINTS FORMULA)
//
// Like Owner profiles, playoff W-L includes all completed
// championship-bracket games, including third-place games.
// Consolation is never a playoff win/loss. The narrower
// semifinal/championship rules above ONLY award GOAT points.
// ======================================================

function isPlayoffRecordGame(game) {
  const type = normalize(game.matchup_type);
  const tier = normalize(game.playoff_tier);

  // Third-place games are playoff games, even if a legacy
  // import has also marked the game as consolation.
  if (
    game.is_third_place === true ||
    /third_?place|3rd_?place|bronze/.test(type)
  ) return true;

  if (
    game.is_consolation === true ||
    /consolation|loser|toilet/.test(type) ||
    /consolation|loser|toilet/.test(tier)
  ) return false;

  return (
    game.is_playoff === true ||
    game.is_championship === true ||
    /playoff|semifinal|semi_final|championship|title_game|opening_round|first_round/.test(type) ||
    /winner|championship/.test(tier)
  );
}

function isCompletedForPlayoffRecord(game, currentSeason) {
  if (!hasValidScores(game)) return false;
  if (num(game.home_score) === 0 && num(game.away_score) === 0) return false;

  // Older archived games often have final scores but no
  // explicit completed flag. The owner page accepts them.
  if (Number(game.season_year) < Number(currentSeason)) return true;

  return (
    game.completed === true ||
    game.is_final === true ||
    String(game.status || "").trim().toUpperCase() === "FINAL" ||
    ["HOME", "AWAY", "TIE"].includes(String(game.winner || "").trim().toUpperCase())
  );
}

function canonicalGameKey(game) {
  const owners = [
    Number(game.home_owner_id),
    Number(game.away_owner_id),
  ].sort((a, b) => a - b);

  return [
    Number(game.season_year),
    Number(game.matchup_period),
    ...owners,
  ].join(":");
}

// ======================================================
// COMPLETED MATCHUP HELPERS
// ======================================================

function hasValidScores(game) {
  return (
    game.home_score !== null &&
    game.home_score !== undefined &&
    game.home_score !== "" &&
    game.away_score !== null &&
    game.away_score !== undefined &&
    game.away_score !== "" &&
    Number.isFinite(Number(game.home_score)) &&
    Number.isFinite(Number(game.away_score))
  );
}

function getGameKey(game) {
  return [
    num(game.season_year),
    num(game.matchup_period),
    num(game.home_owner_id),
    num(game.away_owner_id),
  ].join(":");
}

function isCompletedGame(
  game,
  currentSeason,
  completedKeys
) {
  const winner = String(game.winner || "")
    .trim()
    .toUpperCase();

  const gameSeason = Number(game.season_year);
  const isHistorical =
    Number.isFinite(gameSeason) &&
    gameSeason < Number(currentSeason);

  // Historical imported games may contain an official
  // winner without an explicit completion flag.
  //
  // For live ESPN games, require a completed result.

  if (
    isHistorical &&
    ["HOME", "AWAY", "TIE"].includes(winner)
  ) {
    return true;
  }

  const isFinal =
    game.completed === true ||
    game.is_final === true ||
    String(game.status || "")
      .trim()
      .toUpperCase() === "FINAL" ||
    completedKeys.has(getGameKey(game));

  if (!isFinal) {
    return false;
  }

  if (["HOME", "AWAY", "TIE"].includes(winner)) {
    return true;
  }

  return hasValidScores(game);
}

function getWinnerOwnerId(game) {
  const homeId = Number(game.home_owner_id);
  const awayId = Number(game.away_owner_id);

  if (
    !Number.isFinite(homeId) ||
    !Number.isFinite(awayId) ||
    homeId <= 0 ||
    awayId <= 0 ||
    homeId === awayId
  ) {
    return null;
  }

  const winner = String(game.winner || "")
    .trim()
    .toUpperCase();

  if (winner === "HOME") return homeId;
  if (winner === "AWAY") return awayId;
  if (winner === "TIE") return null;

  if (!hasValidScores(game)) {
    return null;
  }

  const homeScore = num(game.home_score);
  const awayScore = num(game.away_score);

  if (homeScore > awayScore) return homeId;
  if (awayScore > homeScore) return awayId;

  return null;
}

// ======================================================
// COUNT ACTUAL SEMIFINAL AND CHAMPIONSHIP WINS
//
// The returned map is the ONLY source used for:
//
// 1. The owner card's displayed number
// 2. The +4 GOAT points per qualifying victory
// ======================================================

function calculateQualifyingWins(games) {
  const records = new Map();

  for (const game of games) {
    const round = getGoatPlayoffRound(game);

    if (
      round !== "semifinal" &&
      round !== "championship"
    ) {
      continue;
    }

    const winnerId = getWinnerOwnerId(game);

    if (!winnerId) {
      continue;
    }

    const existing = records.get(winnerId) || {
      semifinalWins: 0,
      championshipWins: 0,
      total: 0,
    };

    if (round === "semifinal") {
      existing.semifinalWins++;
    }

    if (round === "championship") {
      existing.championshipWins++;
    }

    existing.total =
      existing.semifinalWins +
      existing.championshipWins;

    records.set(winnerId, existing);
  }

  return records;
}

// ======================================================
// GOAT OWNER CARD
// ======================================================

function gameType(g) {
  const type = String(g.matchup_type || "").toLowerCase();
  const tier = String(g.playoff_tier || "").toLowerCase();

  // Third-place games must be checked first.
  if (
    g.is_third_place === true ||
    type.includes("third_place") ||
    type.includes("third place") ||
    type.includes("third-place")
  ) return "playoff";

  if (
    g.is_consolation === true ||
    type.includes("consolation") ||
    type.includes("loser") ||
    tier.includes("consolation") ||
    tier.includes("loser") ||
    tier.includes("toilet")
  ) return "consolation";

  if (
    g.is_playoff === true ||
    g.is_championship === true ||
    type.includes("playoff") ||
    type.includes("championship") ||
    type.includes("semifinal") ||
    tier.includes("winner")
  ) return "playoff";

  return "regular";
}

function gameResult(g, ownerId) {
  const home = num(g.home_owner_id) === ownerId;
  const away = num(g.away_owner_id) === ownerId;
  if (!home && !away) return null;

  const winner = String(g.winner || "").toUpperCase();
  if (winner === "HOME") return home ? "W" : "L";
  if (winner === "AWAY") return away ? "W" : "L";
  if (winner === "TIE") return "T";

  const final =
    g.completed === true ||
    g.is_final === true ||
    String(g.status || "").toUpperCase() === "FINAL";
  if (!final) return null;

  if (
    g.home_score === null || g.home_score === undefined ||
    g.away_score === null || g.away_score === undefined
  ) return null;

  const own = num(home ? g.home_score : g.away_score);
  const opp = num(home ? g.away_score : g.home_score);
  return own > opp ? "W" : own < opp ? "L" : "T";
}


function GoatPointsBreakdown({ owner, currentSeason }) {
  const rows = [
    {label:"Regular-season wins",count:owner.wins,rate:GOAT_POINTS.REGULAR_WIN,points:owner.regularWinPoints},
    {label:"Playoff appearances",count:owner.playoffAppearances,rate:GOAT_POINTS.PLAYOFF_APPEARANCE,points:owner.playoffAppearancePoints},
    {label:"Semifinal / championship wins",count:owner.qualifyingPlayoffWins,rate:GOAT_POINTS.PLAYOFF_WIN,points:owner.playoffWinPoints},
    {label:"Finals appearances",count:owner.finalsAppearances,rate:GOAT_POINTS.CHAMPIONSHIP_APPEARANCE,points:owner.finalsPoints},
    {label:"Championship titles",count:owner.championships,rate:GOAT_POINTS.CHAMPIONSHIP,points:owner.championshipPoints},
    {label:"Third-place game wins",count:owner.thirdPlaceCount,rate:GOAT_POINTS.THIRD_PLACE_WIN,points:owner.thirdPlacePoints},
    {label:"Regular-season points leader",count:owner.pointsLeaderYears.length,rate:GOAT_POINTS.REGULAR_POINTS_LEADER,points:owner.pointsLeaderBonus,years:owner.pointsLeaderYears},
    {label:"Best regular-season record",count:owner.bestRecordYears.length,rate:GOAT_POINTS.BEST_REGULAR_RECORD,points:owner.bestRecordBonus,years:owner.bestRecordYears},
  ].sort((a,b)=>b.points-a.points);
  const maxPoints = Math.max(1,...rows.map(row=>row.points));
  return (
    <HomeCategory category={"points-"+owner.id} preferenceScope="goat-breakdown-bars" className="dp-goat-breakdown" defaultOpen={false} resetOnParentClose aria-label={"GOAT points breakdown for "+owner.name}>
      <summary className="owner-card-bottom dp-goat-breakdown-heading">
        <span>{owner.hasCurrentSeason ? currentSeason+" season included" : owner.seasons+" league seasons"}</span>
        <strong className="dp-goat-breakdown-tab">GOAT Points Breakdown</strong>
      </summary>
      <div className="dp-goat-breakdown-body">
        {rows.map(row=>(
          <div className="dp-goat-breakdown-row" key={row.label}>
            <div className="dp-goat-breakdown-line"><strong>{row.label}</strong><b>+{row.points}</b></div>
            <div className="dp-goat-breakdown-track" aria-hidden="true">
              <div className={"dp-goat-breakdown-bar"+(row.label==="Championship titles"?" dp-goat-breakdown-title-bar":"")} style={{width:(100*row.points/maxPoints)+"%"}} />
            </div>
            <div className="dp-goat-breakdown-meta"><span>{row.count} × {row.rate} pts each</span>{row.years?.length>0&&<span>{row.years.join(", ")}</span>}</div>
          </div>
        ))}
        <div className="dp-goat-breakdown-total"><strong>Total GOAT Points</strong><b>{owner.goatScore}</b></div>
      </div>
      <style>{`
        .dp-goat-breakdown {margin:0;min-width:0;border-top:1px solid var(--dp-line);overflow:hidden;}
        .dp-goat-breakdown-heading {display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 16px;cursor:pointer;list-style:none;}
        .dp-goat-breakdown-heading::-webkit-details-marker {display:none;}
        .dp-goat-breakdown-heading .dp-goat-breakdown-tab {flex:none;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--dp-line);border-radius:7px;padding:7px 9px;color:var(--dp-gold);font-size:11px;line-height:1.2;}
        .dp-goat-breakdown-tab::after {content:"▾";color:var(--dp-muted);}
        .dp-goat-breakdown[open]>.dp-goat-breakdown-heading {border-bottom:1px solid var(--dp-line);}
        .dp-goat-breakdown[open] .dp-goat-breakdown-tab::after {content:"▴";}
        .dp-goat-breakdown-heading > span {font-size:11px;color:var(--dp-muted);}
        .dp-goat-breakdown-body {padding:14px;display:grid;gap:14px;font-variant-numeric:tabular-nums;}
        .dp-goat-breakdown-row {display:grid;gap:5px;min-width:0;}
        .dp-goat-breakdown-line {display:flex;justify-content:space-between;align-items:baseline;gap:10px;}
        .dp-goat-breakdown-line strong {font-size:12px;line-height:1.35;font-weight:650;color:var(--dp-ink);}
        .dp-goat-breakdown-line b {font-size:13px;color:var(--dp-ink);white-space:nowrap;}
        .dp-goat-breakdown-track {height:7px;border-radius:999px;background:var(--dp-line);overflow:hidden;}
        .dp-goat-breakdown-bar {height:100%;border-radius:999px;background:#487653;}
        .dp-goat-breakdown-title-bar {background:var(--dp-gold);}
        .dp-goat-breakdown-meta {display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;color:var(--dp-muted);font-size:10px;line-height:1.4;}
        .dp-goat-breakdown-total {display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid var(--dp-line);padding-top:12px;color:var(--dp-ink);font-size:13px;}
        .dp-goat-breakdown-total b {font-size:20px;color:var(--dp-gold);}
        @media(max-width:450px){.dp-goat-breakdown-heading{padding:8px 12px;}.dp-goat-breakdown-body{padding:12px;}.dp-goat-breakdown-heading .dp-goat-breakdown-tab{font-size:10px;}}
      `}</style>
    </HomeCategory>
  );
}

function GoatOwnerCard({
  owner,
  rank,
  currentSeason,
}) {
  const limitedHistory = owner.seasons <= 2;

  const historyText =
    owner.seasons === 0
      ? "No league history"
      : limitedHistory
        ? `${owner.seasons} season${
            owner.seasons === 1 ? "" : "s"
          } · Limited league history`
        : `${owner.firstSeason}–${owner.lastSeason}`;

  return (
    <HomeCategory category={"owner-"+owner.id} preferenceScope="goat" className="dp-directory-owner dp-goat-row">
      <summary className="dp-directory-row dp-goat-directory-row dp-home-category-toggle">
        <span className={"dp-directory-rank"+(rank===1?" dp-directory-rank-first":"")}>{rank===1?"👑":"#"+rank}</span>
        <div className="dp-directory-name"><strong>{owner.name}</strong><small>{owner.seasons} seasons · {owner.championships} {owner.championships===1?"title":"titles"}</small></div>
        <div className="dp-directory-stat dp-directory-title"><small>GOAT POINTS</small><b>{owner.goatScore}</b></div>
      </summary>
      <article className="owner-card dp-directory-detail">
      {/* HEADER */}

      <div className="owner-card-top">
        <div>
          <span className="owner-status">
            {rank === 1
              ? "👑 THE GOAT · #1 ALL-TIME"
              : `#${rank} ALL-TIME`}
          </span>

          <h3>{owner.name}</h3>

          <p className="owner-team-name">
            {historyText}
          </p>
        </div>

        <div className="owner-title-count">
          <span style={{ marginTop: 0, marginBottom: 4 }}>GOAT POINTS</span>
          <strong>{owner.goatScore}</strong>
        </div>
      </div>


      {/* CAREER LONGEVITY AND REGULAR SEASON */}

      <div className="owner-record" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
        <div>
          <span>SEASONS</span>
          <strong style={{ marginTop: "auto" }}>{owner.seasons}</strong>
        </div>

        <div style={{ borderRight: "1px solid var(--dp-line)" }}>
          <span style={{ fontSize: "0.5rem", lineHeight: 1.25, letterSpacing: "0.04em", maxWidth: "100%", overflowWrap: "anywhere" }}>
            REGULAR SEASON RECORD
          </span>

          <strong style={{ marginTop: "auto" }}>
            {formatRecord(
              owner.wins,
              owner.losses,
              owner.ties
            )}
          </strong>
        </div>

        <div>
          <span>WIN %</span>

          <strong style={{ marginTop: "auto" }}>
            {owner.winPct.toFixed(1)}%
          </strong>
        </div>
      </div>

      {/* PLAYOFF RECORD: ONLY SEMIFINALS AND CHAMPIONSHIP GAMES */}

      <div className="owner-record">
        <div>
          <span>PLAYOFF RECORD</span>
          <strong style={{ marginTop: "auto" }}>{formatRecord(owner.playoffWins, owner.playoffLosses, owner.playoffTies)}</strong>
        </div>
        <div>
          <span>PLAYOFF WIN %</span>
          <strong style={{ marginTop: "auto" }}>{getWinPct(owner.playoffWins, owner.playoffLosses, owner.playoffTies).toFixed(1)}%</strong>
        </div>
      </div>

      {/* POSTSEASON ACHIEVEMENTS */}

      <div className="owner-stats-grid">
        <div>
          <span>Titles</span>
          <strong style={{ marginTop: "auto" }}>{owner.championships}</strong>
        </div>

        <div>
          <span>Finals</span>
          <strong style={{ marginTop: "auto" }}>{owner.finalsAppearances}</strong>
        </div>

        <div>
          <span>Playoffs</span>
          <strong style={{ marginTop: "auto" }}>{owner.playoffAppearances}</strong>
        </div>

        <div>
          <span style={{ fontSize: "0.5rem", lineHeight: 1.25, maxWidth: "100%", overflowWrap: "anywhere" }}>
            Semifinal/<wbr />Championship Wins
          </span>

          <strong style={{ marginTop: "auto" }}>
            {owner.qualifyingPlayoffWins}
          </strong>
        </div>
      </div>

      {/* FOOTER */}

      <GoatPointsBreakdown owner={owner} currentSeason={currentSeason} />
    </article>
    </HomeCategory>
  );
}

// ======================================================
// GOAT SCORING FORMULA
// ======================================================

function ScoringCard() {
  const categories = [
    {
      points: GOAT_POINTS.REGULAR_WIN,
      label: "Regular-Season Win",
    },
    {
      points: GOAT_POINTS.PLAYOFF_APPEARANCE,
      label: "Playoff Appearance",
    },
    {
      points: GOAT_POINTS.PLAYOFF_WIN,
      label: "Playoff Win",
      description: "Semifinals and Championship",
    },
    {
      points: GOAT_POINTS.CHAMPIONSHIP_APPEARANCE,
      label: "Finals Appearance",
    },
    {
      points: GOAT_POINTS.CHAMPIONSHIP,
      label: "Championship Title",
    },
    {points:GOAT_POINTS.THIRD_PLACE_WIN,label:"Third-Place Game Win"},
    {points:GOAT_POINTS.REGULAR_POINTS_LEADER,label:"Regular-Season Points Leader"},
    {points:GOAT_POINTS.BEST_REGULAR_RECORD,label:"Best Regular-Season Record"},
  ];

  return (
    <article className="owner-card">
      <div className="owner-card-top">
        <div>
          <span className="owner-status">
            HOW THE RANKINGS WORK
          </span>

          <h3>GOAT Score</h3>

          <p className="owner-team-name">
            A points-based ranking that rewards
            regular-season success, playoff victories,
            championship appearances, and titles.
          </p>
        </div>
      </div>

      <div className="goat-formula-grid">
        {categories.map((category) => (
          <div
            key={category.label}
            className="goat-formula-item"
          >
            <strong>
              +{category.points}
            </strong>

            <span className="goat-formula-label">
              {category.label}
            </span>

            {category.description && (
              <span className="goat-formula-description">
                ({category.description})
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="goat-formula-footer">
        Points are cumulative. Only semifinal and
        championship victories earn playoff-win points.
        Third-place victories earn a separate +2 bonus; consolation victories earn zero GOAT points. The two regular-season bonuses are awarded only after the regular season is complete, starting in 2014. Best record uses winning percentage, then points for; exact ties share the full bonus.
      </div>

      <style>{`
        .goat-formula-grid {
          display: grid;
          grid-template-columns:
            repeat(4, minmax(0, 1fr));
          grid-auto-rows: 1fr;
          gap: 10px;
          padding: 20px;
        }

        .goat-formula-item {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-width: 0;
          min-height: 115px;
          padding: 18px 10px;
          background: var(--dp-raised);
          border: 1px solid var(--dp-deep-line);
          border-radius: 12px;
          text-align: center;
        }

        .goat-formula-item strong {
          color: var(--dp-gold);
          font-size: 28px;
          font-weight: 900;
          line-height: 1.1;
          margin-bottom: 10px;
        }

        .goat-formula-label {
          color: var(--dp-ink);
          font-size: 12px;
          font-weight: 750;
          line-height: 1.35;
        }

        .goat-formula-description {
          color: var(--dp-muted);
          font-size: 10px;
          line-height: 1.4;
          margin-top: 5px;
        }

        .goat-formula-footer {
          border-top: 1px solid var(--dp-line);
          padding: 16px 20px;
          color: var(--dp-muted);
          font-size: 12px;
          line-height: 1.6;
          text-align: center;
        }

        @media (max-width: 850px) {
          .goat-formula-grid {
            grid-template-columns:
              repeat(2, minmax(0, 1fr));
          }

        }

        @media (max-width: 450px) {
          .goat-formula-grid {
            gap: 8px;
            padding: 12px;
          }

          .goat-formula-item {
            min-height: 105px;
            padding: 12px 7px;
          }

          .goat-formula-item strong {
            font-size: 25px;
          }

          .goat-formula-label {
            font-size: 11px;
          }
        }
      `}</style>
    </article>
  );
}

// ======================================================
// MAIN GOAT PAGE
// ======================================================

export default async function GoatPage() {
  let leagueData;

  try {
    leagueData = await getLeagueData();
  } catch (error) {
    return (
      <main className="page-shell">
        <header className="site-header">
          <div className="site-title">
            <Link href="/">
              <strong>
                DIRTY P FANTASY FOOTBALL
              </strong>
            </Link>

            <span>
              THE LEAGUE ARCHIVE · EST. 2014
            </span>
          </div>
        </header>

        <section className="owners-section">
          <article className="owner-card">
            <div className="owner-card-top">
              <div>
                <span className="owner-status">
                  DATA ERROR
                </span>

                <h3>GOAT Rankings</h3>

                <p className="owner-team-name">
                  {error?.message ||
                    "Unable to load league data."}
                </p>
              </div>
            </div>
          </article>
        </section>
      </main>
    );
  }

  const {
    currentSeason,
    owners = [],
    matchups = [],
    seasonResults = [],
    completedCurrentMatchups = [],
    unmatchedEspnOwners = [],
  } = leagueData;

  // ====================================================
  // CURRENT COMPLETED WEEK
  // ====================================================

  const completedWeeks = completedCurrentMatchups
    .filter(
      (game) =>
        game.completed === true ||
        game.is_final === true ||
        String(game.status || "")
          .toUpperCase() === "FINAL"
    )
    .map((game) => Number(game.matchup_period))
    .filter(
      (week) =>
        Number.isFinite(week) && week > 0
    );

  const latestCompletedWeek = completedWeeks.length
    ? Math.max(...completedWeeks)
    : 0;

  // ====================================================
  // COMPLETED MATCHUPS
  // ====================================================

  const completedKeys = new Set(
    completedCurrentMatchups
      .filter(
        (game) =>
          game.completed === true ||
          game.is_final === true ||
          String(game.status || "")
            .toUpperCase() === "FINAL"
      )
      .map(getGameKey)
  );

  // Historical games come from Supabase.
  // Completed current-season games come from ESPN.
  // Use both without including unfinished matchups.

  const completedGames = matchups.filter(
    (game) =>
      isCompletedGame(
        game,
        currentSeason,
        completedKeys
      )
  );

  // ====================================================
  // ACTUAL SEMIFINAL / CHAMPIONSHIP VICTORIES
  //
  // These exact counts power BOTH:
  //
  // - Each owner's displayed win statistic
  // - Each owner's GOAT playoff-win points
  // ====================================================

  const qualifyingWins = calculateQualifyingWins(
    completedGames
  );

  // Actual playoff records: all completed playoff-bracket
  // games, including third-place. This intentionally uses
  // different eligibility than GOAT playoff-win points.
  const completedPlayoffGames = new Map();
  for (const game of matchups) {
    if (
      isPlayoffRecordGame(game) &&
      isCompletedForPlayoffRecord(game, currentSeason)
    ) {
      completedPlayoffGames.set(canonicalGameKey(game), game);
    }
  }

  const playoffRecords = new Map();
  for (const game of completedPlayoffGames.values()) {
    const homeId = Number(game.home_owner_id);
    const awayId = Number(game.away_owner_id);
    if (!homeId || !awayId || homeId === awayId) continue;

    const winner = getWinnerOwnerId(game);
    for (const ownerId of [homeId, awayId]) {
      const record = playoffRecords.get(ownerId) || {
        wins: 0, losses: 0, ties: 0
      };
      if (winner === null) record.ties++;
      else if (winner === ownerId) record.wins++;
      else record.losses++;

      playoffRecords.set(ownerId, record);
    }
  }

  // ====================================================
  // BUILD OWNER STATISTICS
  // ====================================================

  const regularSeasonThroughYear = regularSeasonAwardCutoff(leagueData);
  const regularBonuses = regularSeasonBonuses(seasonResults, regularSeasonThroughYear);
  const thirdPlaceWins = thirdPlaceWinsByOwner(completedGames);
  const rankings = owners.map((owner) => {
    const ownerId = Number(owner.id);

    const ownerSeasons = seasonResults.filter(
      (season) =>
        Number(season.owner_id) === ownerId
    );

    // REGULAR-SEASON RECORD

    const wins = ownerSeasons.reduce(
      (total, season) =>
        total + num(season.wins),
      0
    );

    const losses = ownerSeasons.reduce(
      (total, season) =>
        total + num(season.losses),
      0
    );

    const ties = ownerSeasons.reduce(
      (total, season) =>
        total + num(season.ties),
      0
    );

    const pointsFor = ownerSeasons.reduce(
      (total, season) =>
        total + num(season.points_for),
      0
    );

    // POSTSEASON APPEARANCES

    const playoffAppearances =
      ownerSeasons.filter(
        (season) =>
          Boolean(season.playoff_appearance)
      ).length;

    const finalsAppearances =
      ownerSeasons.filter(
        (season) =>
          Boolean(season.championship_appearance)
      ).length;

    const championships =
      ownerSeasons.filter(
        (season) =>
          Boolean(season.champion)
      ).length;

    // QUALIFYING PLAYOFF WINS

    const ownerQualifyingWins =
      qualifyingWins.get(ownerId) || {
        semifinalWins: 0,
        championshipWins: 0,
        total: 0,
      };

    const semifinalWins =
      ownerQualifyingWins.semifinalWins;

    const championshipGameWins =
      ownerQualifyingWins.championshipWins;

    const qualifyingPlayoffWins =
      semifinalWins + championshipGameWins;

    const playoffRecord = playoffRecords.get(ownerId) || {wins:0,losses:0,ties:0};

    // CAREER SEASONS

    const seasonYears = ownerSeasons
      .map((season) =>
        Number(season.season_year)
      )
      .filter(Number.isFinite);

    const seasons = new Set(seasonYears).size;

    const hasCurrentSeason =
      seasonYears.includes(
        Number(currentSeason)
      );

    const firstSeason = seasonYears.length
      ? Math.min(...seasonYears)
      : null;

    const lastSeason = seasonYears.length
      ? Math.max(...seasonYears)
      : null;

    const winPct = getWinPct(wins, losses, ties);

    // ==================================================
    // GOAT POINTS
    // ==================================================

    const regularWinPoints =
      wins * GOAT_POINTS.REGULAR_WIN;

    const playoffAppearancePoints =
      playoffAppearances *
      GOAT_POINTS.PLAYOFF_APPEARANCE;

    const playoffWinPoints =
      qualifyingPlayoffWins *
      GOAT_POINTS.PLAYOFF_WIN;

    const finalsPoints =
      finalsAppearances *
      GOAT_POINTS.CHAMPIONSHIP_APPEARANCE;

    const championshipPoints =
      championships *
      GOAT_POINTS.CHAMPIONSHIP;

    const bonus = regularBonuses.get(ownerId) || {pointsLeaderYears:[],bestRecordYears:[]};
    const pointsLeaderBonus = bonus.pointsLeaderYears.length * GOAT_POINTS.REGULAR_POINTS_LEADER;
    const bestRecordBonus = bonus.bestRecordYears.length * GOAT_POINTS.BEST_REGULAR_RECORD;
    const thirdPlaceCount = thirdPlaceWins.get(ownerId) || 0;
    const thirdPlacePoints = thirdPlaceCount * GOAT_POINTS.THIRD_PLACE_WIN;
    const goatScore =
      regularWinPoints +
      playoffAppearancePoints +
      playoffWinPoints +
      finalsPoints +
      championshipPoints + pointsLeaderBonus + bestRecordBonus + thirdPlacePoints;

    return {
      id: owner.id,
      name: owner.name,

      wins,
      losses,
      ties,
      pointsFor,
      winPct,

      playoffAppearances,
      finalsAppearances,
      championships,

      semifinalWins,
      championshipGameWins,
      qualifyingPlayoffWins,
      playoffWins: playoffRecord.wins,
      playoffLosses: playoffRecord.losses,
      playoffTies: playoffRecord.ties,

      seasons,
      hasCurrentSeason,
      firstSeason,
      lastSeason,

      regularWinPoints,
      playoffAppearancePoints,
      playoffWinPoints,
      finalsPoints,
      championshipPoints,

      goatScore,
      ...bonus,
      thirdPlaceCount,
      thirdPlacePoints,
      pointsLeaderBonus,
      bestRecordBonus,
    };
  });

  const rankingTimeline = historicalGoatTimeline({
    owners, seasonResults, completedGames, regularSeasonThroughYear,
  });

  // Only compare finalized year-end snapshots; never label a partial season final.
  const completedChampion = getCompletedSeasonChampion(leagueData);
  const previousSnapshot = rankingTimeline.snapshots.find(s=>s.year===currentSeason-1);
  const finalSnapshot = rankingTimeline.snapshots.find(s=>s.year===currentSeason);
  const seasonReview = completedChampion?.season === currentSeason && previousSnapshot && finalSnapshot ? (() => {
    const previous = new Map(previousSnapshot.rankings.map(o=>[o.ownerId,o]));
    const rows = finalSnapshot.rankings.map(o=>{
      const before=previous.get(o.ownerId);
      return {...o, previousRank:before?.rank ?? null, previousScore:before?.score ?? 0,
        movement:before ? before.rank-o.rank : null, gained:o.score-(before?.score ?? 0)};
    });
    const movers=rows.filter(o=>o.movement!==null);
    const riser=[...movers].sort((a,b)=>b.movement-a.movement||b.gained-a.gained)[0];
    const faller=[...movers].sort((a,b)=>a.movement-b.movement||a.gained-b.gained)[0];
    const scorer=[...rows].sort((a,b)=>b.gained-a.gained||a.rank-b.rank)[0];
    const oldLeader=previousSnapshot.rankings[0], leader=rows[0];
    return {rows,riser,faller,scorer,oldLeader,leader,changed:movers.filter(o=>o.movement!==0).length};
  })() : null;

  // ====================================================
  // RANK OWNERS
  // ====================================================

  rankings.sort((a, b) => {
    if (b.goatScore !== a.goatScore) {
      return b.goatScore - a.goatScore;
    }

    if (b.championships !== a.championships) {
      return b.championships - a.championships;
    }

    if (
      b.finalsAppearances !==
      a.finalsAppearances
    ) {
      return (
        b.finalsAppearances -
        a.finalsAppearances
      );
    }

    if (
      b.qualifyingPlayoffWins !==
      a.qualifyingPlayoffWins
    ) {
      return (
        b.qualifyingPlayoffWins -
        a.qualifyingPlayoffWins
      );
    }

    if (b.wins !== a.wins) {
      return b.wins - a.wins;
    }

    if (
      b.playoffAppearances !==
      a.playoffAppearances
    ) {
      return (
        b.playoffAppearances -
        a.playoffAppearances
      );
    }

    if (b.winPct !== a.winPct) {
      return b.winPct - a.winPct;
    }

    if (b.pointsFor !== a.pointsFor) {
      return b.pointsFor - a.pointsFor;
    }

    return a.name.localeCompare(b.name);
  })

  const activeIds = new Set((leagueData.currentTeams||[]).map(t=>Number(t.owner_id)));
  const comparePairs = {};
  const consolationByOwner = new Map();
  const seenCompareGames = new Set();
  for (const game of completedGames) {
    const home=num(game.home_owner_id),away=num(game.away_owner_id);
    if(!home||!away||home===away)continue;
    const key=canonicalGameKey(game);
    if(seenCompareGames.has(key))continue;
    const low=Math.min(home,away),high=Math.max(home,away);
    const result=gameResult(game,low);
    if(!result)continue;
    seenCompareGames.add(key);
    const type=gameType(game),field=result.toLowerCase();
    const pair=comparePairs[low+":"+high] ||= {all:{w:0,l:0,t:0},regular:{w:0,l:0,t:0},playoff:{w:0,l:0,t:0},consolation:{w:0,l:0,t:0}};
    pair.all[field]++;
    pair[type][field]++;
    if(type==="consolation")for(const id of [low,high]){
      const stats=consolationByOwner.get(id)||{w:0,l:0,t:0};
      const ownField=id===low?field:field==="w"?"l":field==="l"?"w":"t";
      stats[ownField]++;
      consolationByOwner.set(id,stats);
    }
  }
  const compareOwners=rankings.map((owner,index)=>({
    ...owner,active:activeIds.has(Number(owner.id)),goatRank:index+1,
    titles:owner.championships,finals:owner.finalsAppearances,
    firstYear:owner.firstSeason,lastYear:owner.lastSeason,
    playoff:{w:owner.playoffWins,l:owner.playoffLosses,t:owner.playoffTies},
    consolation:consolationByOwner.get(Number(owner.id))||{w:0,l:0,t:0},
    thirdPlaceWins:owner.thirdPlaceCount
  }));
;

  // ====================================================
  // PAGE RENDER
  // ====================================================

  return (
    <main className="page-shell">

      {/* SITE HEADER */}

      <header className="site-header">
        <div className="site-title">
          <Link href="/">
            <strong>
              DIRTY P FANTASY FOOTBALL
            </strong>
          </Link>

          <span>
            THE LEAGUE ARCHIVE · EST. 2014
          </span>
        </div>
      </header>

      {/* HERO */}

      <section className="owners-hero">
        <div>
          <p className="eyebrow">
            LIVE ALL-TIME RANKINGS
          </p>

          <h1>GOAT Rankings</h1>

          <p>
            Every Dirty P owner ranked by career
            success, championships, postseason
            performance, and sustained winning.
          </p>
        </div>

        <div className="owners-count">
          <strong>{rankings.length}</strong>
          <span>RANKED OWNERS</span>
        </div>
      </section>

      {/* PAGE NAVIGATION */}

      <nav className="page-nav">
        <Link href="/">
          ← Home
        </Link>

        <span>
          {latestCompletedWeek > 0
            ? `Through ${currentSeason} Week ${latestCompletedWeek}${leagueData.regularSeasonLiveSettled ? " · pending ESPN verification" : ""}`
            : `${currentSeason} Season`}
        </span>
      </nav>

      {/* ESPN OWNER MAPPING WARNING */}

      {unmatchedEspnOwners.length > 0 && (
        <section className="owners-section">
          <article className="owner-card">
            <div className="owner-card-top">
              <div>
                <span className="owner-status">
                  ESPN OWNER MATCH WARNING
                </span>

                <h3>
                  Some current owners could not be matched
                </h3>

                <p className="owner-team-name">
                  {unmatchedEspnOwners
                    .map(
                      (owner) =>
                        `${owner.ownerName} (${owner.teamName})`
                    )
                    .join(", ")}
                </p>
              </div>
            </div>
          </article>
        </section>
      )}

      <HomeCategory category="scoring" preferenceScope="goat" className="owners-section">
        <summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">THE FORMULA</p><h2>GOAT Scoring System</h2></div></summary>
        <ScoringCard />
      </HomeCategory>

      {seasonReview && (
        <HomeCategory category={"season-review-"+currentSeason} preferenceScope="goat" className="owners-section" id="season-ranking-review">
          <summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">{currentSeason} SEASON IN REVIEW</p><h2>How the GOAT Rankings Changed</h2></div><span>{currentSeason-1} → {currentSeason}</span></summary>
          <article className="owner-card" style={{padding:16}}>
            <p><strong>{seasonReview.leader.name}</strong> {seasonReview.oldLeader.ownerId===seasonReview.leader.ownerId ? "remained No. 1" : "took over No. 1 from "+seasonReview.oldLeader.name}. {seasonReview.changed} returning owners changed rank. {seasonReview.scorer.name} gained the most GOAT points (+{seasonReview.scorer.gained}).</p>
            {seasonReview.riser?.movement>0 && <p><strong>Biggest climb:</strong> {seasonReview.riser.name}, #{seasonReview.riser.previousRank} → #{seasonReview.riser.rank} (up {seasonReview.riser.movement}).</p>}
            {seasonReview.faller?.movement<0 && <p><strong>Biggest drop:</strong> {seasonReview.faller.name}, #{seasonReview.faller.previousRank} → #{seasonReview.faller.rank} (down {Math.abs(seasonReview.faller.movement)}).</p>}
            <div style={{overflowX:"auto",marginTop:12}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13,whiteSpace:"nowrap"}}>
              <thead><tr>{["Owner",(currentSeason-1)+" rank",currentSeason+" rank","Change","GOAT pts gained"].map(label=><th key={label} style={{textAlign:label==="Owner"?"left":"right",padding:"10px 6px",borderBottom:"1px solid var(--dp-line)"}}>{label}</th>)}</tr></thead>
              <tbody>{seasonReview.rows.map(o=><tr key={o.ownerId}>
                <td style={{padding:"9px 6px",borderBottom:"1px solid var(--dp-line)"}}><Link href={`/owners/${o.ownerId}`}>{o.name}</Link></td>
                <td style={{textAlign:"right",padding:6}}>{o.previousRank==null?"—":"#"+o.previousRank}</td>
                <td style={{textAlign:"right",padding:6,fontWeight:700}}>#{o.rank}</td>
                <td style={{textAlign:"right",padding:6,color:o.movement>0?"#24743e":o.movement<0?"#b74848":"var(--dp-muted)"}}>{o.movement==null?"New":o.movement>0?"↑ "+o.movement:o.movement<0?"↓ "+Math.abs(o.movement):"—"}</td>
                <td style={{textAlign:"right",padding:6,fontWeight:700}}>{o.gained>=0?"+":""}{o.gained}</td>
              </tr>)}</tbody>
            </table></div>
            <p style={{fontSize:11,color:"var(--dp-muted)",marginTop:12}}>Both snapshots use the existing GOAT scoring formula and official completed season results. Rank movement includes all ranked owners.</p>
          </article>
        </HomeCategory>
      )}

      <HomeCategory category="compare-owners" preferenceScope="goat" className="owners-section" id="compare-owners">
        <summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">HEAD TO HEAD</p><h2>Compare Owners</h2></div></summary>
        <OwnerComparison owners={compareOwners} pairs={comparePairs} />
      </HomeCategory>

      {/* COMPLETE GOAT RANKINGS SECOND */}

      <section className="owners-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">
              ALL-TIME ORDER
            </p>

            <h2>Complete GOAT Rankings</h2>
          </div>

          <Link
            href="/goat/history"
            className="dp-goat-history-link"
          >
            <span aria-hidden="true">↗</span> View Ranking History
          </Link>
        </div>

        <div className="dp-directory-list">
          {rankings.map((owner, index) => (
            <GoatOwnerCard
              key={owner.id}
              owner={owner}
              rank={index + 1}
              currentSeason={currentSeason}
            />
          ))}
        </div>
      </section>

      <FranchiseStock stocks={buildFranchiseStock(leagueData)} />

      {/* FOOTER */}

      <footer className="site-footer">
        <strong>
          Dirty P Fantasy Football
        </strong>

        <span>
          The League Archive · Est. 2014
        </span>

        <p>
          Independent fantasy league archive.
          Not affiliated with or endorsed by ESPN.
        </p>
      </footer>
    </main>
  );
}
