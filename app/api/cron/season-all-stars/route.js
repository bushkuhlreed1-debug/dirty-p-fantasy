import { revalidateTag } from "next/cache";
import { getEspnLeague } from "../../../../lib/espn";
import { savedPlayerWeeks, readPlayerWeek } from "../../../../lib/playerWeekArchive";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const now = new Date();
  const league = await getEspnLeague();
  const season = league.season;
  const key = `regular-season-all-stars:${season}`;
  const saved = await supabaseAdmin.from("notification_state").select("state_key").eq("state_key", key).maybeSingle();
  if (saved.error) throw saved.error;
  if (saved.data) return Response.json({ season, status: "published" });

  const weeks = [];
  for (let period = 1; period <= league.regularSeasonMatchupCount; period++) {
    const games = league.matchups.filter(game => !game.isPlayoff && game.matchupPeriod === period);
    if (games.length !== 5 || new Set(games.flatMap(g=>[g.homeEspnTeamId,g.awayEspnTeamId])).size!==10 || games.some(game => !game.completed)) {
      return Response.json({ season, status: "regular season in progress" });
    }
    const teamIds = games.flatMap(game => [game.homeEspnTeamId, game.awayEspnTeamId]);
    for (const week of league.scoringPeriodsByMatchup[period] ?? [period]) weeks.push({ week, period, teamIds });
  }

  const savedWeeks=await savedPlayerWeeks(season);
  const missing=weeks.filter(w=>!savedWeeks.has(Number(w.week))).map(w=>w.week);
  if(missing.length)return Response.json({season,status:"awaiting verified weekly archive",missing});
  const totals=new Map();
  for(const {week} of weeks){
    const rows=await readPlayerWeek(season,Number(week));
    if(rows.length!==savedWeeks.get(Number(week)))throw Error("Archived Week "+week+" row count mismatch");
    for(const p of rows){
      const playerKey=p.owner_id+":"+p.espn_player_id;
      const row=totals.get(playerKey)??{season_year:season,owner_id:p.owner_id,espn_player_id:p.espn_player_id,player_name:p.player_name,position:p.position,dirty_p_team_name:p.dirty_p_team_name,started_points:0,games_started:0,best_week:null,best_week_points:null};
      const points=Number(p.fantasy_points);
      row.started_points=Math.round((row.started_points+points)*100)/100;
      row.games_started++;
      if(row.best_week_points===null||points>row.best_week_points){row.best_week_points=points;row.best_week=week;}
      totals.set(playerKey,row);
    }
  }
  const seasonRow = await supabaseAdmin.from("seasons").upsert({year:season},{onConflict:"year",ignoreDuplicates:true});
  if(seasonRow.error)throw seasonRow.error;
  const write = await supabaseAdmin.from("player_seasons").upsert([...totals.values()], {
    onConflict: "season_year,owner_id,espn_player_id",
  });
  if (write.error) throw write.error;
  revalidateTag("season-all-stars");
  const mark = await supabaseAdmin.from("notification_state").upsert({
    state_key: key, state_value: { weeks: weeks.length }, updated_at: now.toISOString(),
  }, { onConflict: "state_key" });
  if (mark.error) throw mark.error;
  return Response.json({ season, status: "published", weeks: weeks.length });
}
