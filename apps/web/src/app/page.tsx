import LiveScore from "@/features/matches/LiveScore";
import AccountPanel from "@/features/auth/AccountPanel";
import BallFeed from "@/features/matches/BallFeed";

export default function Home() {
  return (
    <main className="shell">
      <a className="skipLink" href="#match-centre">
        Skip to match centre
      </a>
      <header className="topbar">
        <div className="brand">
          <span className="brandIcon" aria-hidden="true">
            K
          </span>{" "}
          KRIKBUZZ <span>LIVE</span>
        </div>
        <a className="accountLink" href="#account">
          Your account <span aria-hidden="true">↗</span>
        </a>
      </header>
      <div className="sectionIntro">
        <span>THE MATCH CENTRE</span>
        <span>SIMULATED T20</span>
      </div>
      <div className="welcome" id="match-centre">
        <div className="matchColumn">
          <LiveScore />
          <BallFeed />
        </div>
        <aside id="account" className="sidebar">
          <div className="fanIntro">
            <span>THE STANDS</span>
            <h2>Cricket is better together.</h2>
            <p>Your place for every ball, big moment and match-day conversation.</p>
          </div>
          <AccountPanel />
          <p className="coming">Predictions, fan chat and Ask the match are coming soon.</p>
        </aside>
      </div>
    </main>
  );
}
