export type Account = { id: number; name: string };
export type Holding = {
    position_id: number;
    account_id: number;
    account_name: string;
    symbol: string;
    shares: string;
};
type QuoteMetadata = { symbol: string; currency: 'USD'; source: string; as_of: string };
export type Quote = QuoteMetadata & { price: string };
export type HoldingValue = QuoteMetadata & { value: string };
export type BatchValue =
    | (HoldingValue & { position_id: number; status: 'priced' })
    | { position_id: number; symbol: string; status: 'unavailable'; value: null };
export type AccountValuation = {
    account_id: number;
    value: number;
    currency: 'USD';
    priced: number;
    total_holdings: number;
    unpriced_position_ids: number[];
};
export type PortfolioSnapshot = {
    status: 'full' | 'partial' | 'empty';
    value: string | null;
    priced_count: number;
    holding_count: number;
    missing_symbols: string[];
    accounts?: AccountValuation[];
};
export type OpeningInput = { account_id: number; ticker: string; quantity: string };
export type BuyInput = OpeningInput & { price: string };
export type Buy = Holding & { trade_id: number; price: string };
export type SymbolMatch = { symbol: string; name: string };

export class ApiError extends Error {
    constructor(public readonly status: number, detail?: unknown) {
        if (Array.isArray(detail)) {
            detail = detail.map(error => `${error.loc.at(-1)}: ${error.msg}`).join('; ');
        }
        super(`Error ${status}: ${typeof detail === 'string' ? detail : 'The request could not be completed.'}`);
    }
}

async function request<T>(path: string, options?: RequestInit, opaqueError = false): Promise<T> {
    const response = await fetch(`/api/v1${path}`, options);
    if (!response.ok && opaqueError) throw new ApiError(response.status);
    const data = await response.json();
    if (!response.ok) throw new ApiError(response.status, data?.detail);
    return data;
}

function writeJson<T>(method: 'POST' | 'PATCH', path: string, body: object) {
    return request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function getMarketData<T>(path: string, signal: AbortSignal) {
    return request<T>(path, { signal }, true);
}

export const api = {
    accounts: async () => (await request<{ accounts: Account[] }>('/accounts')).accounts,
    createAccount: (name: string) => writeJson<{ account_id: number }>('POST', '/accounts', { name }),
    renameAccount: (id: number, name: string) => writeJson<Account>('PATCH', `/accounts/${id}`, { name }),
    holdings: async () => (await request<{ holdings: Holding[] }>('/holdings')).holdings,
    saveHolding: (input: OpeningInput) => writeJson<{ position_id: number }>('POST', '/holdings/opening', input),
    buys: async () => (await request<{ buys: Buy[] }>('/holdings/buys')).buys,
    saveBuy: (input: BuyInput) => writeJson<{ position_id: number; trade_id: number }>('POST', '/holdings/buys', input),
    matchingSymbols: async (query: string, signal: AbortSignal) => {
        const data = await request<{ matches: SymbolMatch[] }>(`/matching-symbols?${new URLSearchParams({ q: query })}`, { signal });
        if (!Array.isArray(data?.matches) || data.matches.some(match =>
            typeof match?.symbol !== 'string' || !match.symbol.trim()
            || typeof match.name !== 'string' || !match.name.trim())) {
            throw new Error('Invalid ticker search response');
        }
        return data.matches;
    },
    quote: (symbol: string, signal: AbortSignal) =>
        getMarketData<Quote>(`/live-quotes?${new URLSearchParams({ symbol })}`, signal),
    holdingValue: (id: number, signal: AbortSignal) =>
        getMarketData<HoldingValue>(`/holdings/value?${new URLSearchParams({ position_id: String(id) })}`, signal),
    batchValues: (signal: AbortSignal) => getMarketData<{ holdings: BatchValue[] }>('/holdings/values', signal),
    snapshot: (signal: AbortSignal) => getMarketData<PortfolioSnapshot>('/holdings/portfolio-snapshot', signal),
};

const decimalPattern = /^[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/;
export function isDecimalText(value: unknown): value is string {
    return typeof value === 'string' && decimalPattern.test(value);
}

export function isPositiveDecimalText(value: unknown): value is string {
    return isDecimalText(value) && /[1-9]/.test(value.split(/[eE]/)[0]);
}

export function hasQuoteMetadata(snapshot: QuoteMetadata, symbol: string) {
    return snapshot?.symbol === symbol && snapshot.currency === 'USD'
        && typeof snapshot.source === 'string' && Boolean(snapshot.source)
        && typeof snapshot.as_of === 'string' && Number.isFinite(Date.parse(snapshot.as_of));
}

export async function withTimeout<T>(milliseconds: number, call: (signal: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), milliseconds);
    try {
        return await call(controller.signal);
    } finally {
        clearTimeout(timeout);
    }
}
