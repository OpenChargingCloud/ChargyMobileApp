import { readFileSync }                from 'node:fs';
import { describe, expect, test, vi }  from 'vitest';

import { encodeBase64, saveFile }      from '../src/ts/saveFile';
import type { CordovaExec }            from '../src/ts/clipboard';

const file = { name: 'verification.vep', mediaType: 'application/zip', data: Uint8Array.from([ 0, 255, 80, 75 ]) };

describe('saveFile', () => {

    test('encodes files larger than one call can take as arguments', () => {
        const bytes = Uint8Array.from({ length: 300_001 }, (_, index) => index % 251);
        expect(encodeBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
        expect(encodeBase64(new Uint8Array())).toBe('');
    });

    test.each([ 'android', 'ios' ])('hands the file to the native dialog on %s', async platformId => {
        const exec = vi.fn<CordovaExec>(success => { success('saved'); });
        await expect(saveFile(file, { platformId, exec })).resolves.toBe('saved');
        expect(exec.mock.calls[0]?.slice(2)).toEqual([ 'ChargySaveFile', 'save', [ 'verification.vep', 'AP9QSw==' ] ]);
    });

    test('reports a closed dialog as cancelled, never as saved', async () => {
        await expect(saveFile(file, { platformId: 'android', exec: success => { success('cancelled'); } })).resolves.toBe('cancelled');
    });

    test('passes on what the platform said, and trusts no unknown answer', async () => {
        await expect(saveFile(file, { platformId: 'android', exec: (_, failure) => { failure('No space left'); } }))
            .rejects.toThrow('No space left');
        await expect(saveFile(file, { platformId: 'ios', exec: success => { success(undefined); } }))
            .rejects.toThrow('unsupported answer');
    });

    test('the plugin is declared for both platforms and restored by Cordova', () => {
        const read        = (path: string): string => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
        const packageJson = JSON.parse(read('package.json')) as { cordova: { plugins: Record<string, unknown> } };
        const plugin      = read('cordova-plugins/chargy-save-file/plugin.xml');

        expect(packageJson.cordova.plugins).toHaveProperty('chargy-save-file');
        expect(plugin).toContain('value="cloud.charging.open.plugins.savefile.ChargySaveFile"');
        expect(plugin).toContain('name="ios-package" value="ChargySaveFile"');
    });

});
