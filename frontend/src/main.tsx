import { useLayoutEffect, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Accounts } from './Accounts';
import { IconSymbols, HeroArtwork } from './Artwork';
import { Holdings } from './Holdings';
import { Overview } from './Overview';
import { useMarketData } from './useMarketData';
import { usePortfolio } from './usePortfolio';
import './styles.css';

const views = {
    overview: { label: 'Overview', icon: 'grid', title: 'Portfolio overview', description: 'Investment accounts and recorded opening positions.' },
    holdings: { label: 'Holdings', icon: 'table', title: 'Your holdings', description: 'View exact share quantities and refresh stock quotes.' },
    accounts: { label: 'Accounts', icon: 'wallet', title: 'Investment accounts', description: 'Create and view your investment accounts.' },
};
type View = keyof typeof views;

function currentView(): View {
    const view = location.hash.slice(1);
    return Object.hasOwn(views, view) ? view as View : 'overview';
}

function Icon({ name }: { name: string }) {
    return <svg className="icon" aria-hidden="true"><use href={`#i-${name}`}/></svg>;
}

function Sidebar({ view, navigate }: { view: View; navigate: (view: View) => void }) {
    return (
        <aside className="sidebar" aria-label="Workspace navigation">
            <a className="brand" href="#overview" aria-label="MarketLab overview">
                <span className="brand-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 18V6h2l6 7 6-7h2v12M7 18v-6l5 6 5-6v6"/></svg></span>MarketLab
            </a>
            <p className="nav-label">Portfolio</p>
            <nav className="nav-list" aria-label="Portfolio">
                {(Object.keys(views) as View[]).map(id => (
                    <button key={id} className="nav-item" data-nav={id} aria-current={id === view ? 'page' : undefined} onClick={() => navigate(id)}>
                        <Icon name={views[id].icon}/>{views[id].label}
                    </button>
                ))}
            </nav>
        </aside>
    );
}

function App() {
    const [view, setView] = useState(currentView);
    const portfolio = usePortfolio();
    const market = useMarketData(portfolio.holdings);

    useLayoutEffect(() => {
        document.body.dataset.view = view;
        document.title = `MarketLab · ${views[view].title}`;
    }, [view]);

    useLayoutEffect(() => {
        const onHashChange = () => setView(currentView());
        window.addEventListener('hashchange', onHashChange);
        return () => window.removeEventListener('hashchange', onHashChange);
    }, []);

    function navigate(next: View, focusId?: string) {
        flushSync(() => setView(next));
        if (location.hash !== `#${next}`) location.hash = next;
        if (focusId) document.getElementById(focusId)?.focus();
        else window.scrollTo(0, 0);
    }

    function skip(event: MouseEvent<HTMLAnchorElement>) {
        event.preventDefault();
        document.getElementById('main')?.focus();
    }

    return (
        <>
            <IconSymbols/>
            <a className="skip" href="#main" onClick={skip}>Skip to content</a>
            <Sidebar view={view} navigate={navigate}/>
            <div className="shell">
                <header className="topbar">
                    <div className="breadcrumb">Portfolio <span aria-hidden="true">/</span><span id="breadcrumb-current">{views[view].label}</span></div>
                    <span className="local-state"><span className="dot" aria-hidden="true"/>Local workspace</span>
                </header>
                <main id="main" tabIndex={-1}>
                    <div className="page-intro">
                        <div className="intro-copy">
                            <h1 id="page-title">{views[view].title}</h1>
                            <p className="subtext" id="page-description">{views[view].description}</p>
                            <div className="page-actions">
                                <button className="button quiet" type="button" data-go="accounts" onClick={() => navigate('accounts', 'account-name')}><Icon name="wallet"/>Add account</button>
                                <button className="button primary" type="button" data-go="holdings" onClick={() => navigate('holdings', 'ticker')}><Icon name="plus"/>Add holding</button>
                            </div>
                        </div>
                        <div className="hero-visual view-block" data-views="overview" hidden={view !== 'overview'}><HeroArtwork/></div>
                    </div>
                    <Overview portfolio={portfolio} market={market} visible={view === 'overview'}/>
                    <Holdings portfolio={portfolio} market={market} visible={view !== 'accounts'}/>
                    <Accounts portfolio={portfolio} visible={view !== 'holdings'}/>
                </main>
            </div>
        </>
    );
}

createRoot(document.getElementById('root')!).render(<App/>);
