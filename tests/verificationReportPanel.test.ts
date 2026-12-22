import { readFileSync }                 from 'node:fs';
import { DOMImplementation }            from '@oozcitak/dom';
import { describe, expect, test, vi }   from 'vitest';
import type { IApplicationIdentityInput, IFileInfo, ReviewExport } from '@open-charging-cloud/chargy-gui';

import {
    captureReportInputs,
    createVerificationReport,
    openVerificationReport,
    renderVerificationReport,
    type VerificationReportPanelOptions
}                                       from '../src/ts/verificationReportPanel';

const fixture = (name: string): Uint8Array<ArrayBuffer> =>
    Uint8Array.from(readFileSync(new URL('./fixtures/' + name, import.meta.url)));

const record = (): IFileInfo => ({
    name: 'chargeIT-Testdata-02.chargy',
    type: 'application/json',
    data: fixture('chargeIT/chargeIT-Testdata-02.chargy')
});

const identity: IApplicationIdentityInput = {
    application:  { name: 'ChargyMobileApp', version: '0.6.0', commit: null },
    components:   [ { name: '@open-charging-cloud/chargy-gui', version: '0.9.0' } ],
    artifacts:    [],
    runtime:      { kind: 'android', description: 'Chrome/143.0.0.0' },
    origin:       'https://localhost'
};

const createDoc = (): Document =>
    new DOMImplementation().createHTMLDocument('report') as unknown as Document;

function options(overrides: Partial<VerificationReportPanelOptions> = {}): VerificationReportPanelOptions {
    return {
        language:       'en',
        kind:           'vep',
        origin:         'opened',
        localize:       key => key,
        onExport:       () => Promise.resolve(),
        replayOptions:  () => ({ trust: { allowUnsigned: true }, verification: {} }),
        ...overrides
    };
}

const button = (root: HTMLElement, action: string): HTMLButtonElement => {
    const found = Array.from(root.getElementsByTagName('button')).find(item => item.getAttribute('data-action') === action);
    if (found === undefined) throw new Error('Missing button ' + action);
    return found;
};

const signatures = (root: HTMLElement): HTMLElement[] =>
    Array.from(root.getElementsByTagName('li')).filter(row => row.getAttribute('data-signature') !== null);

describe('verification reports', () => {

    test('a created report opens again, names this build and replays to the same result', async () => {

        const inputs = captureReportInputs([ record() ]);
        if (inputs === null) throw new Error('The record must be packageable');

        const created = await createVerificationReport(inputs, identity, {}, new Date('2026-12-18T09:00:00.000Z'));
        const opened  = openVerificationReport(created.exportFile('vep').data);

        expect(opened.manifestSignature).toBe('unsigned');
        expect(opened.application?.application.name).toBe('ChargyMobileApp');
        expect(opened.application?.runtime).toEqual({ kind: 'android', description: 'Chrome/143.0.0.0' });
        expect(opened.report.sessions).toHaveLength(1);

        const replay = await opened.replay({ trust: { allowUnsigned: true }, verification: { validationRules: {} } });
        expect(replay.reportMatches).toBe(true);

    });

    test('packages the original bytes even when the record is changed afterwards', async () => {

        const file   = record();
        const inputs = captureReportInputs([ file ]);
        if (inputs === null || file.data === undefined) throw new Error('The record must be packageable');

        const at     = new Date('2026-12-18T09:00:00.000Z');
        const before = await createVerificationReport(inputs, identity, {}, at);
        new Uint8Array(file.data as Uint8Array<ArrayBuffer>).fill(0);
        (file.data as Uint8Array).fill(0);
        const after  = await createVerificationReport(inputs, identity, {}, at);

        expect(after.packageSha512).toBe(before.packageSha512);

    });

    test('offers no inputs for a file that failed to load', () => {
        expect(captureReportInputs([])).toBeNull();
        expect(captureReportInputs([ { name: 'broken.chargy', error: 'unreadable' } ])).toBeNull();
    });

    test('lists a service signature as unchecked, because the app carries no key', () => {
        const root = renderVerificationReport(openVerificationReport(fixture('VerificationReportFlow/step2-endorsed.vepl')),
                                              createDoc(), options({ kind: 'vepl' }));
        expect(signatures(root).map(row => row.getAttribute('data-signature'))).toEqual([ 'unchecked' ]);
    });

    test('shows a signed refusal as a refusal', () => {
        const root = renderVerificationReport(openVerificationReport(fixture('VerificationReportFlow/step2-refused.vepl')),
                                              createDoc(), options({ kind: 'vepl' }));
        expect(signatures(root)[0]?.getAttribute('data-findings')).toBe('differ');
    });

    test('draws one report in both languages and adds the note only when given one', () => {
        const review  = openVerificationReport(fixture('VerificationReportFlow/step1-export.vep'));
        const german  = renderVerificationReport(review, createDoc(), options({ language: 'de', note: '<b>Hinweis</b>' }));
        const english = renderVerificationReport(review, createDoc(), options());

        expect(german.textContent).toContain('Prüfbericht');
        expect(german.textContent).toContain('<b>Hinweis</b>');
        expect(german.getElementsByTagName('b')).toHaveLength(0);
        expect(english.textContent).toContain('Verification report');
        expect(english.getElementsByClassName('verificationReportNote')).toHaveLength(0);
    });

    test('hands the unchanged package to the save function and shows why a save failed', async () => {

        const bytes  = fixture('VerificationReportFlow/step1-export.vep');
        const saved: ReviewExport[] = [];
        const root   = renderVerificationReport(openVerificationReport(bytes), createDoc(), options({
            onExport: file => {
                saved.push(file);
                return saved.length === 1 ? Promise.resolve() : Promise.reject(new Error('Not saved: cancelled'));
            }
        }));

        button(root, 'vep').onclick?.({} as PointerEvent);
        await vi.waitFor(() => { expect(root.textContent).toContain('verification.vep'); });
        expect(saved[0]?.data).toEqual(bytes);

        button(root, 'vep').onclick?.({} as PointerEvent);
        await vi.waitFor(() => { expect(root.textContent).toContain('Not saved: cancelled'); });
        expect(root.textContent).not.toContain('verification.vep');

    });

});
