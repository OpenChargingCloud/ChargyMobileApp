// Drives the real application through its verification reports: create, save, open again, replay,
// refuse. "What does the user see" is not a question the unit tests can answer.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { VerificationReview } from '@open-charging-cloud/chargy-gui';
import { mobileBack } from './mobileBrowser.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
    'build-dir':  { type: 'string', default: path.join(repo, 'platforms/browser/www') },
    'output-dir': { type: 'string', default: path.join(repo, 'documentation/screenshots/verification-reports') }
} });
const build  = path.resolve(values['build-dir']);
const output = path.resolve(values['output-dir']);
const recordPath = path.join(repo, 'tests/fixtures/chargeIT/chargeIT-Testdata-02.chargy');
const report = name => path.join(repo, 'tests/fixtures/VerificationReportFlow', name);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.map': 'application/json' };

await readFile(path.join(build, 'index.html'));
await mkdir(output, { recursive: true });

const server = createServer(async (request, response) => {
    try {
        const url  = new URL(request.url, 'http://localhost');
        const file = path.resolve(build, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
        if (!file.startsWith(build + path.sep)) { response.writeHead(403).end(); return; }
        const body = await readFile(file);
        response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
        response.end(body);
    }
    catch { if (!response.headersSent) response.writeHead(404); response.end(); }
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const origin = `http://127.0.0.1:${server.address().port}`;

let browser;
try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', timezoneId: 'UTC',
        reducedMotion: 'reduce', serviceWorkers: 'block' });
    const failures = [];
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.origin === 'https://chargy.charging.cloud')
            return route.fulfill({ json: { versions: [] }, headers: { 'Access-Control-Allow-Origin': '*' } });
        if (route.request().resourceType() === 'image')
            return route.fulfill({ body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'), contentType: 'image/png' });
        failures.push(`Unexpected external request: ${url.href}`);
        return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => failures.push(error.message));
    page.on('console', message => { if (message.type() === 'error') failures.push(message.text()); });
    await page.goto(origin, { waitUntil: 'networkidle' });

    const input    = page.locator('#fileInput');
    const sessions = page.locator('#chargingSessionsPage');
    const reports  = page.locator('#verificationReportPage');
    const create   = page.locator('#createVerificationReportButton');
    const notice   = page.locator('#importantInfo');
    const action   = name => reports.locator(`button[data-action="${name}"]`);
    const screenshot = name => page.screenshot({ path: path.join(output, name), animations: 'disabled' });
    const noSidewaysScrolling = async () =>
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'The page scrolls sideways');

    // Create a report from a loaded record.
    await input.setInputFiles(recordPath);
    await sessions.waitFor();
    await create.scrollIntoViewIfNeeded();
    await screenshot('01-sessions.png');
    await create.click();
    await reports.locator('.verificationReportPanel[data-report-origin="created"]').waitFor();
    assert.equal(await sessions.isVisible(), false);
    assert.match(await reports.textContent(), /von niemandem signiert/);
    await noSidewaysScrolling();
    await screenshot('02-created-report.png');

    // The saved file is a complete package that names this build and the original bytes.
    const downloading = page.waitForEvent('download');
    await action('vep').click();
    const download = await downloading;
    assert.equal(download.suggestedFilename(), 'verification.vep');
    const saved  = await readFile(await download.path());
    const review = VerificationReview.openPackage(Uint8Array.from(saved), { allowUnsigned: true });
    assert.equal(review.application.application.name, 'ChargyMobileApp');
    assert.equal(review.application.application.version, JSON.parse(await readFile(path.join(repo, 'package.json'), 'utf8')).version);
    assert.deepEqual(review.application.artifacts.map(file => file.path).sort(), [ 'css/chargy.css', 'index.html', 'js/bundle.js' ]);
    assert.match(review.application.runtime.description, /^Chrome\//);
    assert.equal(review.manifestSignature, 'unsigned');

    // An offline replay reaches the same result.
    const replay = reports.locator('section[role="status"]');
    await action('replay').click();
    await page.waitForFunction(() => document.querySelector('#verificationReportPage section[role="status"]')?.textContent !== '');
    assert.equal(await replay.textContent(), 'Prüfbericht · Identisch / Berichtsrichtlinie · Identisch');
    await reports.getByText('Reproduziert', { exact: true }).waitFor();

    // A language switch redraws the report; Back leads to the sessions it came from.
    await page.locator('#languageButton').click();
    await page.locator('button[data-language="en"]').click();
    await page.waitForFunction(() => /signed by nobody/.test(document.querySelector('#verificationReportPage')?.textContent ?? ''));
    await mobileBack(page);
    await sessions.waitFor();
    assert.equal(await reports.isVisible(), false);

    // The saved report opens on its own, without the note about creating it, and leads back to the start page.
    await input.setInputFiles({ name: 'verification.vep', mimeType: 'application/zip', buffer: saved });
    await reports.locator('.verificationReportPanel[data-report-origin="opened"]').waitFor();
    assert.equal(await reports.locator('.verificationReportNote').count(), 0);
    await reports.locator('#verificationReportBackButton').click();
    await page.locator('#startPage').waitFor();

    // A chain signed by a verification service: without a key every signature stays unchecked.
    await input.setInputFiles(report('step2-endorsed.vepl'));
    await reports.locator('.verificationReportPanel[data-report-kind="vepl"]').waitFor();
    assert.deepEqual(await reports.locator('li[data-signature]').evaluateAll(rows => rows.map(row => row.dataset.signature)), [ 'unchecked' ]);
    assert.equal(await action('vepl').count(), 1);
    await noSidewaysScrolling();
    await reports.locator('li[data-signature]').scrollIntoViewIfNeeded();
    await screenshot('03-endorsed-chain.png');

    await input.setInputFiles(report('step2-refused.vepl'));
    await reports.locator('li[data-findings="differ"]').waitFor();
    await reports.locator('li[data-findings="differ"]').scrollIntoViewIfNeeded();
    await screenshot('04-refused-chain.png');

    // Damaged and ambiguous input is refused, and what is on screen stays.
    await input.setInputFiles(report('step1-tampered.vep'));
    await page.waitForFunction(() => /could not be read/.test(document.querySelector('#importantInfo')?.textContent ?? ''));
    assert.match(await notice.textContent(), /Message of the verification library \(not translated\): \S/);
    await screenshot('05-damaged-report.png');

    await input.setInputFiles([ report('step1-export.vep'), recordPath ]);
    await page.waitForFunction(() => /opened on its own/.test(document.querySelector('#importantInfo')?.textContent ?? ''));

    assert.deepEqual(failures, []);
    console.log('Verification reports: created, saved, reopened, replayed and refused as expected.');
    await context.close();
}
finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
