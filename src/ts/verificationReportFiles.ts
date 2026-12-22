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
 * Which dropped files are a verification report rather than charge transparency data.
 *
 * A report is a finished archive: a Verification Evidence Package (`.vep`) or the long-term
 * chain around one (`.vepl`). It is read and shown, never merged with other input, so a
 * report arriving together with other files is reported as ambiguous instead of guessed.
 */

/** `vep` is a single package, `vepl` the long-term chain that carries it. */
export type VerificationReportKind = "vep" | "vepl";

export interface NamedFile {
    readonly name: string;
}

export type VerificationReportSelection<TFile extends NamedFile> =
    /** No file looks like a report; the ordinary input detection applies. */
    | { readonly outcome: "none" }
    /** A report together with other files, or several reports at once. */
    | { readonly outcome: "ambiguous" }
    | { readonly outcome: "report"; readonly kind: VerificationReportKind; readonly file: TFile };

export function verificationReportKindFromName(fileName: string): VerificationReportKind | null {

    const name = fileName.trim().toLowerCase();

    if (name.endsWith(".vepl"))
        return "vepl";

    if (name.endsWith(".vep"))
        return "vep";

    return null;

}

/**
 * Picks the one report among the loaded files. Opening a report replaces the whole screen,
 * so exactly one file and nothing else is accepted.
 */
export function selectVerificationReport<TFile extends NamedFile>(files: readonly TFile[]):
    VerificationReportSelection<TFile> {

    const reports = files.filter(file => verificationReportKindFromName(file.name) !== null);

    if (reports.length === 0)
        return { outcome: "none" };

    const file = reports[0];

    if (reports.length > 1 || files.length > 1 || file === undefined)
        return { outcome: "ambiguous" };

    const kind = verificationReportKindFromName(file.name);

    return kind === null
               ? { outcome: "ambiguous" }
               : { outcome: "report", kind, file };

}
