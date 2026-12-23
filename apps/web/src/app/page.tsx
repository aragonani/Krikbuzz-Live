export default function Home() {
  return (
    <main className="shell">
      <div className="brand">
        <span className="brandIcon" aria-hidden="true">
          K
        </span>{" "}
        KRIKBUZZ <span>LIVE</span>
      </div>
      <section className="card" aria-labelledby="title">
        <p className="eyebrow">
          <span aria-hidden="true">●</span> THE MATCH CENTRE
        </p>
        <h1 id="title">
          Cricket, closer
          <br />
          than ever.
        </h1>
        <p>Live scores, every ball, and a place for fans to follow the game together.</p>
        <div className="notice">
          <span className="dot" aria-hidden="true" /> Match centre coming soon
        </div>
      </section>
      <footer>Made for the moments that matter.</footer>
    </main>
  );
}
