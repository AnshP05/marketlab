import type { Holding } from "./api";
import { AccountOptions, Initials, Status, type MarketData, type PanelProps } from "./components";
import { TickerField } from './TickerField';

export function Holdings({ portfolio, market, visible }: PanelProps) {
    const shown = portfolio.holdings.filter(holding => !portfolio.filter || String(holding.account_id) === portfolio.filter);
    const emptyMessage = portfolio.holdingsLoaded
        ? portfolio.filter ? "No holdings in this account yet." : "No holdings yet. Add an opening holding or record a buy."
        : portfolio.holdingsMessage.tone === "error" ? "Saved positions could not be loaded. Try refreshing holdings." : "Loading your holdings…";
    return (
        <>
        <div className="workspace-grid view-block" data-views="overview holdings" hidden={!visible}>
            <section className="panel positions-panel" aria-labelledby="positions-title">
              <div className="panel-heading">
                <h2 id="positions-title">Current holdings<span id="position-count" className="count">{portfolio.holdingsLoaded ? portfolio.holdings.length : "—"}</span></h2>
                <div className="holding-actions">
                  <select id="portfolio-account" ref={portfolio.filterSelect} onChange={event => portfolio.setFilter(event.currentTarget.value)} className="filter" aria-label="Filter positions by account">
                    <option value="">All accounts</option>
                    <AccountOptions accounts={portfolio.accounts}/>
                  </select>
                  <button id="refresh-all-prices" className={`button quiet small${market.batch === "prices" ? " is-loading" : ""}`} type="button" disabled={Boolean(market.batch) || !portfolio.holdings.length} aria-busy={market.batch === "prices" || undefined} onClick={market.refreshAllPrices}>{market.priceBatchLabel}</button>
                </div>
              </div>
              <div className="valuation-toolbar">
                <div className="valuation-intro">
                  <span className="asset-icon" aria-hidden="true"><svg className="icon"><use href="#i-table"/></svg></span>
                  <div><p className="valuation-title">Batch valuation</p><p className="subtext">Refreshes recorded holdings across all accounts.</p></div>
                </div>
                <button id="refresh-all-values" className={`button${market.batch === "values" ? " is-loading" : ""}`} type="button" disabled={market.valuationBlocked || !portfolio.holdings.length} aria-busy={market.batch === "values" || undefined} onClick={market.refreshAllValues}>
                  <svg className="icon" aria-hidden="true"><use href="#i-refresh"/></svg><span>{market.batch === "values" ? "Refreshing values…" : "Refresh all values"}</span>
                </button>
                <progress id="valuation-coverage" className="valuation-coverage" aria-label="Holdings priced in the latest batch" hidden={!market.coverage} max={market.coverage?.total ?? 1} value={market.coverage?.priced ?? 0}/>
                <Status id="valuation-status" message={market.valueMessage}/>
              </div>
              <p className="quote-help">Prices and holding values refresh on demand and show the time of the quote used.<span className="mobile-hint">Scroll across the table to see shares and holding values.</span></p>
              <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="positions-title">
                <table>
                      <caption className="visually-hidden">Current holdings with latest price, exact shares and market value per holding</caption>
                  <thead>
                    <tr>
                      <th scope="col">Asset</th>
                      <th scope="col">Account</th>
                      <th scope="col">Latest price</th>
                      <th scope="col" className="numeric-heading">Shares</th>
                      <th scope="col" className="holding-value-cell">Holding value</th>
                    </tr>
                  </thead>
                  <tbody id="opening-positions-list">
                    {shown.map(holding => <HoldingRow key={holding.position_id} holding={holding} market={market}/>)}
                  </tbody>
                </table>
              </div>
              <div id="positions-empty" className="empty" hidden={shown.length > 0}>{emptyMessage}</div>
              <div className="table-footer">
                <span id="positions-summary">{portfolio.holdingsLoaded ? `${shown.length} holding${shown.length === 1 ? "" : "s"} shown` : "Waiting for saved positions"}</span>
                <button id="get-opening-positions" disabled={portfolio.loadingHoldings} onClick={portfolio.loadHoldings} className="button quiet small" type="button">
                  <svg className="icon" aria-hidden="true"><use href="#i-refresh"/></svg>Refresh holdings
                </button>
              </div>
              <Status id="quote-status" message={market.quoteMessage}/>
              <Status id="status-label" message={portfolio.holdingsMessage}/>
            </section>
            <div className="holding-entry-panels">
            <section className="panel form-panel" id="new-position" aria-labelledby="new-position-title">
              <div className="panel-heading">
                <h2 id="new-position-title">Add an opening holding</h2>
                <svg className="icon form-accent" aria-hidden="true"><use href="#i-plus"/></svg>
              </div>
              <form id="opening-form" onSubmit={portfolio.saveHolding} className="form-body">
                <div className="field">
                  <label htmlFor="account-id">Investment account</label>
                  <select id="account-id" name="account_id" ref={portfolio.accountSelect} required disabled={!portfolio.accountsAvailable}>
                    <option value="">Select an account</option>
                    <AccountOptions accounts={portfolio.accounts}/>
                  </select>
                </div>
                <TickerField/>
                <div className="field">
                  <label htmlFor="quantity">Number of shares</label>
                  <input id="quantity" name="quantity" type="text" inputMode="decimal" placeholder="e.g. 2.25" autoComplete="off" required aria-describedby="quantity-hint" />
                  <p className="field-hint" id="quantity-hint">Exact quantities, up to 6 decimal places.</p>
                </div>
                <button className="button primary" id="open-holding" type="submit" disabled={!portfolio.accountsAvailable || portfolio.savingHolding || portfolio.savingBuy}>{portfolio.savingHolding ? "Saving…" : "Save opening holding"}</button>
                <Status id="open-holdings-list" message={portfolio.holdingWriteMessage}/>
              </form>
              <p className="notice"><svg className="icon" aria-hidden="true"><use href="#i-lock"/></svg>Records an existing holding without placing a trade.</p>
            </section>
            <BuyForm portfolio={portfolio} market={market}/>
            </div>
          </div>
          <BuyActivity portfolio={portfolio} visible={visible}/>
        </>
    );
}

