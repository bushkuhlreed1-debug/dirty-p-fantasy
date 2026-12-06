import Link from "next/link";
import { redirect } from "next/navigation";
import { regularSeasonFinished } from "../../lib/regularSeasonFinished";
import { connection } from "next/server";
import { getLeagueData } from "../../lib/leagueData";
import { getCachedPlayoffScenarios } from "../../lib/cachedPlayoffScenarios";
import ScenarioSimulator from "./ScenarioSimulator";

const n = (value) => {
  if (value === null || value === undefined || value === "") {
    return 0;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

function isFinal(game) {
  return (
    game?.completed === true ||
    game?.is_final === true ||
    String(game?.status || "").toUpperCase() === "FINAL" ||
    ["HOME", "AWAY", "TIE"].includes(
      String(game?.winner || "").toUpperCase()
    )
  );
}

export default async function PlayoffScenariosPage({ searchParams }) {
  const params = await searchParams;
  const initialOwner = typeof params?.owner === "string" ? params.owner : "";
  await connection();
  let league;

  try {
    league = await getLeagueData();
  } catch (error) {
    return (
      <main className="page-shell">
        <h1>Playoff Scenarios</h1>
        <p>Unable to load league data.</p>
        <Link href="/">← Back Home</Link>
      </main>
    );
  }

  if (regularSeasonFinished(league)) redirect("/");

  const {
    currentSeason = 2026,
    currentWeek = 1,
    playoffTeamCount = 4,
    playoffSeedingRule = "",
    completedCurrentMatchups = [],
    owners = [],
    currentTeams = [],
    currentSeasonMatchups = [],
  } = league;

  const ownerMap = new Map(
    owners.map((owner) => [n(owner.id), owner.name])
  );

  const teams = currentTeams
    .map((team) => {
      const ownerId = n(team.owner_id ?? team.ownerId);

      return {
        ownerId,
        ownerName:
          ownerMap.get(ownerId) ||
          team.owner_name ||
          team.ownerName ||
          "Unknown Owner",

        teamName:
          team.team_name ||
          team.teamName ||
          "Unknown Team",

        divisionId:
          team.division_id ??
          team.divisionId ??
          null,

        divisionName:
          team.division_name ??
          team.divisionName ??
          null,

        wins: n(team.wins),
        losses: n(team.losses),
        ties: n(team.ties),

        pointsFor: n(
          team.points_for ?? team.pointsFor
        ),

        pointsAgainst: n(
          team.points_against ?? team.pointsAgainst
        ),

        seed: n(
          team.playoff_seed ??
          team.playoffSeed ??
          team.seed
        ),
        espnPlayoffPct: team.espn_playoff_pct ?? null,
      };
    })
    .filter((team) => team.ownerId > 0)
    .sort((a, b) => a.ownerId - b.ownerId);

  const validOwnerIds = new Set(
    teams.map((team) => team.ownerId)
  );

  const remaining = new Map();

  for (const game of currentSeasonMatchups) {
    const week = n(game.matchup_period);
    const homeId = n(game.home_owner_id);
    const awayId = n(game.away_owner_id);

    if (
      week < n(currentWeek) ||
      isFinal(game) ||
      game.is_playoff === true ||
      game.is_consolation === true ||
      game.matchup_type === "playoff" ||
      game.matchup_type === "consolation" ||
      !validOwnerIds.has(homeId) ||
      !validOwnerIds.has(awayId) ||
      homeId === awayId
    ) {
      continue;
    }

    const id = [
      currentSeason,
      week,
      Math.min(homeId, awayId),
      Math.max(homeId, awayId),
    ].join("-");

    remaining.set(id, {
      id,
      week,
      homeId,
      awayId,
    });
  }

  const games = [...remaining.values()].sort(
    (a, b) =>
      a.week - b.week ||
      a.homeId - b.homeId ||
      a.awayId - b.awayId
  );
  const scenarios = await getCachedPlayoffScenarios(
    teams.map(({ ownerId, ownerName, divisionId, wins, losses, ties, pointsFor, espnPlayoffPct }) => ({
      ownerId, ownerName, divisionId, wins, losses, ties, pointsFor, espnPlayoffPct,
    })),
    games,
    n(playoffTeamCount) || 4,
    n(currentSeason),
    n(currentWeek)
  );

  return (
    <main className="page-shell">
      <header className="site-header">
        <div className="site-title">
          <Link href="/">
            <strong>DIRTY P FANTASY FOOTBALL</strong>
          </Link>
          <span>THE LEAGUE ARCHIVE · EST. 2014</span>
        </div>
      </header>

      <section className="owners-hero">
        <div>
          <p className="eyebrow">
            {currentSeason} POSTSEASON
          </p>

          <h1>Playoff Scenarios</h1>

          <p>
            See the playoff odds, choose future
            winners, and find out which results
            matter most to every owner.
          </p>
        </div>

        <div className="owners-count">
          <strong>{playoffTeamCount}</strong>
          <span>PLAYOFF SPOTS</span>
        </div>
      </section>

      <nav className="page-nav">
        <Link href="/">← Back to Standings</Link>
        <span>Week {currentWeek}</span>
      </nav>

      <ScenarioSimulator
        key={initialOwner}
        initialOwner={validOwnerIds.has(Number(initialOwner)) ? String(Number(initialOwner)) : ""}
        scenarios={scenarios}
        teams={teams}
        games={games}
        currentWeek={n(currentWeek)}
        playoffCount={n(playoffTeamCount) || 4}
        completedGames={completedCurrentMatchups}
        seedingRule={playoffSeedingRule}
      />

      <footer className="site-footer">
        <strong>Dirty P Fantasy Football</strong>
        <span>The League Archive · Est. 2014</span>
        <p>
          Independent fantasy league archive.
          Not affiliated with or endorsed by ESPN.
        </p>
      </footer>
    </main>
  );
}
