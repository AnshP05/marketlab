import { Status, type PanelProps } from "./components";
import type { AccountValuation } from './api';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });

function AccountAllocation({ portfolio, market, visible }: PanelProps) {
    const snapshot = market.overviewSnapshot;
    const valuations = snapshot?.accounts;
    const total = snapshot?.status === 'full' ? Number(snapshot.value) : 0;
    const showShares = Number.isFinite(total) && total > 0;
    const heldAccounts = new Map(portfolio.holdings.map(holding => [holding.account_id, holding.account_name]));
    const names = new Map(heldAccounts);
    for (const account of portfolio.accounts) names.set(account.id, account.name);
    const holdings = new Map(portfolio.holdings.map(holding => [holding.position_id, holding]));
    const accounts = new Map<number, AccountValuation | undefined>(valuations?.map(row => [row.account_id, row]));
    for (const id of names.keys()) {
        if (!accounts.has(id)) accounts.set(id, undefined);
    }
    const busy = market.batch === 'snapshot';

    return (
        <section className="panel account-allocation view-block" data-views="overview" hidden={!visible} aria-labelledby="account-allocation-title" aria-busy={busy || undefined}>
            <div className="panel-heading">
                <h2 id="account-allocation-title">Account allocation</h2>
                {valuations?.length ? <p className="subtext">{showShares ? 'Share of portfolio value' : 'Percentages unavailable'}</p> : null}
            </div>
            {!valuations ? (
                <p className="subtext allocation-empty">{snapshot ? 'Account values are unavailable.' : busy ? 'Loading account values…' : 'Refresh snapshot to load account values.'}</p>
            ) : accounts.size === 0 ? (
                <p className="subtext allocation-empty">No accounts with holdings to value.</p>
            ) : (
                <ul className="allocation-list">
                    {[...accounts].map(([id, row]) => {
                        const partial = row !== undefined && row.priced < row.total_holdings;
                        const ratio = row && showShares ? Math.min(row.value / total, 1) : null;
                        const missing = row?.unpriced_position_ids.map(positionId => holdings.get(positionId)?.symbol ?? `Position #${positionId}`);
                        return (
                            <li className="allocation-row" key={id} data-allocation-account={id}>
                                <div className="allocation-row-heading">
                                    <h3>{names.get(id) ?? `Account #${id}`}</h3>
                                    {row && row.priced > 0 && (
                                        <div className="allocation-amount">
                                            {partial && <span className="subtext">Priced subtotal</span>}
                                            <span>{row.value > 0 && row.value < 0.01 ? '<$0.01' : usd.format(row.value)}</span>
                                        </div>
                                    )}
                                </div>
                                {row ? (
                                    <p className={`allocation-coverage subtext${partial ? ' allocation-partial' : ''}`}>
                                        {row.priced === 0 && 'Value unavailable · '}{row.priced} of {row.total_holdings} holdings priced
                                        {missing?.length ? ` · Missing quotes: ${missing.join(', ')}` : ''}
                                    </p>
                                ) : (
                                    <p className="subtext">{portfolio.holdingsLoaded && !heldAccounts.has(id) ? 'No holdings recorded' : 'Awaiting snapshot'}</p>
                                )}
                                {ratio !== null && (
                                    <div className="allocation-share">
                                        <div className="allocation-track" aria-hidden="true"><div style={{ width: `${ratio * 100}%` }}/></div>
                                        <span>{ratio > 0 && ratio < 0.001 ? '<0.1%' : percent.format(ratio)}</span>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}

export function Overview({ portfolio, market, visible }: PanelProps) {
    const value = market.overviewSnapshot?.value ?? null;
    return (
        <>
        <section className="portfolio-snapshot view-block" data-views="overview" hidden={!visible} aria-labelledby="portfolio-snapshot-title">
            <div>
              <h2 id="portfolio-snapshot-title">Portfolio snapshot</h2>
              <p className="subtext">Recorded holdings across all accounts</p>
              <p id="portfolio-snapshot-value" className="portfolio-snapshot-value">{value === null ? "—" : `USD ${value}`}</p>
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
          <AccountAllocation portfolio={portfolio} market={market} visible={visible}/>
        </>
    );
}
