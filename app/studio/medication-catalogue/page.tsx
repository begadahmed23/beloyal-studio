"use client";
import { ConfirmAction } from "@/components/ui/ActionPopup";

import Link from "next/link";
import { useEffect, useState } from "react";
import { medicationNameMaxLength } from "@/lib/pharmacy/catalogue-name";

type Entry = { key: string; name: string; approved: boolean };
const endpoint = "/api/studio/medication-catalogue";
const control = "min-h-10 rounded-lg border border-black/15 px-3 text-sm";

export default function MedicationCataloguePage() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [entries, setEntries] = useState<Entry[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [merge, setMerge] = useState<{ key: string; target: string }>();

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`${endpoint}?q=${encodeURIComponent(filter)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        if (!controller.signal.aborted) setEntries(data.entries);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load the catalogue.");
      }
    })();
    return () => controller.abort();
  }, [filter, version]);

  async function review(action: "approve" | "delete" | "merge", entry: Entry) {
    try {
      setError("");
      setBusy(true);
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, key: entry.key, ...(action === "merge" ? { target: merge?.target } : {}) }),
      });
      if (!response.ok) throw new Error((await response.json()).message);
      setMerge(undefined);
      setVersion(previous => previous + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update the catalogue.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="min-h-screen bg-[#F5F5F7] px-4 py-8 text-[#171719]">
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/studio" className="text-sm underline">Back to Studio</Link>
      <h1 className="text-3xl font-semibold">Medication catalogue</h1>
      <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); setError(""); setFilter(query.trim()); }}>
        <input className={`${control} min-w-0 flex-1 bg-white`} aria-label="Medication name" dir="auto"
          placeholder="Search by medication name" value={query} maxLength={medicationNameMaxLength} onChange={event => setQuery(event.target.value)} />
        <button className={`${control} bg-white`}>Search</button>
        {filter && <button type="button" className={`${control} bg-white`} onClick={() => { setQuery(""); setFilter(""); setError(""); }}>Pending review</button>}
      </form>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!entries && !error && <p role="status">Loading medications…</p>}
      {entries?.length === 0 && <p>{filter ? "No matching medications." : "No medications awaiting review."}</p>}
      <ul className="space-y-2">
        {entries?.map(entry => <li key={entry.key} className="space-y-3 rounded-xl border border-black/10 bg-white p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span dir="auto" className="min-w-28 flex-1 break-words font-medium">{entry.name}</span>
            <span className="text-xs text-black/60">{entry.approved ? "Approved" : "Pending"}</span>
            {!entry.approved && <button type="button" className={control} disabled={busy} onClick={() => review("approve", entry)}>Approve</button>}
            <button type="button" className={control} disabled={busy} onClick={() => setMerge({ key: entry.key, target: "" })}>Merge</button>
            <ConfirmAction title="Remove catalogue entry?" description={`Remove “${entry.name}” from the catalogue?`}
              confirmLabel="Delete" cancelLabel="Cancel" onConfirm={() => void review("delete", entry)}>
              <button type="button" className={`${control} text-red-700`} disabled={busy}>Delete</button>
            </ConfirmAction>
          </div>
          {merge?.key === entry.key && <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void review("merge", entry); }}>
            <label className="w-full text-sm">Merge only when the medication, strength, and formulation match.</label>
            <input dir="auto" required maxLength={medicationNameMaxLength} className={`${control} min-w-0 flex-1`}
              aria-label="Exact approved medication name" placeholder="Exact approved medication name" value={merge.target}
              onChange={event => setMerge({ key: entry.key, target: event.target.value })} />
            <button className={control} disabled={busy}>Confirm merge</button>
            <button type="button" className={control} disabled={busy} onClick={() => setMerge(undefined)}>Cancel</button>
          </form>}
        </li>)}
      </ul>
    </div>
  </main>;
}
