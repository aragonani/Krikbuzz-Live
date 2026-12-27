import LiveScore from "@/features/matches/LiveScore";
import AccountPanel from "@/features/auth/AccountPanel";
import BallFeed from "@/features/matches/BallFeed";
import Predictions from "@/features/predictions/Predictions";
import FanChat from "@/features/chat/FanChat";
import AskMatch from "@/features/ai/AskMatch";
import InningsRecap from "@/features/ai/InningsRecap";
import WicketAlerts from "@/features/notifications/WicketAlerts";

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
          <WicketAlerts />
          <InningsRecap />
          <div className="feedColumn">
            <BallFeed />
          </div>
        </div>
        <aside className="sidebar">
          <Predictions />
          <AskMatch />
          <FanChat />
          <div id="account">
            <AccountPanel />
          </div>
        </aside>
      </div>
    </main>
  );
}
