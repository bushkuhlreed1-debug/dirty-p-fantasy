import Link from "next/link";
import DirtyPMap from "../DirtyPMap";

export const dynamic = "force-dynamic";

export default function MapPage() {
  return (
    <main className="page-shell dp-map-page">
      <header className="site-header">
        <div className="site-title">
          <Link href="/"><strong>DIRTY P FANTASY FOOTBALL</strong></Link>
          <span>THE LEAGUE ARCHIVE · EST. 2014</span>
        </div>
      </header>
      <section className="owners-hero dp-map-page-hero">
        <div>
          <p className="eyebrow">THE LEAGUE FOOTPRINT · EST. 2014</p>
          <h1>The Dirty P Map</h1>
          <p>From our roots in Pearland to cities across the country.</p>
        </div>
        <div className="dp-map-page-stats">
          <div><strong>25</strong><span>ALL-TIME CITIES</span></div>
          <div><strong>7</strong><span>STATES</span></div>
          <div><strong>10</strong><span>CURRENT CITIES</span></div>
        </div>
      </section>
      <nav className="page-nav"><Link href="/">← Home</Link><Link href="/owners">Owners →</Link></nav>
      <section className="owners-section"><DirtyPMap /></section>
      <footer className="site-footer">
        <strong>Dirty P Fantasy Football</strong>
        <span>The League Archive · Est. 2014</span>
        <p>Independent fantasy league archive. Not affiliated with or endorsed by ESPN.</p>
      </footer>
      <style>{`
        .dp-map-page-hero{gap:18px;}
        .dp-map-page-stats{display:flex;gap:18px;flex-wrap:wrap;align-items:center;}
        .dp-map-page-stats>div{display:flex;flex-direction:column;gap:5px;min-width:72px;}
        .dp-map-page-stats strong{font-size:28px;font-weight:850;line-height:1;color:#e1bc71;}
        .dp-map-page-stats span{font-size:9px;letter-spacing:.07em;font-weight:750;color:inherit;}
        @media(max-width:600px){.dp-map-page-hero{display:flex;flex-direction:column;align-items:stretch;}.dp-map-page-stats{gap:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid #ffffff30;padding-top:14px;}.dp-map-page-stats>div{min-width:0;padding:0 8px;}.dp-map-page-stats>div:first-child{padding-left:0;}.dp-map-page-stats>div+div{border-left:1px solid #ffffff30;}.dp-map-page-stats strong{font-size:23px;}}
      `}</style>
    </main>
  );
}
