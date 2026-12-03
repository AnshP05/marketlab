import { Status, type PanelProps } from "./components";

export function Overview({ portfolio, market, visible }: PanelProps) {
    return (
        <>
        <section className="portfolio-snapshot view-block" data-views="overview" hidden={!visible} aria-labelledby="portfolio-snapshot-title">
            <div>
              <h2 id="portfolio-snapshot-title">Portfolio snapshot</h2>
              <p className="subtext">Recorded holdings across all accounts</p>
              <p id="portfolio-snapshot-value" className="portfolio-snapshot-value">{market.overviewValue === null ? "—" : `USD ${market.overviewValue}`}</p>
              <Status id="portfolio-snapshot-status" message={market.overviewMessage}/>
            </div>
            <button id="refresh-portfolio-snapshot" disabled={market.valuationBlocked} aria-busy={market.batch === "snapshot" || undefined} onClick={market.refreshSnapshot} className={`button primary${market.batch === "snapshot" ? " is-loading" : ""}`} type="button">
              <svg className="icon" aria-hidden="true"><use href="#i-refresh"/></svg><span>{market.batch === "snapshot" ? "Refreshing…" : "Refresh snapshot"}</span>
            </button>
          </section>
          <section className="metrics view-block" data-views="overview" hidden={!visible} aria-label="Portfolio summary">
            <div className="metric">
              <span className="metric-icon" aria-hidden="true"><svg className="icon" aria-hidden="true"><use href="#i-grid"/></svg></span>
              <div><p className="metric-label">Opening positions</p><p id="overview-positions" className="metric-value">{portfolio.holdingsLoaded ? portfolio.holdings.length : "—"}</p></div>
            </div>
            <div className="metric accounts-metric">
              <span className="metric-icon" aria-hidden="true"><svg className="icon" aria-hidden="true"><use href="#i-wallet"/></svg></span>
              <div><p className="metric-label">Investment accounts</p><p id="overview-accounts" className="metric-value">{portfolio.accountCount}</p></div>
            </div>
          </section>
        </>
    );
}
