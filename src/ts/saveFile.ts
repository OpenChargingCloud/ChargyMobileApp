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
 * Saving a file the user asked for.
 *
 * A browser downloads a link to a Blob. The WebViews of Android and iOS do not: there the click
 * does nothing at all, without any error. On a device the file therefore goes to the native
 * "chargy-save-file" plugin, which asks the user where to put it.
 */

import type { CordovaExec }  from './clipboard';

export interface SavableFile {
    readonly name:       string;
    readonly mediaType:  string;
    readonly data:       Uint8Array<ArrayBuffer>;
}

/** The user closing the native dialog is an answer, not a failure. */
export type SaveOutcome = "saved" | "cancelled";

export interface CordovaRuntime {
    readonly platformId:  string;
    readonly exec:        CordovaExec;
}

declare const cordova: CordovaRuntime | undefined;

/** Encodes in chunks: one call with all bytes as arguments exceeds the stack for larger files. */
export function encodeBase64(bytes: Uint8Array): string {

    const chunkSize = 0x8000;
    const chunks: string[] = [];

    for (let offset = 0; offset < bytes.length; offset += chunkSize)
        chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)));

    return btoa(chunks.join(""));

}

async function saveNatively(file: SavableFile, exec: CordovaExec): Promise<SaveOutcome> {

    const answer = await new Promise<unknown>((resolve, reject) => {
        exec(resolve,
             (error: unknown): void => { reject(error instanceof Error ? error : new Error(String(error))); },
             "ChargySaveFile",
             "save",
             [ file.name, encodeBase64(file.data) ]);
    });

    if (answer === "saved" || answer === "cancelled")
        return answer;

    throw new Error("The native save dialog returned an unsupported answer.");

}

function saveAsDownload(file: SavableFile): SaveOutcome {

    const url  = URL.createObjectURL(new Blob([ file.data ], { type: file.mediaType }));
    const link = document.createElement("a");

    link.href     = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => { URL.revokeObjectURL(url); }, 1000);

    return "saved";

}

export async function saveFile(file:    SavableFile,
                               runtime: CordovaRuntime | undefined = typeof cordova === "undefined" ? undefined : cordova): Promise<SaveOutcome> {

    return runtime?.platformId === "android" || runtime?.platformId === "ios"
               ? saveNatively(file, (...call): void => { runtime.exec(...call); })
               : saveAsDownload(file);

}
