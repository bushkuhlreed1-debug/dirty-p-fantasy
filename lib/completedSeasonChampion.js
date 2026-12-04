// Dirty P plays two postseason rounds. Never crown a champion from a live
// score, provisional seed, or a partially completed final round.
export function getCompletedSeasonChampion(league) {
  const end = Number(league.regularSeasonMatchupCount);
  const season = Number(league.currentSeason);
  const teams = league.currentTeams || [];
  const ids = new Set(teams.map(t => Number(t.owner_id)));
  if (!Number.isInteger(end) || end <= 0 || !season || ids.size !== 10 ||
      teams.length !== ids.size || ids.has(0) || ids.has(NaN) ||
      league.unmatchedEspnOwners?.length) return null;
  const games = new Map();
  for (const g of league.currentSeasonMatchups || []) {
    if (Number(g.matchup_period) !== end + 2 || !(g.is_playoff || g.is_consolation)) continue;
    const home = Number(g.home_owner_id), away = Number(g.away_owner_id);
    if (!ids.has(home) || !ids.has(away) || home === away) continue;
    games.set([home, away].sort((a,b)=>a-b).join(":"), g);
  }
  const finalGames = [...games.values()];
  const participants = new Set(finalGames.flatMap(g => [Number(g.home_owner_id), Number(g.away_owner_id)]));
  if (finalGames.length !== 5 || participants.size !== ids.size ||
      finalGames.some(g => g.completed !== true)) return null;
  const titles = finalGames.filter(g => g.is_championship === true);
  if (titles.length !== 1) return null;
  const game = titles[0];
  const winner = String(game.winner || "").toUpperCase();
  if (winner !== "HOME" && winner !== "AWAY") return null;
  const ownerId = Number(winner === "HOME" ? game.home_owner_id : game.away_owner_id);
  const runnerUpId = Number(winner === "HOME" ? game.away_owner_id : game.home_owner_id);
  const officialChampion = (league.currentSeasonResults || []).filter(r => r.champion === true);
  if (officialChampion.length !== 1 || Number(officialChampion[0].owner_id) !== ownerId) return null;
  const owner = (league.owners || []).find(o => Number(o.id) === ownerId);
  if (!owner) return null;
  const runnerUp = (league.owners || []).find(o => Number(o.id) === runnerUpId);
  return { season, ownerId, name:owner.name, runnerUp:runnerUp?.name || null,
    teamName:teams.find(t=>Number(t.owner_id)===ownerId)?.team_name || null,
    winnerScore:winner==="HOME"?game.home_score:game.away_score,
    runnerUpScore:winner==="HOME"?game.away_score:game.home_score };
}
