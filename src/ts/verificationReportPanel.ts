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
 * Creating, opening and showing a verification report (.vep) or its long-term chain (.vepl).
 *
 * This application carries no key of a verification service and no time service configuration.
 * It therefore signs nothing and sends nothing, and lists every signature in a report as
 * unchecked.
 */

import {
    VerificationReview,
    captureVerificationInputs,
    renderVerificationReview,
    type IApplicationIdentityInput,
    type IFileInfo,
    type IValidationRules,
    type ReviewExport,
    type ReviewReplayOptions
}                                       from '@open-charging-cloud/chargy-gui';
import type { VerificationReportKind }  from './verificationReportFiles';

/** A created report is this application's own fresh run, an opened one was read from a file. */
export type VerificationReportOrigin = 'created' | 'opened';

export interface VerificationReportPanelOptions {
    readonly language:       string;
    readonly kind:           VerificationReportKind;
    readonly origin:         VerificationReportOrigin;
    /** One sentence of the application above the report. */
    readonly note?:          string;
    /** Explains finding codes of the report. Without a text only the code is shown. */
    readonly localize:       (key: string) => string;
    readonly onExport:       (file: ReviewExport) => Promise<void>;
    /** Asked anew on every click. A replay that took the archive's own policy would prove nothing. */
    readonly replayOptions:  () => ReviewReplayOptions;
}

/**
 * Copies of exactly the bytes that are about to be checked, or null where they cannot be packaged:
 * a file that failed to load, none at all, or more than Core accepts. The check itself goes on;
 * the application only offers no report for it.
 */
export function captureReportInputs(files: readonly IFileInfo[]): IFileInfo[] | null {
    try {
        return captureVerificationInputs(files);
    }
    catch {
        return null;
    }
}

/**
 * Runs the verification again, offline, over the captured bytes. The report is not a transcript of
 * the screen: it states only what the files show on their own.
 */
export async function createVerificationReport(inputs:          readonly IFileInfo[],
                                               application:     IApplicationIdentityInput,
                                               validationRules: IValidationRules,
                                               createdAt:       Date = new Date()): Promise<VerificationReview> {

    return VerificationReview.create(
               inputs,
               { application, verification: { createdAt, validationRules } },
               { allowUnsigned: true }
           );

}

/** Unsigned packages are accepted and shown as unsigned. Throws for a damaged or unknown file. */
export function openVerificationReport(bytes: Uint8Array): VerificationReview {
    return VerificationReview.openPackage(bytes, { allowUnsigned: true });
}

export function renderVerificationReport(review:  VerificationReview,
                                         doc:     Document,
                                         options: VerificationReportPanelOptions): HTMLElement {

    const panel = doc.createElement('div');
    panel.className = 'verificationReportPanel';
    panel.setAttribute('data-report-kind',   options.kind);
    panel.setAttribute('data-report-origin', options.origin);

    if (options.note !== undefined)
    {
        const note = panel.appendChild(doc.createElement('p'));
        note.className   = 'verificationReportNote';
        note.textContent = options.note;
    }

    panel.appendChild(renderVerificationReview(review, doc, {
        language:       options.language,
        localize:       options.localize,
        onExport:       options.onExport,
        replayOptions:  options.replayOptions
    }));

    return panel;

}
