/*
 * Copyright (c) 2018-2026 GraphDefined GmbH <achim.friedland@graphdefined.com>
 * This file is part of Chargy MobileApp <https://github.com/OpenChargingCloud/ChargyMobileApp>
 *
 * Licensed under the Affero GPL license, Version 3.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.gnu.org/licenses/agpl.html
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * What this build states about itself in a verification report: name, version, commit, the
 * versions of its components and a digest pair for every file of the application.
 *
 * All of it is a claim. A modified build can copy every value, so none of it is evidence on its
 * own. It names the release someone else has to obtain independently to replay the report.
 */

import type { IApplicationIdentityInput }  from '@open-charging-cloud/chargy-gui';

declare const __APP_PACKAGE__: { readonly version: string };
declare const __CHARGY_COMMIT__: string | null;
declare const __NPM_PACKAGE_VERSIONS__: Record<string, string>;

export const appVersion: string =
    typeof __APP_PACKAGE__ !== "undefined" ? __APP_PACKAGE__.version : 'unknown';

/** Full Git commit of the build, or null where the build was not given one. */
export const buildCommit: string | null =
    typeof __CHARGY_COMMIT__ !== "undefined" ? __CHARGY_COMMIT__ : null;

/** Exact version of the bundled chargy-gui, not the range package.json asks for. */
export const guiVersion: string | null =
    typeof __NPM_PACKAGE_VERSIONS__ !== "undefined"
        ? __NPM_PACKAGE_VERSIONS__['@open-charging-cloud/chargy-gui'] ?? null
        : null;

/** The files the application starts from, relative to the page. The About page hashes the same ones. */
export const applicationFiles: readonly string[] = [ 'index.html', 'css/chargy.css', 'js/bundle.js' ];

export interface ApplicationIdentitySources {
    readonly version:     string;
    readonly commit:      string | null;
    readonly guiVersion:  string | null;
    /** `cordova.platformId`: "android", "ios" or "browser". */
    readonly platformId:  string | undefined;
    readonly userAgent:   string;
    /** `window.location.origin`, which is the string "null" for a custom scheme such as app://. */
    readonly origin:      string;
}

function hex(digest: ArrayBuffer): string {
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The browser engine and its version, without the rest of the user agent: on Android that string
 * also names the model and build of the user's phone, and a report is made to be passed on.
 * Chrome names AppleWebKit as well, for compatibility, so the order matters.
 */
export function describeEngine(userAgent: string): string | null {
    return [ /Chrome\/[0-9.]+/u, /\bFirefox\/[0-9.]+/u, /\bAppleWebKit\/[0-9.]+/u ].
               map (engine => engine.exec(userAgent)?.[0]).
               find(name   => name !== undefined) ?? null;
}

export async function currentApplicationIdentity(sources:   ApplicationIdentitySources,
                                                 fetchImpl: typeof fetch = fetch): Promise<IApplicationIdentityInput> {

    const artifacts = await Promise.all(applicationFiles.map(async path => {

        const response = await fetchImpl(path, { cache: 'no-cache', credentials: 'same-origin' });

        if (!response.ok)
            throw new Error(`Failed to read application file ${path}: HTTP ${response.status.toString()}`);

        const bytes = await response.arrayBuffer();

        return {
            path,
            bytes:   bytes.byteLength,
            sha256:  hex(await crypto.subtle.digest('SHA-256', bytes)),
            sha512:  hex(await crypto.subtle.digest('SHA-512', bytes))
        };

    }));

    return {
        application:  { name: 'ChargyMobileApp', version: sources.version, commit: sources.commit },
        // chargy-core adds itself, from the build that is actually running.
        components:   sources.guiVersion === null
                          ? []
                          : [ { name: '@open-charging-cloud/chargy-gui', version: sources.guiVersion } ],
        artifacts,
        runtime:      {
            kind:         sources.platformId === 'android' || sources.platformId === 'ios' ? sources.platformId : 'browser',
            description:  describeEngine(sources.userAgent)
        },
        origin:       sources.origin === 'null' ? null : sources.origin
    };

}
