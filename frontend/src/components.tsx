import type { Account } from './api';
import type { useMarketData } from './useMarketData';
import type { Message, usePortfolio } from './usePortfolio';

export type MarketData = ReturnType<typeof useMarketData>;
export type PanelProps = { portfolio: ReturnType<typeof usePortfolio>; market: MarketData; visible: boolean };

export function Status({ id, message, className = 'status' }: { id?: string; message: Message; className?: string }) {
    return <p id={id} className={className} data-state={message.tone ?? ''} role="status">{message.text}</p>;
}

export function Initials({ text, upper = true }: { text: string; upper?: boolean }) {
    const initials = text.slice(0, 2);
    return <span className="asset-icon" aria-hidden="true">{upper ? initials.toUpperCase() : initials}</span>;
}

export function AccountOptions({ accounts }: { accounts: Account[] }) {
    return accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>);
}
