"use client";

import { useEffect, useState } from "react";

export default function PayoutStatus({ season, week, ownerId }) {
  const key = `dirty-p:payout:${season}:${week}`;
  const legacyKey = `${key}:${ownerId}`;
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState(false);
  const ready = entry?.key === key;
  const paid = ready && entry.paid;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      const paid = saved === "paid" || (saved === null && localStorage.getItem(legacyKey) === "paid");
      if (paid) localStorage.setItem(key, "paid");
      setEntry({ key, paid });
      setError(false);
    } catch {
      setError(true);
    }
  }, [key, legacyKey]);

  function markPaid() {
    try {
      localStorage.setItem(key, "paid");
      setEntry({ key, paid: true });
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <>
      <button type="button" className="weekly-payout-status" aria-pressed={Boolean(paid)}
        aria-label={paid ? `Week ${week} payout paid` : `Mark Week ${week} payout paid`} onClick={markPaid} disabled={!ready || paid}>
        {!ready ? "Loading…" : paid ? "Paid" : "Unpaid"}
      </button>
      {error && <small role="status">Browser storage unavailable.</small>}
    </>
  );
}
