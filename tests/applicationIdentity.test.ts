import { createHash }                  from 'node:crypto';
import { describe, expect, test }      from 'vitest';

import {
    applicationFiles,
    currentApplicationIdentity,
    describeEngine
}                                      from '../src/ts/applicationIdentity';

const androidUserAgent = 'Mozilla/5.0 (Linux; Android 16; Pixel 9a Build/BP2A.250605.031; wv) AppleWebKit/537.36 ' +
                         '(KHTML, like Gecko) Version/4.0 Chrome/143.0.7499.34 Mobile Safari/537.36';
const iosUserAgent     = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

const sources = {
    version: '0.6.0', commit: null, guiVersion: '0.9.0', platformId: 'android',
    userAgent: androidUserAgent, origin: 'https://localhost'
};

const served = (path: string): string => 'content of ' + path;
const fetchFiles = ((path: string) => Promise.resolve(new Response(served(path)))) as typeof fetch;

describe('application identity', () => {

    test('states a digest pair and the size of every application file', async () => {
        const identity = await currentApplicationIdentity(sources, fetchFiles);
        expect(identity.artifacts).toEqual(applicationFiles.map(path => ({
            path,
            bytes:  served(path).length,
            sha256: createHash('sha256').update(served(path)).digest('hex'),
            sha512: createHash('sha512').update(served(path)).digest('hex')
        })));
    });

    test('names the engine but never the model of the phone', async () => {
        const identity = await currentApplicationIdentity(sources, fetchFiles);
        expect(identity.runtime).toEqual({ kind: 'android', description: 'Chrome/143.0.7499.34' });
        expect(JSON.stringify(identity)).not.toContain('Pixel');
        expect(describeEngine(iosUserAgent)).toBe('AppleWebKit/605.1.15');
        expect(describeEngine('something else')).toBeNull();
    });

    test('leaves out an opaque origin and treats any other platform as a browser', async () => {
        const identity = await currentApplicationIdentity({ ...sources, platformId: undefined, origin: 'null', guiVersion: null }, fetchFiles);
        expect(identity.origin).toBeNull();
        expect(identity.runtime.kind).toBe('browser');
        expect(identity.components).toEqual([]);
    });

    test('fails when a file cannot be read, instead of leaving it out', async () => {
        const missing = (() => Promise.resolve(new Response('', { status: 404 }))) as unknown as typeof fetch;
        await expect(currentApplicationIdentity(sources, missing)).rejects.toThrow('HTTP 404');
    });

});
