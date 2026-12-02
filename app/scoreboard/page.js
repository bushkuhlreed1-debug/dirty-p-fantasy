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
        <p className="dp-all-stars-note">{prize} goes to the highest scorer each completed regular-season week. Mark each prize paid after checking your payment history. Payment status is saved in this browser.</p>
        {awards.length ? (
          <div className="weekly-payout-scroll">
          <table className="dp-all-stars-table" aria-label="Weekly payout winners">
            <thead><tr><th scope="col">Week</th><th scope="col">Owner</th><th scope="col">Points</th><th scope="col">Prize</th><th scope="col">Status</th></tr></thead>
            <tbody>{awards.map(award => (
              <tr key={award.week}>
                <th scope="row">{award.week}</th>
                <td>{winnerNames(award)}</td>
                <td>{award.points.toFixed(2)}</td>
                <td>{award.winnerIds.length === 1 ? prize : "Tie pending"}</td>
                <td>{award.winnerIds.length === 1 ? (
                  <PayoutStatus season={award.year} week={award.week} ownerId={award.winnerIds[0]} />
                ) : "Pending"}</td>
              </tr>
            ))}</tbody>
          </table>
          </div>
        ) : <p>No completed weekly awards yet.</p>}
      </section>
    </main>
  );
}
