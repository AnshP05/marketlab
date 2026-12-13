import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type Account, type Holding } from './api';

export type Message = { text: string; tone?: 'success' | 'error' | 'partial' | 'stale' };

export function usePortfolio() {
    const [accounts, setAccounts] = useState<Account[] | null>(null);
    const [holdings, setHoldings] = useState<Holding[] | null>(null);
    const [accountsMessage, setAccountsMessage] = useState<Message>({ text: 'Loading accounts…' });
    const [holdingsMessage, setHoldingsMessage] = useState<Message>({ text: '' });
    const [accountWriteMessage, setAccountWriteMessage] = useState<Message>({ text: '' });
    const [holdingWriteMessage, setHoldingWriteMessage] = useState<Message>({ text: '' });
    const [accountInvalid, setAccountInvalid] = useState(false);
    const [loadingAccounts, setLoadingAccounts] = useState(false);
    const [loadingHoldings, setLoadingHoldings] = useState(false);
    const [creatingAccount, setCreatingAccount] = useState(false);
    const [renamingAccount, setRenamingAccount] = useState(false);
    const [savingHolding, setSavingHolding] = useState(false);
    const [filter, setFilter] = useState('');

    const accountSelect = useRef<HTMLSelectElement>(null);
    const filterSelect = useRef<HTMLSelectElement>(null);
    const selection = useRef({ account: '', filter: '' });
    const accountRead = useRef(0);
    const holdingsRead = useRef(0);
    const pending = useRef({ account: false, holding: false });

    useLayoutEffect(() => {
        if (accountSelect.current) accountSelect.current.value = selection.current.account;
        if (filterSelect.current) filterSelect.current.value = selection.current.filter;
    }, [accounts]);

    async function loadAccounts(preferredAccount?: number) {
        const version = ++accountRead.current;
        const account = preferredAccount === undefined ? accountSelect.current?.value ?? '' : String(preferredAccount);
        const filter = filterSelect.current?.value ?? '';
        setLoadingAccounts(true);
        setAccountsMessage({ text: 'Loading accounts…' });
        try {
            const loaded = await api.accounts();
            if (version !== accountRead.current) return false;
            const has = (id: string) => loaded.some(record => String(record.id) === id);
            selection.current = { account: has(account) ? account : '', filter: has(filter) ? filter : '' };
            setFilter(selection.current.filter);
            setAccounts(loaded);
            setAccountsMessage({ text: loaded.length
                ? `${loaded.length} saved account${loaded.length === 1 ? '' : 's'}.`
                : 'No accounts yet. An account must exist before you can record a holding.' });
            return true;
        } catch (error) {
            if (version !== accountRead.current) return false;
            setAccountsMessage({ tone: 'error', text: error instanceof ApiError
                ? error.message : 'Unable to load accounts. Try refreshing accounts.' });
            return false;
        } finally {
            if (version === accountRead.current) setLoadingAccounts(false);
        }
    }

    async function loadHoldings() {
        const version = ++holdingsRead.current;
        setLoadingHoldings(true);
        setHoldingsMessage({ text: 'Refreshing positions…' });
        try {
            const loaded = await api.openingPositions();
            if (version !== holdingsRead.current) return;
            setHoldings(loaded);
            setHoldingsMessage({ text: '' });
        } catch (error) {
            if (version !== holdingsRead.current) return;
            setHoldingsMessage({ tone: 'error', text: error instanceof ApiError
                ? `${error.message} Display has not been refreshed.`
                : 'Unable to refresh positions. Display has not been refreshed.' });
        } finally {
            if (version === holdingsRead.current) setLoadingHoldings(false);
        }
    }

    useEffect(() => {
        void loadAccounts();
        void loadHoldings();
    }, []);

    async function createAccount(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        if (pending.current.account || !form.reportValidity()) return;
        const input = form.elements.namedItem('name') as HTMLInputElement;
        const name = input.value.trim();
        if (!name) {
            setAccountInvalid(true);
            setAccountWriteMessage({ text: 'Enter an account name, using more than spaces.', tone: 'error' });
            input.focus();
            return;
        }
        pending.current.account = true;
        setCreatingAccount(true);
        setAccountInvalid(false);
        setAccountWriteMessage({ text: 'Creating your account…' });
        try {
            const { account_id: id } = await api.createAccount(name);
            if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Unconfirmed account identity');
            input.value = '';
            const refreshed = await loadAccounts(id);
            setAccountWriteMessage(refreshed
                ? { text: 'Account created and selected. You can now add an opening holding.', tone: 'success' }
                : { text: 'Account created. Refresh accounts to load it before adding a holding.' });
        } catch (error) {
            if (error instanceof ApiError && (error.status === 409 || error.status === 422)) setAccountInvalid(true);
            setAccountWriteMessage({ tone: 'error', text: error instanceof ApiError
                ? error.message : 'Could not confirm account creation. Refresh accounts before trying again.' });
        } finally {
            pending.current.account = false;
            setCreatingAccount(false);
        }
    }

    async function renameAccount(id: number, name: string) {
        if (pending.current.account) return;
        pending.current.account = true;
        setRenamingAccount(true);
        try {
            const saved = await api.renameAccount(id, name);
            if (saved?.id !== id || typeof saved.name !== 'string' || !saved.name.trim()) {
                throw new Error('Unconfirmed account rename');
            }
            setAccounts(current => current?.map(account => account.id === id ? saved : account) ?? null);
            setHoldings(current => current?.map(holding => holding.account_id === id
                ? { ...holding, account_name: saved.name } : holding) ?? null);
            await Promise.all([loadAccounts(), loadHoldings()]);
            return saved;
        } finally {
            pending.current.account = false;
            setRenamingAccount(false);
        }
    }

    async function saveHolding(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        if (pending.current.holding || accountSelect.current?.disabled || !form.reportValidity()) return;
        const input = new FormData(form);
        const accountId = Number(input.get('account_id'));
        const ticker = String(input.get('ticker') ?? '').trim();
        const quantity = String(input.get('quantity') ?? '');
        if (!Number.isSafeInteger(accountId) || accountId <= 0 || !ticker) {
            setHoldingWriteMessage({ text: 'Select an account and enter a ticker symbol.', tone: 'error' });
            return;
        }
        if (!/^[0-9]+(?:\.[0-9]{1,6})?$/.test(quantity) || !/[1-9]/.test(quantity)) {
            setHoldingWriteMessage({ text: 'Enter a positive share quantity with up to 6 decimal places, such as 2.25.', tone: 'error' });
            return;
        }
        pending.current.holding = true;
        setSavingHolding(true);
        setHoldingWriteMessage({ text: 'Saving your opening holding…' });
        try {
            const response = await api.saveHolding({ account_id: accountId, ticker, quantity });
            setHoldingWriteMessage({ text: `Opening holding saved (reference ${response.position_id}).`, tone: 'success' });
            await loadHoldings();
        } catch (error) {
            setHoldingWriteMessage({ tone: 'error', text: error instanceof ApiError
                ? error.message : 'Could not confirm the save. Refresh positions before trying again.' });
        } finally {
            pending.current.holding = false;
            setSavingHolding(false);
        }
    }

    const accountsAvailable = Boolean(accounts?.length) && !loadingAccounts && accountsMessage.tone !== 'error';
    return {
        accounts: accounts ?? [], holdings: holdings ?? [], holdingsLoaded: holdings !== null,
        accountCount: accountsMessage.tone === 'error' ? '—' : accounts?.length ?? '—',
        accountsMessage, holdingsMessage, accountWriteMessage, holdingWriteMessage, accountInvalid,
        loadingAccounts, loadingHoldings, creatingAccount, renamingAccount, savingHolding, accountsAvailable,
        accountSelect, filterSelect, filter, setFilter, loadAccounts, loadHoldings, createAccount, renameAccount, saveHolding,
        clearAccountError() { setAccountInvalid(false); setAccountWriteMessage({ text: '' }); },
    };
}
