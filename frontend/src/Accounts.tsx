import { useState, type FormEvent } from 'react';
import { ApiError } from './api';
import { Initials, Status, type PanelProps } from "./components";
import type { Message } from './usePortfolio';

function accountNameKey(name: string) {
    // SQLite NOCASE folds ASCII letters.
    return name.replace(/[A-Z]/g, letter => letter.toLowerCase());
}

export function Accounts({ portfolio, visible }: Omit<PanelProps, "market">) {
    const [editingId, setEditingId] = useState<number | null>(null);
    const [renameMessage, setRenameMessage] = useState<Message>({ text: '' });
    const [renameInvalid, setRenameInvalid] = useState(false);
    const editing = portfolio.accounts.find(account => account.id === editingId);
    const accountWritePending = portfolio.creatingAccount || portfolio.renamingAccount;

    function clearRenameMessage() {
        setRenameInvalid(false);
        setRenameMessage({ text: '' });
    }

    function closeRename(id: number) {
        setEditingId(null);
        requestAnimationFrame(() => document.getElementById(`rename-account-${id}`)?.focus());
    }

    async function submitRename(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!editing || accountWritePending) return;
        const input = event.currentTarget.elements.namedItem('name') as HTMLInputElement;
        const name = input.value.trim();
        const duplicate = portfolio.accounts.some(account => account.id !== editing.id
            && accountNameKey(account.name) === accountNameKey(name));
        if (!name || duplicate) {
            setRenameInvalid(true);
            setRenameMessage({ text: name ? 'Another account already uses that name.' : 'Enter an account name, using more than spaces.', tone: 'error' });
            input.focus();
            return;
        }
        setRenameInvalid(false);
        setRenameMessage({ text: 'Saving the new name…' });
        try {
            const saved = await portfolio.renameAccount(editing.id, name);
            if (!saved) return;
            setRenameMessage({ text: `Account renamed to ${saved.name}.`, tone: 'success' });
            closeRename(saved.id);
        } catch (error) {
            setRenameInvalid(error instanceof ApiError && (error.status === 409 || error.status === 422));
            setRenameMessage({ text: error instanceof ApiError ? error.message : 'Could not confirm the rename. Refresh accounts before trying again.', tone: 'error' });
        }
    }

    return (
        <>
        <section className="panel accounts-panel view-block" data-views="overview accounts" hidden={!visible} aria-labelledby="accounts-title">
            <div className="panel-heading">
              <h2 id="accounts-title">Investment accounts<span id="account-count" className="count">{portfolio.accountCount}</span></h2>
              <button id="load-accounts" disabled={portfolio.loadingAccounts || accountWritePending} onClick={() => void portfolio.loadAccounts()} className="button quiet small" type="button">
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
                          <div className="account-card-footer">
                              <p className="account-card-meta" data-account={account.id}>
                                  {portfolio.holdingsLoaded ? `${count} opening position${count === 1 ? "" : "s"}` : "Loading opening positions…"}
                              </p>
                              <button id={`rename-account-${account.id}`} type="button" className="button quiet small"
                                  disabled={accountWritePending || portfolio.loadingAccounts} aria-expanded={editingId === account.id}
                                  aria-label={`Rename ${account.name}`} onClick={() => { setEditingId(account.id); clearRenameMessage(); }}>
                                  Rename
                              </button>
                          </div>
                      </li>
                  );
              })}
            </ul>
            {editing && (
                <form key={editing.id} id="account-rename-form" className="account-create" onSubmit={submitRename}
                    aria-label={`Rename ${editing.name}`} aria-busy={portfolio.renamingAccount || undefined}>
                    <div className="account-field-group account-create-row">
                        <div className="field">
                            <label htmlFor="account-rename-name">New name for {editing.name}</label>
                            <input id="account-rename-name" name="name" type="text" defaultValue={editing.name} autoFocus
                                autoComplete="off" required readOnly={portfolio.renamingAccount} onInput={clearRenameMessage}
                                aria-invalid={renameInvalid || undefined} aria-describedby="account-rename-status" />
                        </div>
                        <div className="account-rename-actions">
                            <button disabled={accountWritePending} className="button primary" type="submit">
                                {portfolio.renamingAccount ? 'Saving…' : 'Save name'}
                            </button>
                            <button disabled={portfolio.renamingAccount} className="button quiet" type="button"
                                onClick={() => { clearRenameMessage(); closeRename(editing.id); }}>Cancel</button>
                        </div>
                    </div>
                </form>
            )}
            <Status id="account-rename-status" className="accounts-status status" message={renameMessage}/>
            <form id="account-form" aria-busy={portfolio.creatingAccount || undefined} onSubmit={portfolio.createAccount} className="account-create" aria-label="Create an investment account">
              <div className="account-field-group">
                <div className="account-create-row">
                  <div className="field">
                    <label htmlFor="account-name">Add an investment account</label>
                    <input id="account-name" onInput={portfolio.clearAccountError} readOnly={portfolio.creatingAccount} aria-invalid={portfolio.accountInvalid || undefined} name="name" type="text" placeholder="e.g. Long-term investing" autoComplete="off" required aria-describedby="account-name-hint account-create-status" />
                  </div>
                  <button id="create-account" disabled={accountWritePending} className="button primary" type="submit">{portfolio.creatingAccount ? "Creating…" : "Create account"}</button>
                </div>
                <p id="account-name-hint" className="field-hint">Use a unique name for this local account.</p>
                <Status id="account-create-status" message={portfolio.accountWriteMessage}/>
              </div>
            </form>
          </section>
        </>
    );
}
