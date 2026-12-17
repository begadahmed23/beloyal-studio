import Image from "next/image";
import type { Rules } from "@/lib/hybrid/rules";
import "./club.css";

export function Welcome({
  name,
  standard,
  gold,
  branch,
  arabic,
}: {
  name: string;
  standard: Rules["standard"];
  gold: Rules["gold"];
  branch?: string;
  arabic: boolean;
}) {
  if(standard.logo==="/brands/oja/logo.jpg") return (
    <header className="oja-intro">
      <div className="oja-mark" role="img" aria-label={name} style={{backgroundImage:"url("+standard.logo+")"}}/>
      {branch && <p className="oja-location">{branch}</p>}
      <h1>{arabic?"كارت واحد، مستويين":"One card, two tiers"}</h1>
      <p className="oja-intro-copy">{arabic?"عضوية واحدة بتتغير حسب طريقة حجزك.":"Your membership adapts to the way you book."}</p>
      <ul className="oja-tiers">
        <li className="oja-tier-standard">
          <div className="oja-tier-art" aria-hidden="true">
            <Image src="/brands/oja/standard-club-v2.png" alt="" width={1032} height={336}/>
            <div className="oja-mini-stamps">{Array.from({length:5},(_,i)=><i key={i}/>)}</div>
          </div>
          <div className="oja-tier-description">
            <h2><bdi>{standard.title.replace(/^OJA\s+/i,"")}</bdi></h2>
            <p>{arabic?"ختم مع كل حصة فردية مدفوعة":"Earn stamps on paid single sessions"}</p>
          </div>
        </li>
        <li className="oja-tier-gold">
          <div className="oja-tier-art" aria-hidden="true">
            <Image src="/brands/oja/gold-club-v2.png" alt="" width={1032} height={336}/>
            <div className="oja-mini-gold-band"/>
          </div>
          <div className="oja-tier-description">
            <h2><bdi>{gold.title.replace(/^OJA\s+/i,"")}</bdi></h2>
            <p>{arabic?"مزايا الباقات ونقاط مع كل شراء":"Earn points on packages and unlock rewards"}</p>
          </div>
        </li>
      </ul>
    </header>
  );
  return (
    <header className="club-welcome">
      {standard.logo && (
        <div
          role="img"
          aria-label={name}
          style={{
            background: "center / contain no-repeat url(" + standard.logo + ")",
            height: 92,
          }}
        />
      )}
      <h1>
        {standard.logo
          ? arabic
            ? "انضمي للنادي"
            : "Join the club"
          : (arabic ? "انضمي إلى " : "Join ") + name}
      </h1>
      {branch && <p>{branch}</p>}
      <div className="tiers">
        <div
          style={{ background: standard.accent + "35", color: standard.ink }}
        >
          <bdi>{standard.title}</bdi>
          <p>
            {arabic
              ? "ابدئي هنا. كل حصة فردية مدفوعة بختم."
              : "Start here. Earn a stamp for each paid single session."}
          </p>
        </div>
        <div style={{ background: gold.paper, color: gold.ink }}>
          <bdi>{gold.title}</bdi>
          <p>
            {arabic
              ? "اشتري باقة واجمعي نقاط وتابعي حصصك على نفس الكارت."
              : "Buy a package to earn points and track sessions on the same card."}
          </p>
        </div>
      </div>
    </header>
  );
}
