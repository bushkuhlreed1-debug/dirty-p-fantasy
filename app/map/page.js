import Link from "next/link";
import DirtyPMap from "../DirtyPMap";

export const dynamic = "force-dynamic";

export default function MapPage() {
  return (
    <main className="page-shell">

      {/* HEADER */}

      <header className="site-header">
        <div className="site-title">
          <Link href="/">
            <strong>
              DIRTY P FANTASY FOOTBALL
            </strong>
          </Link>

          <span>
            THE LEAGUE ARCHIVE · EST. 2014
          </span>
        </div>
      </header>

      {/* HERO */}

      <section className="owners-hero">
        <div>
          <p className="eyebrow">
            LEAGUE FOOTPRINT
          </p>

          <h1>
            The Dirty P Map
          </h1>

          <p>
            From our roots in Pearland to cities across the country. Explore where Dirty P owners live now and where the league has lived over the years.
          </p>
        </div>

        <div className="owners-count">
          <strong>23</strong>
          <span>MAPPED CITIES ALL-TIME</span>
        </div>
      </section>

      {/* PAGE NAV */}

      <nav className="page-nav">
        <Link href="/">
          ← Home
        </Link>

        <span>
          9 Current Cities · 23 All-Time
        </span>
      </nav>

      {/* MAP */}

      <section className="owners-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">
              PAST & PRESENT
            </p>

            <h2>
              League Footprint
            </h2>
          </div>

          <span>
            Explore the map
          </span>
        </div>

        <DirtyPMap />
      </section>

      {/* FOOTER */}

      <footer className="site-footer">
        <strong>
          Dirty P Fantasy Football
        </strong>

        <span>
          The League Archive · Est. 2014
        </span>

        <p>
          Independent fantasy league archive.
          Not affiliated with or endorsed by ESPN.
        </p>
      </footer>

    </main>
  );
}
