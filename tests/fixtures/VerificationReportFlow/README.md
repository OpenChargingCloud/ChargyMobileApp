# Verification report flow fixtures

Copied unchanged from ChargyCore.TS, `tests/fixtures/VerificationReportFlow/` at commit
`87fa74f`, by way of ChargyGUI.TS, which carries the same files. They are licensed
AGPL-3.0-only like their source.

- `step1-export.vep` - a Verification Evidence Package as a web application creates it:
  unsigned manifest, with an application identity.
- `step1-deviating.vep` - the same check without the meter-key trust, so its findings differ
  from a replay that uses it.
- `step1-tampered.vep` - the export with one byte of the record changed. Does not open.
- `step2-endorsed.vepl` - the long-term chain after a verification service replayed that
  package, confirmed the findings, signed and appended a time round.
- `step2-refused.vepl` - the same, but the service's own replay found something else. The
  refusal is signed and carries the service's report, so its differences can be recomputed.
- `step2-unknown-service.vepl` - signed by a service key this application does not know.
- `step2-wrong-package.vepl` - an endorsement of other bytes. Does not open.
- `release-reference.json` - the simulated release manifest the service compared the
  application identity with, published at
  `https://releases.example.org/chargy-webapp/1.6.0/release.json`. The endorsement names the
  release and pins this document by digest.
- `expected.json` - what an application has to show for each file, as Core states it.
- `keys.json` - the public test keys of the service and the time stamp service, the time
  quorum and the long-term policy.
- `SOURCE.json` - provenance, checked by `tests/verificationReportFixtures.test.ts`: which
  commit the files come from and which chargy-core build produced them.

Every key involved is a public TEST key. They are never trust roots of this application.

These files are not in the npm tarball of chargy-core. After a Core version change they have
to be regenerated there and copied here again; do not edit them here. The copy is only
meaningful together with the chargy-core build that produced it - two builds can carry the
same version number and still disagree about the format, which is what `SOURCE.json` and its
test exist for.
