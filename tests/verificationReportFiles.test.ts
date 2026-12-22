import { describe, expect, test } from "vitest";
import {
    selectVerificationReport,
    verificationReportKindFromName
} from "../src/ts/verificationReportFiles";

describe("verificationReportFiles", () => {

    test("tells a package from a chain, whatever the case of the name", () => {
        expect(verificationReportKindFromName("report.vep")).toBe("vep");
        expect(verificationReportKindFromName("REPORT.VEP")).toBe("vep");
        expect(verificationReportKindFromName("report.vepl")).toBe("vepl");
        expect(verificationReportKindFromName("  report.VEPL  ")).toBe("vepl");
    });

    test("leaves charge transparency data and look-alike names alone", () => {
        for (const name of [ "record.chargy", "record.json", "archive.zip", "vep", "report.vep.json", "report.vepx" ])
            expect(verificationReportKindFromName(name)).toBeNull();
    });

    test("passes ordinary input through to the usual detection", () => {
        expect(selectVerificationReport([ { name: "a.chargy" }, { name: "key.pem" } ]))
            .toEqual({ outcome: "none" });
    });

    test("opens a single report", () => {
        const file = { name: "step2-endorsed.vepl" };
        expect(selectVerificationReport([ file ]))
            .toEqual({ outcome: "report", kind: "vepl", file });
    });

    test("refuses to guess when a report arrives with other files", () => {
        expect(selectVerificationReport([ { name: "a.vep" }, { name: "b.chargy" } ]))
            .toEqual({ outcome: "ambiguous" });
        expect(selectVerificationReport([ { name: "a.vep" }, { name: "b.vepl" } ]))
            .toEqual({ outcome: "ambiguous" });
    });

});
