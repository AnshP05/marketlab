import { useRef, useState } from 'react';
import {
    api, ApiError, hasQuoteMetadata, isDecimalText, isPositiveDecimalText, withTimeout,
    type BatchValue, type Holding, type HoldingValue, type PortfolioSnapshot, type Quote,
} from './api';
import type { Message } from './usePortfolio';

type QuoteState = { quote?: Quote; pending?: boolean; error?: string };
type ValueState = { snapshot?: HoldingValue; pending?: boolean; error?: string };
type Batch = 'prices' | 'values' | 'snapshot' | null;

function hasPending(states: Iterable<{ pending?: boolean }>) {
    return [...states].some(state => state.pending);
}

function describe(error: unknown, timeout: string, fallback: string) {
    if (error instanceof Error && error.name === 'AbortError') return timeout;
    if (!(error instanceof Error) || error instanceof TypeError || error instanceof SyntaxError || error instanceof ApiError) return fallback;
    return error.message;
}

function statusOf(error: unknown) {
    return error instanceof ApiError ? error.status : 0;
}

function validatedBatch(payload: { holdings: BatchValue[] }, holdings: Holding[]) {
    if (!Array.isArray(payload?.holdings)) throw new Error('The valuation response could not be verified.');
    const symbols = new Map(holdings.map(holding => [holding.position_id, holding.symbol]));
    const seen = new Set<number>();
    for (const row of payload.holdings) {
        if (!Number.isSafeInteger(row?.position_id) || seen.has(row.position_id) || typeof row.symbol !== 'string'
            || (symbols.has(row.position_id) && symbols.get(row.position_id) !== row.symbol)
            || (row.status === 'priced'
                ? !hasQuoteMetadata(row, row.symbol) || !isPositiveDecimalText(row.value)
                : row.status !== 'unavailable' || row.value !== null)) {
            throw new Error('The valuation response could not be verified.');
        }
        seen.add(row.position_id);
    }
    return payload.holdings;
}

function snapshotMessage(snapshot: PortfolioSnapshot): Message {
    const { status, value, priced_count: priced, holding_count: holdings, missing_symbols: missing } = snapshot;
    if (!Number.isSafeInteger(priced) || !Number.isSafeInteger(holdings) || priced < 0 || priced > holdings
        || !Array.isArray(missing) || missing.some(symbol => typeof symbol !== 'string' || !symbol)) {
        throw new Error('Snapshot response unavailable.');
    }
    if (snapshot.accounts !== undefined) {
        const accounts = snapshot.accounts;
        if (!Array.isArray(accounts) || accounts.some(account =>
            !Number.isSafeInteger(account?.account_id) || account.currency !== 'USD'
            || !Number.isFinite(account.value) || account.value < 0
            || !Number.isSafeInteger(account.priced) || !Number.isSafeInteger(account.total_holdings)
            || account.priced < 0 || account.priced > account.total_holdings
            || !Array.isArray(account.unpriced_position_ids)
            || account.unpriced_position_ids.length !== account.total_holdings - account.priced
            || account.unpriced_position_ids.some(id => !Number.isSafeInteger(id)))) {
            throw new Error('Snapshot response unavailable.');
        }
    }
    const coverage = `${priced} of ${holdings} holdings priced`;
    if (status === 'empty' && holdings === 0 && value === null) return { text: 'No holdings recorded yet.' };
    if (status === 'partial' && priced < holdings && value === null && missing.length) {
        return { text: `Total unavailable · ${coverage} · Missing quotes: ${missing.join(', ')}`, tone: 'partial' };
    }
    if (status === 'full' && holdings > 0 && priced === holdings && !missing.length && isDecimalText(value)) {
        return { text: `${coverage} · Snapshot refreshed.`, tone: 'success' };
    }
    throw new Error('Snapshot response unavailable.');
}

