import { Initials, Status, type PanelProps } from "./components";

export function Accounts({ portfolio, visible }: Omit<PanelProps, "market">) {
    return (
        <>
        <section className="panel accounts-panel view-block" data-views="overview accounts" hidden={!visible} aria-labelledby="accounts-title">
            <div className="panel-heading">
              <h2 id="accounts-title">Investment accounts<span id="account-count" className="count">{portfolio.accountCount}</span></h2>
              <button id="load-accounts" disabled={portfolio.loadingAccounts || portfolio.creatingAccount} onClick={() => void portfolio.loadAccounts()} className="button quiet small" type="button">
                <svg className="icon" aria-hidden="true"><use href="#i-refresh"/></svg>Refresh accounts
              </button>
            </div>
            <Status id="status" className="accounts-status status" message={portfolio.accountsMessage}/>
            <ul id="accounts-list" className="accounts-list">
              {portfolio.accounts.map(account => {
                  const count = portfolio.holdings.filter(holding => holding.account_id === account.id).length;
                  return (
                      <li key={account.id}>
                          <div className="account-card-top">
                              <Initials text={account.name}/>
                              <strong>{account.name}</strong>
                          </div>
                          <p className="account-card-meta" data-account={account.id}>
                              {portfolio.holdingsLoaded ? `${count} opening position${count === 1 ? "" : "s"}` : "Loading opening positions…"}
                          </p>
                      </li>
                  );
              })}
            </ul>
            <form id="account-form" aria-busy={portfolio.creatingAccount || undefined} onSubmit={portfolio.createAccount} className="account-create" aria-label="Create an investment account">
              <div className="account-field-group">
                <div className="account-create-row">
                  <div className="field">
                    <label htmlFor="account-name">Add an investment account</label>
                    <input id="account-name" onInput={portfolio.clearAccountError} readOnly={portfolio.creatingAccount} aria-invalid={portfolio.accountInvalid || undefined} name="name" type="text" placeholder="e.g. Long-term investing" autoComplete="off" required aria-describedby="account-name-hint account-create-status" />
                  </div>
                  <button id="create-account" disabled={portfolio.creatingAccount} className="button primary" type="submit">{portfolio.creatingAccount ? "Creating…" : "Create account"}</button>
                </div>
                <p id="account-name-hint" className="field-hint">Use a unique name for this local account.</p>
                <Status id="account-create-status" message={portfolio.accountWriteMessage}/>
              </div>
            </form>
          </section>
        </>
    );
}
