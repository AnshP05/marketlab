import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, type SymbolMatch } from './api';
import { Status } from './components';
import type { Message } from './usePortfolio';

export function TickerField({ id = 'ticker' }: { id?: string }) {
    const input = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const [matches, setMatches] = useState<SymbolMatch[]>([]);
    const [message, setMessage] = useState<Message>({ text: '' });
    const [active, setActive] = useState(-1);

    useEffect(() => {
        if (!query) return;
        const controller = new AbortController();
        let current = true;
        const debounce = window.setTimeout(async () => {
            const timeout = window.setTimeout(() => controller.abort(), 15000);
            setMessage({ text: 'Searching tickers…' });
            try {
                const results = await api.matchingSymbols(query, controller.signal);
                if (!current) return;
                setMatches(results);
                setMessage({ text: results.length ? '' : 'No matching tickers found.' });
            } catch {
                if (current) setMessage({ text: 'Ticker search is unavailable. Try again.', tone: 'error' });
            } finally {
                window.clearTimeout(timeout);
            }
        }, 300);
        return () => {
            current = false;
            window.clearTimeout(debounce);
            controller.abort();
        };
    }, [query]);

    useEffect(() => {
        if (active >= 0) document.getElementById(`${id}-match-${active}`)?.scrollIntoView({ block: 'nearest' });
    }, [active, id]);

    function updateQuery(next: string) {
        if (next === query) return;
        setQuery(next);
        setMatches([]);
        setMessage({ text: '' });
        setActive(-1);
    }

    function selectMatch(match: SymbolMatch) {
        if (input.current) input.current.value = match.symbol;
        updateQuery('');
    }

    function handleKey(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key === 'Escape' && query) {
            event.preventDefault();
            updateQuery('');
        }
        if (!matches.length) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive(index => index < 0 && step < 0 ? matches.length - 1 : (index + step + matches.length) % matches.length);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            selectMatch(matches[Math.max(active, 0)]);
        }
    }

    return (
        <div className="field ticker-field">
            <label htmlFor={id}>Ticker symbol</label>
            <input id={id} name="ticker" ref={input} type="text" placeholder="Ticker or company name"
                autoComplete="off" spellCheck={false} required role="combobox" aria-autocomplete="list"
                aria-expanded={matches.length > 0} aria-controls={`${id}-matches`}
                aria-activedescendant={active >= 0 ? `${id}-match-${active}` : undefined}
                onChange={event => updateQuery(event.currentTarget.value.trim())}
                onBlur={() => updateQuery('')} onKeyDown={handleKey}/>
            <ul id={`${id}-matches`} className="ticker-matches" role="listbox" aria-label="Matching tickers" hidden={!matches.length}>
                {matches.map((match, index) => (
                    <li key={match.symbol} id={`${id}-match-${index}`} role="option" aria-selected={index === active}
                        onPointerDown={event => event.preventDefault()} onClick={() => selectMatch(match)}>
                        <strong>{match.symbol}</strong><span>{match.name}</span>
                    </li>
                ))}
            </ul>
            <Status id={`${id}-search-status`} message={message}/>
        </div>
    );
}
