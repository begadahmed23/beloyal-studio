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
