// Qualification projections stop when ESPN advances beyond the regular season,
// or when every mapped team has a final matchup in the final regular-season week.
export function regularSeasonFinished(league) {
  const end = Number(league.regularSeasonMatchupCount);
  if (!Number.isInteger(end) || end <= 0) return false;
  if (Number(league.currentWeek) > end) return true;
  const ids = new Set((league.currentTeams || []).map(t => Number(t.owner_id)));
  if (ids.size < 2 || ids.has(0) || ids.has(NaN) || league.unmatchedEspnOwners?.length) return false;
  const finalTeams = new Set();
  for (const g of league.currentSeasonMatchups || []) {
    if (Number(g.matchup_period) !== end || g.is_playoff || g.is_consolation) continue;
    const home = Number(g.home_owner_id), away = Number(g.away_owner_id);
    if (!ids.has(home) || !ids.has(away) || home === away) continue;
    const final = g.completed === true || g.is_final === true ||
      String(g.status || "").toUpperCase() === "FINAL" ||
      ["HOME", "AWAY", "TIE"].includes(String(g.winner || "").toUpperCase());
    if (final) { finalTeams.add(home); finalTeams.add(away); }
  }
  return finalTeams.size === ids.size;
}
