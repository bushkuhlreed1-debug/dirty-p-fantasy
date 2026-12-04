import Link from "next/link";
import { getLeagueData } from "../../lib/leagueData";
import { buildWeeklyHighScores, formatHighScoreMoney, HIGH_SCORE_PRIZE } from "../../lib/weeklyHighScores";
import PayoutStatus from "./PayoutStatus";
import "./scoreboard.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Weekly Payout Winners | Dirty P" };

export default async function WeeklyPayoutWinners() {
  const league = await getLeagueData();
  const season = league.currentSeason;
  const owners = new Map(league.owners.map(owner => [Number(owner.id), owner.name]));
  const { awards } = buildWeeklyHighScores({ ...league, historicalMatchups: [] });
  awards.sort((a, b) => a.week - b.week);
  const prize = formatHighScoreMoney(HIGH_SCORE_PRIZE);
  const winnerNames = award => award.winnerIds.map(id => owners.get(id) ?? "Unknown owner").join(" & ");

  return (
    <main className="page-shell weekly-board">
      <section className="owners-hero">
        <div>
          <h1>Weekly Payout Winners</h1>
          <p>{season} season · Weekly high-score prizes</p>
        </div>
        <Link href="/">Back to Home →</Link>
      </section>
      <section className="owners-section">
        <p className="dp-all-stars-note">{prize} goes to the highest scorer each completed regular-season week. Mark payouts paid or unpaid, then tap Save Changes. Payment status is saved in this browser.</p>
        {awards.length ? (
          <PayoutStatus awards={awards.map(award=>({...award,winnerName:winnerNames(award)}))} prize={prize} />
        ) : <p>No completed weekly awards yet.</p>}
      </section>
    </main>
  );
}