function BuyForm({ portfolio, market }: Pick<PanelProps, 'portfolio' | 'market'>) {
    return (
        <section className="panel form-panel" aria-labelledby="record-buy-title">
            <div className="panel-heading">
                <h2 id="record-buy-title">Record a buy</h2>
                <svg className="icon form-accent" aria-hidden="true"><use href="#i-plus"/></svg>
            </div>
            <form id="buy-form" className="form-body" aria-busy={portfolio.savingBuy || undefined}
                onSubmit={event => void portfolio.saveBuy(event, market.invalidateValuations)}>
                <div className="field">
                    <label htmlFor="buy-account">Investment account</label>
                    <select id="buy-account" name="account_id" required disabled={!portfolio.accountsAvailable}>
                        <option value="">Select an account</option>
                        <AccountOptions accounts={portfolio.accounts}/>
                    </select>
                </div>
                <TickerField id="buy-ticker"/>
                <div className="field">
                    <label htmlFor="buy-quantity">Number of shares</label>
                    <input id="buy-quantity" name="quantity" type="text" inputMode="decimal" placeholder="e.g. 3.25" autoComplete="off" required/>
                </div>
                <div className="field">
                    <label htmlFor="buy-price">Fill price per share (USD)</label>
                    <input id="buy-price" name="price" type="text" inputMode="decimal" placeholder="e.g. 50.25" autoComplete="off" required/>
                </div>
                <button id="record-buy" className="button primary" type="submit"
                    disabled={!portfolio.accountsAvailable || portfolio.savingHolding || portfolio.savingBuy}>
                    {portfolio.savingBuy ? 'Recording…' : 'Record buy'}
                </button>
                <Status id="buy-write-status" message={portfolio.buyWriteMessage}/>
            </form>
            <p className="notice"><svg className="icon" aria-hidden="true"><use href="#i-lock"/></svg>Records a purchase made through your broker.</p>
        </section>
    );
}

