// Synthetic end-to-end check. Requires installed Node, Chrome and backend/.venv.
// Starts only owned loopback processes and never opens the portfolio database.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const python = join(root, 'backend/.venv/bin/python');
const chrome = process.env.MARKETLAB_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const artifacts = await mkdtemp(join(tmpdir(), 'marketlab-ui-check-'));
const fixture = join(artifacts, 'fixture');
await mkdir(fixture);
const database = join(fixture, 'synthetic.db');
const providerCalls = join(fixture, 'provider-calls.txt');
const unavailableSymbols = join(fixture, 'unavailable-symbols.txt');
const quoteFailure = join(fixture, 'quote-failure.txt');
await writeFile(unavailableSymbols, '');
await writeFile(quoteFailure, '');
const children = new Set();
let socket;
let server;

function start(command, args, readyPattern, cwd = root) {
    return new Promise((accept, reject) => {
        const process = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...globalThis.process.env, PYTHONDONTWRITEBYTECODE: '1' } });
        children.add(process);
        let output = '';
        const timeout = setTimeout(() => reject(new Error('Owned test process did not become ready.')), 20000);
        const collect = chunk => {
            output += chunk.toString();
            const match = output.match(readyPattern);
            if (match) { clearTimeout(timeout); accept({ process, address: match[1] }); }
        };
        process.stdout.on('data', collect);
        process.stderr.on('data', collect);
        process.on('error', error => { clearTimeout(timeout); reject(error); });
        process.on('exit', code => { clearTimeout(timeout); children.delete(process); reject(new Error(`Owned test process exited (${code}): ${output.slice(-1200)}`)); });
    });
}
async function stop(process) {
    if (process.exitCode !== null) return;
    await new Promise(accept => {
        const force = setTimeout(() => process.kill('SIGKILL'), 5000);
        process.once('exit', () => { clearTimeout(force); accept(); });
        process.kill('SIGTERM');
    });
}
const bootstrap = `
import sys
from pathlib import Path
from database import connection
connection.database_path = Path(sys.argv[1])
from app.main import app
# Test-only provider fixture. Never load a real key or contact Finnhub.
import os, io, json
from integrations import finnhub
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit
os.environ['FINNHUB_API_KEY'] = 'synthetic-test-key'
def synthetic_finnhub(request, timeout):
    url = urlsplit(request.full_url)
    query = parse_qs(url.query)
    if url.path.endswith('/search'):
        assert query['exchange'] == ['US']
        term = query['q'][0]
        if term == 'broken':
            return io.BytesIO(b'invalid json')
        matches = [
            {'symbol': 'SYNTHB', 'description': 'Synthetic Beta'},
            {'symbol': 'SYNTHA', 'description': 'Synthetic Alpha'},
        ] if term == 'synthetic company' else []
        return io.BytesIO(json.dumps({'result': matches}).encode())
    symbol = query['symbol'][0]
    with Path(sys.argv[2]).open('a') as calls:
        print(symbol, file=calls)
    failure = Path(sys.argv[4]).read_text()
    if failure == 'rate limit':
        raise HTTPError(request.full_url, 429, 'synthetic rate limit', {}, None)
    if failure == 'invalid JSON':
        return io.BytesIO(b'invalid json')
    if symbol in Path(sys.argv[3]).read_text().splitlines():
        return io.BytesIO(b'{"c":0,"t":0}')
    return io.BytesIO(b'{"c":12.34567890123456789,"t":1767225600}')
finnhub.urlopen = synthetic_finnhub
import uvicorn
uvicorn.run(app, host='127.0.0.1', port=0, log_level='info')
`;
async function startBackend() {
    return start(python, ['-B', '-c', bootstrap, database, providerCalls, unavailableSymbols, quoteFailure], /Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/, join(root, 'backend'));
}
let nextId = 0;
const pending = new Map();
function cdp(method, params = {}) {
    const id = ++nextId;
    return new Promise((accept, reject) => {
        const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 15000);
        pending.set(id, { accept, reject, timeout });
        socket.send(JSON.stringify({ id, method, params }));
    });
}
async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Browser evaluation failed.');
    return result.result.value;
}
async function until(expression) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
        if (await evaluate(expression)) return;
        await new Promise(accept => setTimeout(accept, 75));
    }
    throw new Error(`Browser condition did not become true: ${expression}`);
}
async function enter(account, ticker, shares) {
    await evaluate(`document.getElementById('account-id').value=${JSON.stringify(account)};
        document.getElementById('ticker').value=${JSON.stringify(ticker)};
        document.getElementById('quantity').value=${JSON.stringify(shares)};
        document.getElementById('opening-form').requestSubmit();`);
    await until(`!document.getElementById('open-holding').disabled`);
}
async function screenshot(name) {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const path = join(artifacts, name);
    await writeFile(path, Buffer.from(data, 'base64'));
    console.log(`Screenshot: ${path}`);
}
try {
    execFileSync(python, ['-B', '-c', `
import sqlite3,sys
from pathlib import Path
with sqlite3.connect(sys.argv[1]) as connection:
    connection.executescript(Path(sys.argv[2]).read_text())
    connection.executemany('INSERT INTO accounts(id,name) VALUES (?,?)', [(2,'Synthetic Brokerage'), (7,'Synthetic Retirement')])
`, database, join(root, 'backend/database/schema.sql')]);
    server = await startBackend();
    const browser = await start(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${join(fixture, 'chrome-profile')}`, 'about:blank'], /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/);
    const debugOrigin = browser.address.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '');
    const target = await (await fetch(`${debugOrigin}/json/new?about:blank`, { method: 'PUT' })).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((accept, reject) => { socket.addEventListener('open', accept, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    socket.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        const callback = pending.get(message.id);
        if (!callback) return;
        pending.delete(message.id);
        clearTimeout(callback.timeout);
        if (message.error) callback.reject(new Error(message.error.message));
        else callback.accept(message.result);
    });
    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: server.address });
    await until(`document.getElementById('account-count')?.textContent==='2' && document.getElementById('position-count')?.textContent==='0'`);
    assert.equal(await evaluate(`document.getElementById('account-id').options.length`), 3);
    assert.equal(await evaluate(`document.querySelectorAll('#account-id').length`), 1);
    await evaluate(`document.getElementById('account-id').value='7'; document.getElementById('load-accounts').click()`);
    await until(`!document.getElementById('load-accounts').disabled`);
    assert.equal(await evaluate(`document.getElementById('account-id').value`), '7');
    assert.equal(await evaluate(`document.getElementById('account-id').options.length`), 3);
    const tickerField = "document.getElementById('ticker')";
    const searchStatus = "document.getElementById('ticker-search-status')";
    async function typeTicker(text) {
        await evaluate(`(() => {
            const field = ${tickerField};
            field.focus();
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(text)});
            field.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
    }
    await typeTicker('no match');
    await until(`${searchStatus}.textContent === 'No matching tickers found.'`);
    await typeTicker('broken');
    await until(`${searchStatus}.dataset.state === 'error'`);
    assert.match(await evaluate(`${searchStatus}.textContent`), /Ticker search is unavailable/);
    await typeTicker('  synthetic company  ');
    await until(`${tickerField}.getAttribute('aria-expanded') === 'true'`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#ticker-matches [role="option"]'), row => row.textContent)`), ['SYNTHBSynthetic Beta', 'SYNTHASynthetic Alpha']);
    await evaluate(`document.getElementById('ticker-match-0').click()`);
    assert.equal(await evaluate(`${tickerField}.value`), 'SYNTHB');
    await typeTicker('synthetic company');
    await until(`${tickerField}.getAttribute('aria-expanded') === 'true'`);
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 });
    await until(`${tickerField}.getAttribute('aria-activedescendant') === 'ticker-match-1'`);
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await until(`${tickerField}.getAttribute('aria-expanded') === 'false'`);
    assert.equal(await evaluate(`${tickerField}.value`), 'SYNTHA');
    assert.equal(await evaluate(`document.getElementById('position-count').textContent`), '0');
    await evaluate(`document.getElementById('account-id').value='2'; document.getElementById('quantity').value='2.25'; document.getElementById('opening-form').requestSubmit()`);
    await until(`document.getElementById('position-count').textContent==='1'`);
    console.log('PASS: ticker search through the real route with synthetic Finnhub, no results, provider failure, click and keyboard selection, and saving the selected symbol.');
    await enter('7', 'MICRO', '0.000001');
    await until(`document.getElementById('position-count').textContent==='2'`);
    await enter('2', 'MAXQTY', '9223372036854.775807');
    await until(`document.getElementById('position-count').textContent==='3'`);
    const rows = await evaluate(`Array.from(document.querySelectorAll('#opening-positions-list tr'),row=>Array.from(row.cells).filter(cell=>!cell.matches('[data-quote-cell], [data-value-position]')).map(cell=>cell.textContent))`);
    assert.deepEqual(rows, [['SYSYNTHA', 'Synthetic Brokerage', '2.25'], ['MAMAXQTY', 'Synthetic Brokerage', '9223372036854.775807'], ['MIMICRO', 'Synthetic Retirement', '0.000001']]);
    console.log('PASS: page-load accounts; selected IDs; exact submitted quantities through real POST/GET/SQLite.');
    await enter('2', 'SYNTHA', '2.25');
    assert.match(await evaluate(`document.getElementById('open-holdings-list').textContent`), /Error 409/);
    await evaluate(`document.getElementById('account-id').add(new Option('Synthetic missing account','999'))`);
    await enter('999', 'MISSING', '1');
    assert.match(await evaluate(`document.getElementById('open-holdings-list').textContent`), /Error 404/);
    await enter('2', 'INVALID', '0.0000001');
    assert.match(await evaluate(`document.getElementById('open-holdings-list').textContent`), /positive share quantity/);
    await evaluate(`document.getElementById('portfolio-account').value='7'; document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }))`);
    assert.equal(await evaluate(`document.querySelectorAll('#opening-positions-list tr').length`), 1);
    await evaluate(`document.getElementById('portfolio-account').value=''; document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }))`);
    await evaluate(`globalThis.beforeReload=true`);
    await cdp('Page.reload', { ignoreCache: true });
    await until(`globalThis.beforeReload===undefined && document.getElementById('position-count')?.textContent==='3'`);
    const oldProcessId = server.process.pid;
    await stop(server.process);
    server = await startBackend();
    assert.notEqual(server.process.pid, oldProcessId);
    await evaluate(`globalThis.beforeRestart=true`);
    await cdp('Page.navigate', { url: server.address });
    await until(`globalThis.beforeRestart===undefined && document.getElementById('position-count')?.textContent==='3' && document.getElementById('account-count')?.textContent==='2'`);
    execFileSync(python, ['-B', '-c', `
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as connection:
    assert connection.execute('SELECT quantity_micros FROM opening_positions ORDER BY id').fetchall()==[(2250000,), (1,), (9223372036854775807,)]
`, database]);
    console.log('PASS: HTTP error feedback, invalid input, account filter, browser reload and backend process restart.');
    await evaluate(`globalThis.originalFetch=fetch; globalThis.fetch=()=>Promise.reject(new TypeError('Synthetic offline')); document.getElementById('get-opening-positions').click()`);
    await until(`!document.getElementById('get-opening-positions').disabled`);
    assert.match(await evaluate(`document.getElementById('status-label').textContent`), /not been refreshed/);
    assert.equal(await evaluate(`document.querySelectorAll('#opening-positions-list tr').length`), 3);
    await evaluate(`globalThis.fetch=originalFetch; document.getElementById('get-opening-positions').click()`);
    await until(`document.getElementById('status-label').textContent===''`);
    await evaluate(`globalThis.fetch=async()=>new Response('Synthetic non-JSON response',{status:502}); document.getElementById('get-opening-positions').click()`);
    await until(`!document.getElementById('get-opening-positions').disabled`);
    assert.match(await evaluate(`document.getElementById('status-label').textContent`), /not been refreshed/);
    await evaluate(`globalThis.fetch=()=>{globalThis.pendingSaves=(globalThis.pendingSaves||0)+1;return new Promise((accept,reject)=>globalThis.rejectSave=reject)};
        document.getElementById('account-id').value='2';
        document.getElementById('ticker').value='PENDING';
        document.getElementById('quantity').value='1';
        document.getElementById('opening-form').requestSubmit();
        document.getElementById('opening-form').requestSubmit();`);
    assert.equal(await evaluate(`globalThis.pendingSaves`), 1);
    assert.ok(await evaluate(`document.getElementById('open-holding').disabled`));
    await evaluate(`globalThis.rejectSave(new TypeError('Synthetic failed save'))`);
    await until(`!document.getElementById('open-holding').disabled`);
    assert.match(await evaluate(`document.getElementById('open-holdings-list').textContent`), /Refresh positions before trying again/);
    await evaluate(`globalThis.fetch=originalFetch; document.getElementById('get-opening-positions').click(); document.getElementById('ticker').value=''; document.getElementById('quantity').value=''`);
    await until(`document.getElementById('status-label').textContent===''`);
    console.log('PASS: non-JSON read, pending double-submit protection and ambiguous-save feedback.');
    // Exercise the account feature against the real API and disposable database.
    await evaluate(`globalThis.accountPosts=[];
        globalThis.fetch=(url,options)=>{
            if(url==='/api/v1/accounts' && options?.method==='POST') accountPosts.push(JSON.parse(options.body));
            return originalFetch(url,options);
        };
        document.getElementById('account-name').value='   ';
        document.getElementById('account-form').requestSubmit();`);
    assert.match(await evaluate(`document.getElementById('account-create-status').textContent`), /more than spaces/);
    assert.equal(await evaluate(`accountPosts.length`), 0);
    await evaluate(`document.getElementById('portfolio-account').value='7';
        document.getElementById('account-name').value='  Synthetic Long-term  ';
        document.getElementById('account-form').requestSubmit();`);
    await until(`document.getElementById('account-create-status').dataset.state==='success' && !document.getElementById('create-account').disabled`);
    assert.deepEqual(await evaluate(`accountPosts`), [{ name: 'Synthetic Long-term' }]);
    assert.equal(await evaluate(`document.getElementById('account-count').textContent`), '3');
    assert.equal(await evaluate(`document.getElementById('portfolio-account').value`), '7');
    assert.equal(await evaluate(`document.getElementById('account-id').selectedOptions[0].textContent`), 'Synthetic Long-term');
    const createdAccountId = await evaluate(`document.getElementById('account-id').value`);
    assert.equal(await evaluate(`document.getElementById('account-name').value`), '');
    await evaluate(`document.getElementById('account-name').value='sYnThEtIc LoNg-TeRm'; document.getElementById('account-form').requestSubmit()`);
    await until(`!document.getElementById('create-account').disabled`);
    assert.match(await evaluate(`document.getElementById('account-create-status').textContent`), /Error 409.*duplicate/i);
    assert.equal(await evaluate(`document.getElementById('account-name').value`), 'sYnThEtIc LoNg-TeRm');
    await enter(createdAccountId, 'SYNTHNEW', '1.000001');
    await until(`document.getElementById('position-count').textContent==='4'`);
    await evaluate(`document.getElementById('portfolio-account').value=''; document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }))`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#opening-positions-list tr'),row=>Array.from(row.cells).filter(cell=>!cell.matches('[data-quote-cell], [data-value-position]')).map(cell=>cell.textContent)).at(-1)`), ['SYSYNTHNEW', 'Synthetic Long-term', '1.000001']);
    console.log('PASS: blank-name precheck, exact POST payload, case-insensitive duplicate feedback, refreshed selectors and holding in new account.');

    await evaluate(`globalThis.fetch=(url,options)=>{
        if(url==='/api/v1/accounts' && !options?.method) return Promise.reject(new TypeError('Synthetic read failure'));
        return originalFetch(url,options);
    };
    document.getElementById('account-name').value='Synthetic Reserve'; document.getElementById('account-form').requestSubmit();`);
    await until(`!document.getElementById('create-account').disabled`);
    assert.match(await evaluate(`document.getElementById('account-create-status').textContent`), /Account created. Refresh accounts/);
    assert.ok(await evaluate(`document.getElementById('account-id').disabled`));
    await evaluate(`globalThis.fetch=originalFetch; document.getElementById('load-accounts').click()`);
    await until(`document.getElementById('account-count').textContent==='4'`);
    await evaluate(`globalThis.fetch=()=>{globalThis.pendingAccountSaves=(globalThis.pendingAccountSaves||0)+1;return new Promise((accept,reject)=>globalThis.rejectAccountSave=reject)};
        document.getElementById('account-name').value='Synthetic Pending';
        document.getElementById('account-form').requestSubmit(); document.getElementById('account-form').requestSubmit();`);
    assert.equal(await evaluate(`pendingAccountSaves`), 1);
    assert.ok(await evaluate(`document.getElementById('account-name').readOnly && document.getElementById('create-account').disabled`));
    await evaluate(`rejectAccountSave(new TypeError('Synthetic lost response'))`);
    await until(`!document.getElementById('create-account').disabled`);
    assert.match(await evaluate(`document.getElementById('account-create-status').textContent`), /Refresh accounts before trying again/);
    assert.equal(await evaluate(`pendingAccountSaves`), 1, 'Failed POST must not be automatically retried');
    const renameButton = `document.getElementById('rename-account-${createdAccountId}')`;
    const renameInput = "document.getElementById('account-rename-name')";
    const renameForm = "document.getElementById('account-rename-form')";
    const renameStatus = "document.getElementById('account-rename-status')";
    const renamePath = `/api/v1/accounts/${createdAccountId}`;
    await evaluate(`globalThis.renameRequests = []; globalThis.forceRenameConflict = false;
        globalThis.fetch = (url, options) => {
            if (url === '${renamePath}' && options?.method === 'PATCH') {
                renameRequests.push([url, JSON.parse(options.body)]);
                if (forceRenameConflict) return originalFetch(url, { ...options, body: JSON.stringify({ name: 'Synthetic Brokerage' }) });
            }
            return originalFetch(url, options);
        };
        document.getElementById('account-id').value = '${createdAccountId}';
        document.getElementById('portfolio-account').value = '${createdAccountId}';
        document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }));
        ${renameButton}.click()`);
    assert.equal(await evaluate(`${renameInput}.value`), 'Synthetic Long-term');
    await evaluate(`${renameInput}.value = '   '; ${renameForm}.requestSubmit()`);
    assert.match(await evaluate(`${renameStatus}.textContent`), /more than spaces/);
    await evaluate(`${renameInput}.value = 'sYnThEtIc BrOkErAgE'; ${renameForm}.requestSubmit()`);
    assert.match(await evaluate(`${renameStatus}.textContent`), /already uses that name/);
    assert.equal(await evaluate('renameRequests.length'), 0);
    await evaluate(`forceRenameConflict = true; ${renameInput}.value = 'Synthetic Growth'; ${renameForm}.requestSubmit()`);
    await until(`${renameStatus}.textContent.includes('Error 409')`);
    assert.equal(await evaluate(`${renameInput}.value`), 'Synthetic Growth');
    assert.equal(await evaluate(`${renameButton}.getAttribute('aria-label')`), 'Rename Synthetic Long-term');
    await evaluate(`forceRenameConflict = false; ${renameInput}.value = '  Synthetic Growth  '; ${renameForm}.requestSubmit()`);
    await until(`${renameStatus}.dataset.state === 'success' && !${renameForm}`);
    assert.deepEqual(await evaluate('renameRequests'), [[renamePath, { name: 'Synthetic Growth' }], [renamePath, { name: 'Synthetic Growth' }]]);
    assert.equal(await evaluate(`${renameButton}.getAttribute('aria-label')`), 'Rename Synthetic Growth');
    assert.equal(await evaluate(`document.getElementById('account-id').selectedOptions[0].textContent`), 'Synthetic Growth');
    assert.equal(await evaluate(`document.getElementById('portfolio-account').value`), createdAccountId);
    assert.equal(await evaluate(`document.querySelector('#opening-positions-list .account-name').textContent`), 'Synthetic Growth');
    console.log('PASS: account rename validates blank and duplicate names, handles a real 409, and preserves the selected account and holdings.');
    await evaluate(`globalThis.fetch=originalFetch; globalThis.beforeAccountReload=true`);
    await cdp('Page.reload', { ignoreCache: true });
    await until(`globalThis.beforeAccountReload===undefined && document.getElementById('account-count')?.textContent==='4' && document.getElementById('position-count')?.textContent==='4'`);
    const accountProcessId = server.process.pid;
    await stop(server.process);
    server = await startBackend();
    assert.notEqual(server.process.pid, accountProcessId);
    await evaluate(`globalThis.beforeAccountRestart=true`);
    await cdp('Page.navigate', { url: server.address });
    await until(`globalThis.beforeAccountRestart===undefined && document.getElementById('account-count')?.textContent==='4' && document.getElementById('position-count')?.textContent==='4'`);
    assert.equal(await evaluate(`Array.from(document.getElementById('account-id').options).find(option=>option.value===${JSON.stringify(createdAccountId)})?.textContent`), 'Synthetic Growth');
    execFileSync(python, ['-B', '-c', `
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as connection:
    assert connection.execute('SELECT name FROM accounts ORDER BY id').fetchall()==[('Synthetic Brokerage',),('Synthetic Retirement',),('Synthetic Growth',),('Synthetic Reserve',)]
    assert connection.execute('SELECT quantity_micros FROM opening_positions ORDER BY id').fetchall()==[(2250000,), (1,), (9223372036854775807,), (1000001,)]
`, database]);
    console.log('PASS: account creation and rename persist through browser reload and real backend restart.');
    // Existing views only. Navigation stays local and leaves the API state intact.
    await evaluate(`globalThis.navigationRequests=[];globalThis.navigationOriginalFetch=fetch;
        globalThis.fetch=(...args)=>{navigationRequests.push(args[0]);return navigationOriginalFetch(...args)};
        document.querySelector('[data-go="accounts"]').click()`);
    assert.equal(await evaluate(`document.getElementById('page-title').textContent`), 'Investment accounts');
    assert.equal(await evaluate(`document.activeElement.id`), 'account-name');
    assert.ok(await evaluate(`!document.querySelector('[data-views="overview accounts"]').hidden && document.querySelector('.metrics').hidden`));
    await evaluate(`document.querySelector('[data-go="holdings"]').click()`);
    assert.equal(await evaluate(`document.activeElement.id`), 'ticker');
    assert.ok(await evaluate(`!document.getElementById('opening-form').closest('[data-views]').hidden`));
    await evaluate(`document.querySelector('.skip').click()`);
    assert.equal(await evaluate(`document.activeElement.id`), 'main');
    assert.equal(await evaluate(`location.hash`), '#holdings');
    await evaluate(`document.querySelector('[data-nav="overview"]').click(); document.querySelector('.brand').focus()`);
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.ok(await evaluate(`document.activeElement.dataset.nav==='overview' && getComputedStyle(document.activeElement).outlineStyle==='solid'`));
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-nav]'), item=>item.dataset.nav)`), ['overview', 'holdings', 'accounts']);
    assert.doesNotMatch(await evaluate(`document.querySelector('main').textContent`), /portfolio value|portfolio performance|illustrative timeline|demo preview/i);
    assert.equal(await evaluate(`document.getElementById('overview-accounts').textContent`), '4');
    assert.equal(await evaluate(`document.getElementById('overview-positions').textContent`), '4');
    assert.deepEqual(await evaluate(`navigationRequests`), []);
    await evaluate(`globalThis.fetch=navigationOriginalFetch;document.activeElement.blur()`);
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.button')).transitionDuration`), '0s');
    console.log('PASS: supported views, keyboard focus, form shortcuts, real summary counts and reduced motion.');
    // Actual quote route/integration with the test-only HTTP provider above.
    await enter('7', 'SYNTHA', '0.000001');
    await until(`document.getElementById('position-count').textContent==='5'`);
    const savedRows = await evaluate(`document.getElementById('opening-positions-list').querySelectorAll('.quantity').length`);
    await evaluate(`globalThis.quoteRequests=[];globalThis.quoteOriginalFetch=fetch;
        globalThis.fetch=(url,options)=>{if(String(url).startsWith('/api/v1/live-quotes?'))quoteRequests.push(String(url));return quoteOriginalFetch(url,options)};
        document.querySelector('[data-quote-symbol="SYNTHA"]').click();
        document.querySelector('[data-quote-symbol="SYNTHA"]').click()`);
    await until(`document.getElementById('quote-status').dataset.state==='success'`);
    assert.equal(await evaluate(`quoteRequests.length`),1);
    assert.equal(await evaluate(`new URL(quoteRequests[0],location.origin).searchParams.get('symbol')`),'SYNTHA');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-quote-cell="SYNTHA"] .quote-price'),e=>e.textContent)`),['USD 12.34567890123456789','USD 12.34567890123456789']);
    assert.match(await evaluate(`document.querySelector('[data-quote-cell="SYNTHA"] .quote-meta').textContent`),/Finnhub.*As of/);
    await evaluate(`quoteRequests=[];document.getElementById('refresh-all-prices').click()`);
    await until(`!document.getElementById('refresh-all-prices').disabled`);
    assert.equal(await evaluate(`quoteRequests.length`),4,'One request per unique ticker across accounts');
    assert.match(await evaluate(`document.getElementById('quote-status').textContent`),/4 updated, 0 unavailable/);
    assert.equal(await evaluate(`document.querySelectorAll('.quote-price').length`),savedRows);
    assert.equal(await evaluate(`document.getElementById('overview-positions').textContent`), '5');
    await writeFile(quoteFailure, 'invalid JSON');
    await evaluate(`document.querySelector('[data-quote-symbol="SYNTHA"]').click()`);
    await until(`document.getElementById('quote-status').dataset.state==='error'`);
    assert.match(await evaluate(`document.querySelector('[data-quote-cell="SYNTHA"] .quote-error').textContent`),/Showing previous quote/);
    assert.equal(await evaluate(`document.querySelector('[data-quote-cell="SYNTHA"] .quote-price').textContent`),'USD 12.34567890123456789');
    await writeFile(quoteFailure, 'rate limit');
    await writeFile(providerCalls, '');
    await evaluate(`document.getElementById('refresh-all-prices').click()`);
    await until(`!document.getElementById('refresh-all-prices').disabled`);
    assert.equal((await readFile(providerCalls, 'utf8')).trim().split('\n').length, 1, 'Stop after a provider rate limit');
    assert.match(await evaluate(`document.getElementById('quote-status').textContent`), /3 not requested/);
    for (const path of ['values', 'portfolio-snapshot']) {
        await writeFile(providerCalls, '');
        assert.equal(await evaluate(`fetch('/api/v1/holdings/${path}').then(response => response.status)`), 429);
        assert.equal((await readFile(providerCalls, 'utf8')).trim().split('\n').length, 1, 'Stop valuation after a provider rate limit');
    }
    await writeFile(quoteFailure, '');
    await evaluate(`globalThis.fetch=quoteOriginalFetch;document.getElementById('refresh-all-prices').click()`);
    await until(`!document.getElementById('refresh-all-prices').disabled`);
    assert.equal(await evaluate(`document.querySelectorAll('.quantity').length`),savedRows);
    console.log('PASS: real quote route with synthetic provider, exact price strings/as-of, shared ticker snapshots, deduplicated batch, stale-quote/error feedback and quota stop.');

    // The quote actions leave holding values blank until a valuation is requested.
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.holding-value-amount'), amount=>amount.textContent).every(amount=>amount==='—')`));
    const [firstValueId, secondValueId] = await evaluate(`Array.from(document.querySelectorAll('[data-quote-cell="SYNTHA"]'),
        cell=>cell.parentElement.querySelector('[data-value-position]').dataset.valuePosition)`);
    const firstValueCell = `document.getElementById('holding-value-${firstValueId}')`;
    const secondValueCell = `document.getElementById('holding-value-${secondValueId}')`;
    await evaluate(`globalThis.valueRequests=[];
        globalThis.fetch=(url, options)=>{
            if (!String(url).startsWith('/api/v1/holdings/value?')) return quoteOriginalFetch(url, options);
            valueRequests.push(String(url));
            if (valueRequests.length===1) return new Promise(resolve=>{globalThis.finishValue=()=>resolve(quoteOriginalFetch(url, options))});
            return quoteOriginalFetch(url, options);
        };
        ${firstValueCell}.querySelector('button').click();
        ${firstValueCell}.querySelector('button').click()`);
    assert.equal(await evaluate(`valueRequests.length`), 1);
    assert.equal(await evaluate(`${firstValueCell}.querySelector('button').getAttribute('aria-disabled')`), 'true');
    await evaluate(`document.getElementById('portfolio-account').value='7';
        document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }));
        finishValue()`);
    assert.equal(await evaluate(firstValueCell), null, 'The first holding is hidden by the account filter');
    await evaluate(`document.getElementById('portfolio-account').value='';
        document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }))`);
    await until(`${firstValueCell}.classList.contains('has-value')`);
    assert.equal(await evaluate(`${firstValueCell}.querySelector('.holding-value-amount').textContent`), 'USD 27.7777775277777777525');
    assert.match(await evaluate(`${firstValueCell}.querySelector('.quote-meta').textContent`), /Finnhub.*As of/);
    assert.equal(await evaluate(`${secondValueCell}.querySelector('.holding-value-amount').textContent`), '—');
    await evaluate(`${secondValueCell}.querySelector('button').click()`);
    await until(`${secondValueCell}.classList.contains('has-value')`);
    assert.equal(await evaluate(`${secondValueCell}.querySelector('.holding-value-amount').textContent`), 'USD 0.00001234567890123456789');
    assert.deepEqual(await evaluate(`valueRequests.map(url=>[...new URL(url,location.origin).searchParams])`),
        [[['position_id', firstValueId]], [['position_id', secondValueId]]]);

    await evaluate(`globalThis.fetch=async()=>new Response('provider unavailable',{status:502});
        ${firstValueCell}.querySelector('button').click();
        document.querySelector('.holding-value-cell:not(.has-value) button').click()`);
    await until(`${firstValueCell}.querySelector('.status').dataset.state==='stale'
        && Boolean(document.querySelector('.holding-value-cell:not(.has-value) [data-state="error"]'))`);
    assert.match(await evaluate(`${firstValueCell}.querySelector('.status').textContent`), /Showing previous value/);
    assert.equal(await evaluate(`${firstValueCell}.querySelector('.holding-value-amount').textContent`), 'USD 27.7777775277777777525');
    assert.equal(await evaluate(`document.querySelector('.holding-value-cell:not(.has-value) .holding-value-amount').textContent`), '—');
    await evaluate(`globalThis.fetch=quoteOriginalFetch;${firstValueCell}.querySelector('button').click()`);
    await until(`${firstValueCell}.querySelector('button').getAttribute('aria-disabled')==='false'`);
    console.log('PASS: position-ID valuation, pending duplicate guard, account filtering, exact fractional values and failure states.');

    // Start a real batch with one account visible. Two previous values and one
    // never-priced position lose their quotes, while two other holdings are priced.
    await writeFile(providerCalls, '');
    await writeFile(unavailableSymbols, 'SYNTHA\nMAXQTY\n');
    const batchButton = "document.getElementById('refresh-all-values')";
    const batchStatus = "document.getElementById('valuation-status')";
    await evaluate(`globalThis.batchRequests = [];
        globalThis.fetch = (url, options) => {
            batchRequests.push([String(url), options?.method || 'GET']);
            return new Promise(resolve => { globalThis.releaseBatch = () => resolve(quoteOriginalFetch(url, options)); });
        };
        document.getElementById('portfolio-account').value = '7';
        document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }));
        ${batchButton}.click(); ${batchButton}.click();
        ${secondValueCell}.querySelector('button').click()`);
    assert.deepEqual(await evaluate('batchRequests'), [['/api/v1/holdings/values', 'GET']]);
    await evaluate('releaseBatch()');
    await until(`${secondValueCell}.querySelector('.status').dataset.state === 'stale'`);
    assert.equal(await evaluate(`${batchStatus}.dataset.state`), 'partial');
    assert.match(await evaluate(`${batchStatus}.textContent`), /2 priced.*3 unavailable/i);
    assert.deepEqual((await readFile(providerCalls, 'utf8')).trim().split('\n').sort(), ['MAXQTY', 'MICRO', 'SYNTHA', 'SYNTHNEW']);
    await evaluate(`document.getElementById('portfolio-account').value = '';
        document.getElementById('portfolio-account').dispatchEvent(new Event('change', { bubbles: true }))`);
    assert.equal(await evaluate(`${firstValueCell}.querySelector('.holding-value-amount').textContent`), 'USD 27.7777775277777777525');
    assert.equal(await evaluate(`${secondValueCell}.querySelector('.holding-value-amount').textContent`), 'USD 0.00001234567890123456789');
    assert.equal(await evaluate(`${firstValueCell}.querySelector('.status').dataset.state`), 'stale');
    const valueCellForSymbol = symbol =>
        `document.querySelector('[data-quote-cell="${symbol}"]').parentElement.querySelector('[data-value-position]')`;
    const unavailable = valueCellForSymbol('MAXQTY');
    const priced = valueCellForSymbol('SYNTHNEW');
    assert.equal(await evaluate(`${unavailable}.querySelector('.holding-value-amount').textContent`), '—');
    assert.equal(await evaluate(`${unavailable}.querySelector('.status').dataset.state`), 'error');
    assert.equal(await evaluate(`${priced}.querySelector('.holding-value-amount').textContent`), 'USD 12.34569124691346912456789');
    assert.match(await evaluate(`${priced}.querySelector('.quote-meta').textContent`), /Finnhub.*As of/);
    assert.match(await evaluate(`${priced}.querySelector('.quote-meta').title`), /2026-01-01T00:00:00/);
    await evaluate(`globalThis.fetch = async () => new Response('synthetic database error', {status:500});
        ${batchButton}.click()`);
    await until(`${batchStatus}.dataset.state === 'error' && ${priced}.querySelector('.status').dataset.state === 'stale'`);
    assert.equal(await evaluate(`${priced}.querySelector('.holding-value-amount').textContent`), 'USD 12.34569124691346912456789');
    await writeFile(unavailableSymbols, '');
    await evaluate(`globalThis.fetch = quoteOriginalFetch; ${batchButton}.click()`);
    await until(`${batchStatus}.dataset.state === 'success' && document.querySelectorAll('[data-value-position].has-value').length === 5`);
    assert.equal(await evaluate(`${firstValueCell}.querySelector('.holding-value-amount').textContent`), 'USD 27.7777775277777777525');
    assert.equal(await evaluate(`${secondValueCell}.querySelector('.holding-value-amount').textContent`), 'USD 0.00001234567890123456789');
    assert.equal(await evaluate(`${secondValueCell}.querySelector('.status').textContent`), '');
    console.log('PASS: one batch GET across accounts, one provider lookup per ticker, duplicate-request guard, exact per-position values, mixed failures and recovery.');

    const snapshotButton = "document.getElementById('refresh-portfolio-snapshot')";
    const snapshotAmount = "document.getElementById('portfolio-snapshot-value').textContent";
    const snapshotStatus = "document.getElementById('portfolio-snapshot-status')";
    const waitForSnapshot = state => until(`!${snapshotButton}.disabled && ${snapshotStatus}.dataset.state === '${state}'`);
    await writeFile(providerCalls, '');
    await evaluate(`globalThis.snapshotRequests = [];
        globalThis.fetch = async (url, options) => {
            snapshotRequests.push(String(url));
            const response = await quoteOriginalFetch(url, options);
            if (url === '/api/v1/holdings/portfolio-snapshot') globalThis.snapshotPayload = await response.clone().json();
            return response;
        };
        document.querySelector('[data-nav="overview"]').click();
        ${snapshotButton}.click()`);
    await waitForSnapshot('success');
    const snapshotRequests = await evaluate('snapshotRequests');
    assert.deepEqual(snapshotRequests.slice(0, 2), ['/api/v1/holdings/portfolio-snapshot', '/api/v1/holdings/values']);
    const tickers = ['MAXQTY', 'MICRO', 'SYNTHA', 'SYNTHNEW'];
    assert.deepEqual(snapshotRequests.slice(2).sort(), tickers.map(ticker => `/api/v1/live-quotes?symbol=${ticker}`));
    assert.deepEqual((await readFile(providerCalls, 'utf8')).trim().split('\n').sort(), tickers.flatMap(ticker => [ticker, ticker, ticker]));
    const snapshotValue = await evaluate('snapshotPayload.value');
    assert.match(snapshotValue, /^\d+\.\d+$/);
    assert.equal(await evaluate(snapshotAmount), `USD ${snapshotValue}`);
    assert.match(await evaluate(`${snapshotStatus}.textContent`), /5 of 5 holdings priced/);
    const allocation = "document.querySelector('.account-allocation')";
    const brokerageAllocation = `${allocation}.querySelector('[data-allocation-account="2"]')`;
    const retirementAllocation = `${allocation}.querySelector('[data-allocation-account="7"]')`;
    assert.match(await evaluate(`${brokerageAllocation}.textContent`), /Synthetic Brokerage.*2 of 2 holdings priced/);
    assert.equal(await evaluate(`${allocation}.querySelectorAll('.allocation-share').length`), 3);
    assert.match(await evaluate(`${allocation}.textContent`), /Synthetic ReserveNo holdings recorded/);

    await writeFile(unavailableSymbols, 'SYNTHA\n');
    await evaluate(`${snapshotButton}.click()`);
    await waitForSnapshot('partial');
    assert.equal(await evaluate('snapshotPayload.value'), null);
    assert.deepEqual(await evaluate('snapshotPayload.missing_symbols'), ['SYNTHA']);
    assert.equal(await evaluate(snapshotAmount), '—');
    assert.match(await evaluate(`${snapshotStatus}.textContent`), /3 of 5 holdings priced.*Missing quotes: SYNTHA/);
    assert.match(await evaluate(`${brokerageAllocation}.textContent`), /Priced subtotal.*1 of 2 holdings priced.*Missing quotes: SYNTHA/);
    assert.match(await evaluate(`${retirementAllocation}.textContent`), /Priced subtotal.*1 of 2 holdings priced.*Missing quotes: SYNTHA/);
    assert.equal(await evaluate(`${allocation}.querySelectorAll('.allocation-share').length`), 0);
    assert.equal(await evaluate(`${firstValueCell}.querySelector('.status').dataset.state`), 'stale');
    assert.match(await evaluate(`document.querySelector('[data-quote-cell="SYNTHA"] .quote-error').textContent`), /Showing previous quote/);

    await writeFile(unavailableSymbols, '');
    await evaluate(`globalThis.fetch = quoteOriginalFetch; ${snapshotButton}.click()`);
    await waitForSnapshot('success');
    assert.equal(await evaluate(`${firstValueCell}.querySelector('.status').textContent`), '');
    assert.equal(await evaluate(`document.querySelector('[data-quote-cell="SYNTHA"] .quote-error') === null`), true);
    await evaluate(`globalThis.fetch = async () => new Response('synthetic request error', {status:500}); ${snapshotButton}.click()`);
    await waitForSnapshot('error');
    assert.match(await evaluate(`${snapshotStatus}.textContent`), /Showing previous snapshot/);
    assert.equal(await evaluate(snapshotAmount), `USD ${snapshotValue}`);
    assert.equal(await evaluate(`${allocation}.querySelectorAll('.allocation-share').length`), 3);
    await evaluate(`globalThis.fetch = quoteOriginalFetch; ${snapshotButton}.click()`);
    await waitForSnapshot('success');
    console.log('PASS: Refresh snapshot updates the Overview, holding values and deduplicated quotes, with partial coverage and refresh recovery.');

    for (const [size, width, height] of [['desktop', 1440, 1100], ['tablet', 1024, 900], ['mobile', 390, 844]]) {
        await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: size === 'mobile' });
        for (const view of ['overview', 'holdings', 'accounts']) {
            await evaluate(`document.querySelector('[data-nav="${view}"]').click()`);
            assert.equal(await evaluate(`document.querySelector('[aria-current="page"]').dataset.nav`), view);
            assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth`), `${view} overflows at ${width}px`);
            if (view === 'holdings' && size === 'mobile') {
                assert.ok(await evaluate(`(() => {
                    const region = document.querySelector('.table-scroll');
                    return region.tabIndex === 0 && region.scrollWidth > region.clientWidth;
                })()`), 'The mobile holdings table must scroll within its region');
            }
            await screenshot(`${size}-${view}.png`);
        }
    }
    console.log('PASS: all supported views at desktop, tablet and mobile widths.');
    // Empty workspace uses this same disposable fixture, never the owner's database.
    execFileSync(python, ['-B', '-c', `
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as connection:
    connection.execute('DELETE FROM trades')
    connection.execute('DELETE FROM opening_positions')
    connection.execute('DELETE FROM positions')
    connection.execute('DELETE FROM accounts')
`, database]);
    await evaluate(`globalThis.beforeEmptyReload=true`);
    await cdp('Page.reload', { ignoreCache: true });
    await until(`globalThis.beforeEmptyReload===undefined && document.getElementById('account-count')?.textContent==='0'`);
    assert.ok(await evaluate(`document.getElementById('open-holding').disabled && !document.getElementById('create-account').disabled`));
    await until(`document.getElementById('position-count').textContent === '0'`);
    assert.ok(await evaluate(`${batchButton}.disabled || ${batchButton}.getAttribute('aria-disabled') === 'true'`), 'An empty workspace has no values to refresh');
    await writeFile(providerCalls, '');
    await evaluate(`document.querySelector('[data-nav="overview"]').click(); ${snapshotButton}.click()`);
    await until(`${snapshotStatus}.textContent === 'No holdings recorded yet.'`);
    assert.equal(await evaluate(snapshotAmount), '—');
    assert.match(await evaluate(`${allocation}.textContent`), /No accounts with holdings to value/);
    assert.equal(await readFile(providerCalls, 'utf8'), '');
    await evaluate(`document.getElementById('account-name').value='Synthetic First'; document.getElementById('account-form').requestSubmit()`);
    await until(`document.getElementById('account-create-status').dataset.state==='success' && !document.getElementById('open-holding').disabled`);
    assert.equal(await evaluate(`document.getElementById('account-id').selectedOptions[0].textContent`), 'Synthetic First');
    console.log('PASS: empty snapshot makes no quote calls and creating a first account enables the holding form.');

    const buyAccount = await evaluate(`document.getElementById('account-id').value`);
    await enter(buyAccount, 'SYNTHA', '2.25');
    await until(`document.getElementById('position-count').textContent === '1'`);
    const buyForm = "document.getElementById('buy-form')";
    const buyStatus = "document.getElementById('buy-write-status')";
    const buyCount = "document.querySelectorAll('#buy-activity-list tr').length";
    const sharesFor = ticker => `Array.from(document.querySelectorAll('#opening-positions-list tr')).find(row => row.querySelector('.symbol')?.textContent === '${ticker}')?.querySelector('.quantity').textContent`;
    await evaluate(`globalThis.buyRequests = []; globalThis.buyOriginalFetch = fetch;
        globalThis.fetch = (url, options) => {
            if (url === '/api/v1/holdings/buys' && options?.method === 'POST') buyRequests.push(JSON.parse(options.body));
            return buyOriginalFetch(url, options);
        };
        document.getElementById('buy-account').value = '${buyAccount}';
        document.getElementById('buy-ticker').value = 'SYNTHA';
        document.getElementById('buy-quantity').value = '0.75';
        document.getElementById('buy-price').value = '0';
        ${buyForm}.requestSubmit()`);
    assert.match(await evaluate(`${buyStatus}.textContent`), /positive fill price/);
    assert.equal(await evaluate('buyRequests.length'), 0);
    await evaluate(`document.getElementById('buy-price').value = '50.250000000000000001'; ${buyForm}.requestSubmit(); ${buyForm}.requestSubmit()`);
    await until(`${buyStatus}.dataset.state === 'success' && ${sharesFor('SYNTHA')} === '3' && ${buyCount} === 1`);
    assert.deepEqual(await evaluate('buyRequests'), [{ account_id: Number(buyAccount), ticker: 'SYNTHA', quantity: '0.75', price: '50.250000000000000001' }]);
    assert.match(await evaluate(`document.getElementById('buy-activity-list').textContent`), /USD 50\.250000000000000001/);

    await evaluate(`(() => {
        const field = document.getElementById('buy-ticker');
        field.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'synthetic company');
        field.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await until(`document.getElementById('buy-ticker-match-0')?.textContent.includes('SYNTHB')`);
    await evaluate(`document.getElementById('buy-ticker-match-0').click();
        document.getElementById('buy-quantity').value = '1.5'; document.getElementById('buy-price').value = '10.25';
        ${buyForm}.requestSubmit()`);
    await until(`${buyStatus}.dataset.state === 'success' && ${sharesFor('SYNTHB')} === '1.5' && ${buyCount} === 2`);
    await evaluate(`document.querySelector('[data-quote-cell="SYNTHB"]').closest('tr').querySelector('.value-refresh').click()`);
    await until(`document.querySelector('[data-quote-cell="SYNTHB"]').closest('tr').querySelector('.holding-value-amount').textContent === 'USD 18.518518351851851835'`);
    await evaluate(`document.getElementById('buy-ticker').value = 'SYNTHB';
        document.getElementById('buy-quantity').value = '0.5'; document.getElementById('buy-price').value = '11';
        ${buyForm}.requestSubmit()`);
    await until(`${buyStatus}.dataset.state === 'success' && ${sharesFor('SYNTHB')} === '2' && ${buyCount} === 3`);
    assert.equal(await evaluate(`document.querySelector('[data-quote-cell="SYNTHB"]').closest('tr').querySelector('.holding-value-amount').textContent`), '—');
    assert.equal(await evaluate(`document.getElementById('position-count').textContent`), '2');
    const buyProcessId = server.process.pid;
    await stop(server.process);
    server = await startBackend();
    assert.notEqual(server.process.pid, buyProcessId);
    await cdp('Page.navigate', { url: server.address });
    await until(`${sharesFor('SYNTHA')} === '3' && ${sharesFor('SYNTHB')} === '2' && ${buyCount} === 3`);
    execFileSync(python, ['-B', '-c', `
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as connection:
    assert connection.execute('SELECT symbol, quantity_micros FROM opening_positions').fetchall() == [('SYNTHA', 2250000)]
    assert connection.execute('SELECT COUNT(DISTINCT position_id), COUNT(*) FROM trades').fetchone() == (2, 3)
`, database]);
    console.log('PASS: record first and repeat buys, exact fills, ticker picker, duplicate-submit guard, updated holdings and activity, and backend restart.');
    console.log('All data was synthetic. No application backend source or portfolio database was modified.');
} finally {
    if (socket) socket.close();
    await Promise.all([...children].map(stop));
    await rm(fixture, { recursive: true, force: true });
}
