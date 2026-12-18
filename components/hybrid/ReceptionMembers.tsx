"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, Smartphone, Monitor } from "lucide-react";
import "./club.css";

type Row = { name: string; memberNumber: string; tier: string; progress: string; package: string };

export function ReceptionMembers() {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ members: Row[]; hasMore: boolean }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ view: "directory", search, page: String(page) });
    fetch("/api/hybrid?" + params, { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        const value = await res.json();
        if (!res.ok) throw new Error(value.error || "Could not load members");
        setData(value); setError("");
      })
      .catch(e => { if (!controller.signal.aborted) { setError(e.message); setData(undefined); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, page]);
  return <div className="hy">
    <div className="line"><div><small>BeLoyal / Reception</small><h2>Members</h2></div></div>
    <section className="box">
      <p>Look up members and check their membership or package. Scan their card to record activity or redeem rewards.</p>
      <form className="line" onSubmit={e => {
        e.preventDefault(); if (search !== draft.trim() || page !== 0) {
          setLoading(true); setData(undefined); setPage(0); setSearch(draft.trim());
        }
      }}>
        <input style={{ flex: "1 1 220px" }} aria-label="Search members" placeholder="Name, phone or member number" maxLength={100} value={draft} onChange={e => setDraft(e.target.value)} />
        <button type="submit"><Search size={16} aria-hidden/> Search</button>
      </form>
      <div className="line"><Link href="/dashboard/scanner/phone"><Smartphone size={16} aria-hidden/> Phone scanner</Link><Link href="/dashboard/scanner"><Monitor size={16} aria-hidden/> USB scanner</Link></div>
    </section>
    <section className="box" aria-busy={loading}>
      {loading ? <p role="status">Loading members…</p> : error ? <p role="alert">{error}</p> : !data?.members.length ? <p>No matching members.</p> : <>
        {data.members.map(m => <div className="row" key={m.memberNumber}>
          <div style={{ flex: "1 1 165px" }}><b>{m.name}</b><p>{m.memberNumber} · {m.tier}</p></div>
          <div style={{ flex: "1 1 130px" }}><b>{m.progress}</b><p>{m.package}</p></div>
        </div>)}
        <div className="line">
          <button disabled={page === 0} onClick={() => { setLoading(true); setData(undefined); setPage(p => p - 1); }}>Previous</button>
          <span>Page {page + 1}</span>
          <button disabled={!data.hasMore} onClick={() => { setLoading(true); setData(undefined); setPage(p => p + 1); }}>Next</button>
        </div>
      </>}
    </section>
  </div>;
}
