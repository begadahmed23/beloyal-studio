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
      <h1>{arabic?"اكتشفي نوادي أوجا":"Discover the OJA Clubs"}</h1>
      <ul className="oja-tiers">
        <li className="oja-tier-standard">
          <h2><bdi>{standard.title.replace(/^OJA\s+/i,"")}</bdi></h2>
          <p>{arabic?"احصلي على ختم مع كل حصة فردية مدفوعة.":"Earn stamps with every paid single session."}</p>
        </li>
        <li className="oja-tier-gold">
          <h2><bdi>{gold.title.replace(/^OJA\s+/i,"")}</bdi></h2>
          <p>{arabic?"اجمعي النقاط عند شراء الباقات واستمتعي بمكافآت مميزة.":"Earn points with package purchases and unlock exclusive rewards."}</p>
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
