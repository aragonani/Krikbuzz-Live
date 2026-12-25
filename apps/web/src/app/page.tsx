import LiveScore from "@/features/matches/LiveScore";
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
        <LiveScore />
        <AccountPanel />
      </div>
    </main>
  );
}
