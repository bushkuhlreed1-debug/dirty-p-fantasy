"use client";

import { useEffect, useState } from "react";

const keyFor = award => `dirty-p:payout:${award.year}:${award.week}`;
const legacyKeyFor = award => `${keyFor(award)}:${award.winnerIds[0]}`;

export default function PayoutStatus({ awards, prize }) {
  const [saved, setSaved] = useState({});
  const [draft, setDraft] = useState({});
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const signature = JSON.stringify(awards.filter(a=>a.winnerIds.length===1).map(a=>[a.year,a.week,a.winnerIds[0]]));

  useEffect(() => {
    try {
      const entries = {};
      for (const [year,week,ownerId] of JSON.parse(signature)) {
        const award={year,week,winnerIds:[ownerId]};
        const key=keyFor(award);
        const value=localStorage.getItem(key);
        entries[key] = value === "paid" || (value === null && localStorage.getItem(legacyKeyFor(award)) === "paid");
      }
      setSaved(entries);
      setDraft(entries);
      setReady(true);
      setError("");
      setNotice("");
    } catch {
      setReady(false);
      setError("Browser storage is unavailable. Payment statuses could not be loaded.");
    }
  }, [signature]);

  const changed=Object.keys(draft).filter(key=>draft[key]!==saved[key]);

  function toggle(award) {
    const key=keyFor(award);
    setDraft(old=>({...old,[key]:!old[key]}));
    setNotice("");
    setError("");
  }

  function saveChanges() {
    if (!ready || !changed.length) return;
    setNotice("");
    setError("");
    const verified={...saved};
    try {
      for (const key of changed) {
        const value=draft[key]?"paid":"unpaid";
        localStorage.setItem(key,value);
        if (localStorage.getItem(key)!==value) throw new Error("Verification failed");
        verified[key]=draft[key];
      }
      setSaved(verified);
      setNotice("Changes saved successfully.");
    } catch {
      setSaved(verified);
      setError("Some changes could not be saved. Unsaved changes remain selected; try Save Changes again.");
    }
  }

  return (
    <>
      <div className="weekly-payout-scroll">
        <table className="dp-all-stars-table" aria-label="Weekly payout winners">
          <thead><tr><th scope="col">Week</th><th scope="col">Owner</th><th scope="col">Points</th><th scope="col">Prize</th><th scope="col">Status</th></tr></thead>
          <tbody>{awards.map(award=>{
            const key=keyFor(award);
            const paid=Boolean(draft[key]);
            const dirty=ready && draft[key]!==saved[key];
            return <tr key={key}>
              <th scope="row">{award.week}</th>
              <td>{award.winnerName}</td>
              <td>{award.points.toFixed(2)}</td>
              <td>{award.winnerIds.length===1?prize:"Tie pending"}</td>
              <td>{award.winnerIds.length===1?(
                <button type="button" className="weekly-payout-status" aria-pressed={paid}
                  aria-label={`Week ${award.week}: ${paid?"paid":"unpaid"}. Toggle payment status`}
                  disabled={!ready} onClick={()=>toggle(award)}>
                  {!ready?"—":paid?"Paid":"Unpaid"}{dirty?" *":""}
                </button>
              ):"Pending"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="weekly-payout-savebar">
        <div aria-live="polite">
          {error?<span className="weekly-payout-error">{error}</span>:notice?<span className="weekly-payout-saved">{notice}</span>:changed.length?<span>{changed.length} unsaved {changed.length===1?"change":"changes"}</span>:<span>{ready?"No unsaved changes":"Loading payment statuses…"}</span>}
        </div>
        <button type="button" className="weekly-payout-save" disabled={!ready||!changed.length} onClick={saveChanges}>Save Changes</button>
      </div>
    </>
  );
}
