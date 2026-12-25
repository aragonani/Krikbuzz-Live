import AccountPanel from "@/features/auth/AccountPanel";

export default function Home() {
  return (
    <main className="shell">
      <div className="brand">
        <span className="brandIcon" aria-hidden="true">
          K
        </span>{" "}
        KRIKBUZZ <span>LIVE</span>
      </div>
      <div className="welcome">
        <section className="card" aria-labelledby="title">
          <p className="eyebrow">
            <span aria-hidden="true">●</span> THE MATCH CENTRE
          </p>
          <h1 id="title">
            Cricket, closer
            <br />
            <em>than ever.</em>
          </h1>
          <p>Live scores, every ball, and a place for fans to follow the game together.</p>
          <svg className="delivery" viewBox="0 0 500 158" aria-hidden="true">
            <defs>
              <radialGradient id="leather" cx=".32" cy=".24" r=".78">
                <stop stopColor="#ff9b77" />
                <stop offset=".36" stopColor="#f44f40" />
                <stop offset=".82" stopColor="#b0212a" />
                <stop offset="1" stopColor="#701a26" />
              </radialGradient>
              <linearGradient id="trail">
                <stop stopColor="#adeaa2" stopOpacity="0" />
                <stop offset="1" stopColor="#adeaa2" />
              </linearGradient>
            </defs>
            <g fill="none" stroke="url(#trail)">
              <path d="M0 132 Q131 31 214 135 Q282 55 398 54" strokeWidth="2" />
              <path d="M174 152 Q272 86 372 83 M192 129 Q270 44 356 36 M252 84 Q305 42 391 30" />
              <ellipse cx="209" cy="137" rx="44" ry="4" />
            </g>
            <g transform="translate(395 65) rotate(-34)">
              <circle r="54" fill="url(#leather)" />
              <g stroke="#ffe5c9" fill="none">
                <path d="M0 -54 Q-38 0 0 54" strokeWidth="2" />
                <path
                  d="M-5 -53 Q-44 0 -5 53 M5 -53 Q-32 0 5 53"
                  strokeWidth="3"
                  strokeDasharray="1.5 3"
                />
                <path d="M-10 -52 Q-49 0 -10 52 M10 -52 Q-25 0 10 52" strokeDasharray="2 3" />
              </g>
            </g>
          </svg>
        </section>
        <AccountPanel />
      </div>
    </main>
  );
}
