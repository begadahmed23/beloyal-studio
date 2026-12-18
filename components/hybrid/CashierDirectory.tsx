"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";

type Row = { id: string; name: string; memberNumber: string; phoneEnding: string | null };

export default function CashierDirectory({ onSelect }: { onSelect: (token: string) => void }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch("/api/hybrid?view=directory&search=" + encodeURIComponent(query) + "&page=" + page, { signal: controller.signal });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "Unable to load members");
        if (!controller.signal.aborted) { setRows(body.rows); setMore(body.more); }
      } catch (e) {
        if (!controller.signal.aborted) { setError(e instanceof Error ? e.message : "Unable to load members"); setRows([]); setMore(false); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, page]);
  async function open(id: string) {
    setOpening(id);
    setError("");
    try {
      const res = await fetch("/api/hybrid?view=directory&member=" + encodeURIComponent(id));
      const body = await res.json();
      if (!res.ok || !body.token) throw new Error(body.error || "Unable to open member");
      onSelect(body.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open member");
    } finally {
      setOpening("");
    }
  }
  return <section className="box">
    <label>Find member<input value={query} maxLength={100} placeholder="Name, phone or member number"
      onChange={e => { setLoading(true); setPage(0); setQuery(e.target.value); }} /></label>
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Loading members…</p> : <>
      {rows.map(row => <button className="member-row" key={row.id} disabled={!!opening} onClick={() => void open(row.id)}>
        <span><b>{row.name}</b><span>{row.memberNumber}{row.phoneEnding ? " · Phone ••••" + row.phoneEnding : ""}</span></span>
        <span>{opening === row.id ? "Opening…" : "Open"}</span><ChevronRight size={16}/>
      </button>)}
      {!rows.length && !error && <p>No matching members.</p>}
      {(page > 0 || more) && <div className="line">
        <button disabled={!page || !!opening} onClick={() => { setLoading(true); setPage(p => p - 1); }}>Previous</button>
        <span>Page {page + 1}</span>
        <button disabled={!more || !!opening} onClick={() => { setLoading(true); setPage(p => p + 1); }}>Next</button>
      </div>}
    </>}
  </section>;
}
