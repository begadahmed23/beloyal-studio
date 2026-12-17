import { Stamp, Gem } from "lucide-react";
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
      <ul className="oja-tiers">
        <li>
          <Stamp size={24} strokeWidth={1.6} style={{color:standard.ink}} aria-hidden/>
          <div>
            <h2><bdi>{standard.title.replace(/^OJA\s+/i,"")}</bdi></h2>
            <p>{arabic?"ختم مع كل حصة فردية مدفوعة":"Earn a stamp per paid single session"}</p>
          </div>
        </li>
        <li>
          <Gem size={25} strokeWidth={1.6} style={{color:gold.accent}} aria-hidden/>
          <div>
            <h2><bdi>{gold.title.replace(/^OJA\s+/i,"")}</bdi></h2>
            <p>{arabic?"اجمعي نقاط مع كل باقة":"Earn points with every package"}</p>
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