export function useMarketData(holdings: Holding[]) {
    const [quotes, setQuotes] = useState(() => new Map<string, QuoteState>());
    const [values, setValues] = useState(() => new Map<number, ValueState>());
    const [batch, setBatch] = useState<Batch>(null);
    // Refs gate repeated clicks before React commits the next render.
    const currentQuotes = useRef(quotes);
    const currentValues = useRef(values);
    const currentBatch = useRef(batch);
    const valuationVersion = useRef(0);
    const [quoteMessage, setQuoteMessage] = useState<Message>({ text: '' });
    const [valueMessage, setValueMessage] = useState<Message>({ text: '' });
    const [overviewMessage, setOverviewMessage] = useState<Message>({ text: 'Refresh to load a value.' });
    const [overviewSnapshot, setOverviewSnapshot] = useState<PortfolioSnapshot | null>(null);
    const [coverage, setCoverage] = useState<{ priced: number; total: number } | null>(null);
    const [priceBatchLabel, setPriceBatchLabel] = useState('Refresh all prices');
    const symbols = [...new Set(holdings.map(holding => holding.symbol))];
    const batchTimeout = 15000 + 10000 * symbols.length;
    const quotePending = () => hasPending(currentQuotes.current.values());
    const valuationBlocked = () => Boolean(currentBatch.current) || quotePending() || hasPending(currentValues.current.values());

    function updateBatch(next: Batch) {
        currentBatch.current = next;
        setBatch(next);
    }

    function updateQuote(symbol: string, state: QuoteState) {
        currentQuotes.current = new Map(currentQuotes.current).set(symbol, state);
        setQuotes(currentQuotes.current);
    }

    function updateValue(id: number, state: ValueState) {
        currentValues.current = new Map(currentValues.current).set(id, state);
        setValues(currentValues.current);
    }

    function invalidateValuations() {
        valuationVersion.current++;
        currentValues.current = new Map();
        setValues(currentValues.current);
        setCoverage(null);
        setValueMessage({ text: '' });
        setOverviewSnapshot(null);
        setOverviewMessage({ text: 'Refresh to load a value.' });
    }

    function markUnavailable(id: number, message: string) {
        const snapshot = currentValues.current.get(id)?.snapshot;
        updateValue(id, { snapshot, error: snapshot ? `${message} Showing previous value.` : message });
    }

    async function refreshQuote(symbol: string, inBatch = false) {
        if (currentQuotes.current.get(symbol)?.pending || (currentBatch.current && !inBatch)) return { ok: false, stop: false };
        const previous = currentQuotes.current.get(symbol)?.quote;
        updateQuote(symbol, { quote: previous, pending: true });
        if (!inBatch) setQuoteMessage({ text: `Fetching latest available quote for ${symbol}…` });
        try {
            const quote = await withTimeout(15000, signal => api.quote(symbol, signal));
            if (!hasQuoteMetadata(quote, symbol) || !isPositiveDecimalText(quote.price)) {
                throw new Error('Quote response could not be verified.');
            }
            updateQuote(symbol, { quote });
            if (!inBatch) setQuoteMessage({
                text: `Quote updated for ${symbol}. The displayed time is the provider's quote time.`, tone: 'success',
            });
            return { ok: true, stop: false };
        } catch (error) {
            const status = statusOf(error);
            const fallback = status === 429 ? 'Quote limit reached. Try again later.'
                : status === 422 ? 'This symbol could not be requested.'
                : status ? 'Quote unavailable. Try again later.' : 'Could not load the quote. Try again later.';
            const message = describe(error, 'Quote request timed out.', fallback);
            updateQuote(symbol, { quote: previous, error: message });
            if (!inBatch) setQuoteMessage({ text: `${symbol}: ${message}${previous ? ' Previous quote retained.' : ''}`, tone: 'error' });
            return { ok: false, stop: status === 429 || status >= 500 && status !== 502 };
        }
    }

    async function refreshAllPrices() {
        if (currentBatch.current || !symbols.length) return;
        if (quotePending()) {
            setQuoteMessage({ text: 'Wait for the current price request to finish, then refresh all.' });
            return;
        }
        updateBatch('prices');
        try {
            await loadAllPrices();
        } finally {
            updateBatch(null);
        }
    }

    async function loadAllPrices() {
        let updated = 0;
        let failed = 0;
        try {
            for (const symbol of symbols) {
                const step = updated + failed + 1;
                setPriceBatchLabel(`Refreshing ${step}/${symbols.length}…`);
                setQuoteMessage({ text: `Refreshing all holdings: ${step}/${symbols.length} unique symbols…` });
                const result = await refreshQuote(symbol, true);
                if (result.ok) updated++;
                else failed++;
                if (result.stop) break;
            }
            const skipped = symbols.length - updated - failed;
            setQuoteMessage({ text: `${updated} updated, ${failed} unavailable${skipped ? `, ${skipped} not requested after a provider error` : ''}. Across all accounts; previous quotes are retained if refresh fails.`,
                tone: failed || skipped ? 'error' : 'success' });
        } finally {
            setPriceBatchLabel('Refresh all prices');
        }
    }

    async function refreshHoldingValue({ position_id: id, symbol }: Holding) {
        const previous = currentValues.current.get(id);
        if ((currentBatch.current && currentBatch.current !== 'prices') || previous?.pending || !Number.isSafeInteger(id)) return;
        const version = valuationVersion.current;
        updateValue(id, { snapshot: previous?.snapshot, pending: true });
        try {
            const snapshot = await withTimeout(15000, signal => api.holdingValue(id, signal));
            if (version !== valuationVersion.current) return;
            if (!hasQuoteMetadata(snapshot, symbol) || !isPositiveDecimalText(snapshot.value)) {
                throw new Error('Value response could not be verified.');
            }
            updateValue(id, { snapshot });
        } catch (error) {
            if (version !== valuationVersion.current) return;
            const status = statusOf(error);
            const fallback = status === 404 ? 'Holding unavailable. Refresh your holdings.'
                : status === 429 ? 'Quote limit reached. Try again later.' : 'Value unavailable. Try again later.';
            markUnavailable(id, describe(error, 'Value request timed out.', fallback));
        }
    }

    async function refreshAllValues() {
        if (valuationBlocked() || !holdings.length) return;
        updateBatch('values');
        try {
            await loadAllValues();
        } finally {
            updateBatch(null);
        }
    }

    async function loadAllValues() {
        const version = valuationVersion.current;
        setCoverage(null);
        setValueMessage({ text: 'Fetching quotes for all accounts…' });
        try {
            const rows = validatedBatch(await withTimeout(batchTimeout, api.batchValues), holdings);
            if (version !== valuationVersion.current) return false;
            let priced = 0;
            for (const row of rows) {
                if (row.status === 'priced') {
                    updateValue(row.position_id, { snapshot: row });
                    priced++;
                } else {
                    markUnavailable(row.position_id, 'Quote unavailable.');
                }
            }
            const unavailable = rows.length - priced;
            setCoverage(rows.length ? { priced, total: rows.length } : null);
            setValueMessage({ text: rows.length ? `${priced} priced · ${unavailable} unavailable` : 'No recorded holdings to value.',
                tone: unavailable ? 'partial' : 'success' });
            return true;
        } catch (error) {
            if (version !== valuationVersion.current) return false;
            for (const { position_id: id } of holdings) {
                if (currentValues.current.get(id)?.snapshot) markUnavailable(id, 'Batch refresh failed.');
            }
            const rateLimited = statusOf(error) === 429;
            const fallback = rateLimited ? 'Quote limit reached. Try again later.' : 'Values could not be refreshed. Try again later.';
            setValueMessage({ tone: 'error', text: describe(error, 'The value refresh timed out.', fallback) });
            return !rateLimited;
        }
    }

    async function refreshSnapshot() {
        if (valuationBlocked()) return;
        updateBatch('snapshot');
        try {
            if (await loadSnapshot() && holdings.length && await loadAllValues()) {
                await loadAllPrices();
            }
        } finally {
            updateBatch(null);
        }
    }

    async function loadSnapshot() {
        const version = valuationVersion.current;
        setOverviewMessage({ text: overviewSnapshot ? 'Refreshing. Showing previous snapshot.' : 'Refreshing snapshot…' });
        try {
            const snapshot = await withTimeout(batchTimeout, api.snapshot);
            if (version !== valuationVersion.current) return false;
            const message = snapshotMessage(snapshot);
            setOverviewSnapshot(snapshot);
            setOverviewMessage(message);
            return snapshot.status !== 'empty';
        } catch (error) {
            if (version !== valuationVersion.current) return false;
            const rateLimited = statusOf(error) === 429;
            const message = rateLimited ? 'Quote limit reached. Try again later.' : 'Could not refresh the portfolio snapshot.';
            const previous = overviewSnapshot ? ' Showing previous snapshot.' : '';
            setOverviewMessage({ text: message + previous, tone: 'error' });
            return !rateLimited;
        }
    }

    return {
        quotes, values, batch, valuationBlocked: Boolean(batch) || hasPending(quotes.values()) || hasPending(values.values()),
        quoteMessage, valueMessage, overviewMessage, overviewSnapshot, coverage, priceBatchLabel,
        refreshQuote, refreshAllPrices, refreshHoldingValue, refreshAllValues, refreshSnapshot, invalidateValuations,
    };
}