function BuyActivity({ portfolio, visible }: Omit<PanelProps, 'market'>) {
    const buys = portfolio.buys.filter(buy => !portfolio.filter || String(buy.account_id) === portfolio.filter);
    return (
        <section className="panel buy-activity" hidden={!visible} aria-labelledby="buy-activity-title">
            <div className="panel-heading">
                <h2 id="buy-activity-title">Buy activity</h2>
                <button className="button quiet small" type="button" disabled={portfolio.loadingBuys}
                    onClick={() => void portfolio.loadBuys()}>Refresh activity</button>
            </div>
            <Status className="accounts-status status" message={portfolio.buyListMessage}/>
            {portfolio.buysLoaded && !buys.length && <p className="empty">No purchases recorded for this view.</p>}
            {Boolean(buys.length) && (
                <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="buy-activity-title">
                    <table>
                        <thead>
                            <tr><th scope="col">Ticker</th><th scope="col">Account</th><th scope="col">Shares</th><th scope="col">Fill price per share</th></tr>
                        </thead>
                        <tbody id="buy-activity-list">
                            {buys.map(buy => (
                                <tr key={buy.trade_id}>
                                    <td className="symbol">{buy.symbol}</td><td className="account-name">{buy.account_name}</td>
                                    <td className="quantity">{buy.shares}</td><td className="quantity">USD {buy.price}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

const quoteTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function QuoteCell({ symbol, market }: { symbol: string; market: MarketData }) {
    const { quote, pending, error } = market.quotes.get(symbol) ?? {};
    return (
        <td className={`quote-cell${pending ? ' quote-loading' : ''}${quote ? ' has-quote' : ''}`}
            data-quote-cell={symbol} aria-busy={pending || undefined}>
            <p className="quote-price">{quote ? `${quote.currency} ${quote.price}` : '—'}</p>
            <p className="quote-meta" title={quote ? `Provider quote time: ${quote.as_of}` : undefined}>
                {quote ? `${quote.source} · As of ${quoteTime.format(new Date(quote.as_of))}` : 'Price not fetched'}
            </p>
            {error && <p className={quote ? 'quote-error stale-quote' : 'quote-error'}>
                {quote ? `Refresh failed. Showing previous quote. ${error}` : error}
            </p>}
            <button type="button" className={`button quiet small quote-refresh${pending ? ' is-loading' : ''}`}
                data-quote-symbol={symbol} aria-label={`Refresh price for ${symbol}`}
                disabled={Boolean(pending || market.batch)} onClick={() => void market.refreshQuote(symbol)}>
                {pending ? 'Fetching…' : 'Refresh price'}
            </button>
        </td>
    );
}

function HoldingValueCell({ holding, market }: { holding: Holding; market: MarketData }) {
    const id = holding.position_id;
    const { snapshot, pending, error } = market.values.get(id) ?? {};
    const unsafeId = !Number.isSafeInteger(id);
    const busy = Boolean(pending || market.batch && market.batch !== 'prices');
    return (
        <td className={`holding-value-cell${snapshot ? ' has-value' : ''}`} id={`holding-value-${id}`} data-value-position={id}>
            <p className="holding-value-amount">{snapshot ? `${snapshot.currency} ${snapshot.value}` : '—'}</p>
            <p className="quote-meta" hidden={!snapshot && Boolean(pending || error)}
                title={snapshot ? `Provider quote time: ${snapshot.as_of}` : undefined}>
                {snapshot ? `${snapshot.source} · As of ${quoteTime.format(new Date(snapshot.as_of))}`
                    : unsafeId ? 'Position ID unavailable' : 'Value not fetched'}
            </p>
            <button type="button" className={`button quiet small value-refresh${pending ? ' is-loading' : ''}`}
                aria-label={`Refresh value for ${holding.symbol} in ${holding.account_name}`}
                disabled={unsafeId} aria-disabled={busy} onClick={() => void market.refreshHoldingValue(holding)}>
                {pending ? 'Fetching…' : 'Refresh value'}
            </button>
            <Status message={{ text: error ?? (pending ? 'Fetching holding value…' : ''),
                tone: error ? (snapshot ? 'stale' : 'error') : undefined }}/>
        </td>
    );
}

function HoldingRow({ holding, market }: { holding: Holding; market: MarketData }) {
    return (
        <tr>
            <td><div className="asset-cell"><Initials text={holding.symbol} upper={false}/><span className="symbol">{holding.symbol}</span></div></td>
            <td className="account-name">{holding.account_name}</td>
            <QuoteCell symbol={holding.symbol} market={market}/>
            <td className="quantity">{holding.shares}</td>
            <HoldingValueCell holding={holding} market={market}/>
        </tr>
    );
}
