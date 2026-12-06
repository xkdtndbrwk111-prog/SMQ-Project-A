# HOJA 1.5 A1-only usage migration — operator runbook
Status: candidate. No production GAS deployment, property change, trigger change or production workbook mutation performed by this PR.

## Scope
- Game GAS: replace only Code.gs, UsageRollupU3S.gs, UsageV4Core.gs, UsageV4Unified.gs from the same reviewed candidate commit (Code.gs / V4 files under experimental/usage-v4-unified/gas; rollup at repo root).
- Separate teacher statistics GAS: experimental/hoja15-stats-app/Code.gs only. Keep Index.html, appsscript.json, web app URL, access policy and spreadsheet ID.
- No Game.html, ranking, question packages, LIST/GET identity, remote package pins or unrelated game settings changes.
- Existing production rollup is a shadow writer; the independent teacher app reads EVENT_LOG directly. Do not enable the isolated V4 writer on production, or copy isolation flags into production.

## Verified rehearsal baseline (snapshot 2026-12-06)
- Source 24,012 event rows; 18,262 legacy rows, 5,750 A1 rows. Retain first accepted row for each event ID when mode, team count, and sorted stable IDs agree; 58 retry rows (57 same date, one cross-day) removed. Genuine conflicting gameplay payload must stop migration, not be silently removed.
- Unique A1 starts 5,692 = solo 4,878 + team 814. Unit selections 6,534 across 38 IDs. Team-count distribution 2:356, 3:107, 4:83, 5:70, 6:89, 7:109.
- Dates 2026-11-24 through 2026-12-05 (12 days).
- Original workbook backup and separate cleaned validation workbook exist in owner's Drive. Do not store private spreadsheet IDs or event IDs in this public repository.
- Rehearsal workbook's REBUILT tabs are inspection outputs, NOT verified U3S1 manifest generations. Old summary tabs are intentionally cleared on that copy.
- Actual-data parity was tested with mocked Sheets. CI SHA-256 test uses Node crypto through a Utilities mock, not actual Apps Script engine. Latest 119 tests: 118 pass; one known F1 report fixture failure unchanged from main (23-unit historical fixture expects old commit, report is 29 units). Do not weaken that assertion or declare all green.

## A. Isolated actual-GAS rehearsal
1. Use a disposable copy of the cleaned validation workbook and a separate GAS project, not the live script. Record spreadsheet identity. Set SMQ_USAGE_SPREADSHEET_ID to that copy. Preserve original timezone Asia/Seoul. Do not copy live ranking properties or enable V4 isolation flags. Do not install triggers in rehearsal.
2. Use candidate UsageRollupU3S.gs. Run setupUsageRollupShadowU3S1 from editor. Confirm totals column M remains createdAt and column N is team7Count. Existing headers must otherwise be unchanged. A populated unrelated N column must fail closed.
3. In the rehearsal editor only, add a temporary private helper (not part of deployed source):
```js
function rehearsalUsageDay_() {
  const day='2026-11-24'; // change to each of the 12 historical days
  const published=runUsageRollupDateU3S1(day);
  const checked=runUsageRollupParityDateU3S2(day);
  if(!published.ok||!checked.ok||!checked.digestOk||!checked.totalsOk||!checked.dimensionsOk)
    throw Error('REHEARSAL_FAILED:'+day);
  console.log(JSON.stringify({date:day,count:published.sourceEventCount,ok:checked.ok}));
}
```
4. Run for each completed date; split executions if needed for GAS time limits. Verify manifest COMPLETE status with true source digests and dimension readback. Count only latest COMPLETE per date. Sum starts/solo/team/unit selections and team sizes against baseline. Remove helper. No fake digests or fabricated COMPLETE rows.
5. Test game A1 writer in a suitably configured isolated game deployment: new start, repeated ID same payload, changed payload rejected, repeat after midnight; observe actual append latency and no missed start during concurrent retries. Check stats cache / same URL / multi-select. No production writes in rehearsal.
6. On separate stats app test deployment connect to validation copy; refresh and compare period/all totals, 38 units, 814 team and seven-team counts. Check rendered phone layout. Confirm no writes except setup/cache/row-hint properties.

## B. Coordinated production cutover (only after A passes)
1. Review main and pending game PRs; reconcile changes without overwriting unrelated code. Export current deployed GAS source/properties, trigger list, deployed version IDs. Confirm live writer and stats app point to intended original workbook. Preserve user-approved access settings.
2. Obtain a maintenance window that stops all old writers and daily triggers, including old web app versions; wait for in-flight operations to finish. If append/trigger exclusion cannot be guaranteed, stop rather than delete rows in a live log. Back up the current complete workbook again; verify snapshot is fresh.
3. Re-read all live rows, including records added since rehearsal. Filter only PUBLIC A1, validate IDs/title arrays, stable-ID metadata, and event IDs; resolve retries to earliest accepted row (same gameplay payload) and halt on conflicting payload. Compute independent expected daily/event/unit/team counts. Normalize labels from current canonical metadata without changing event identity, time, day, mode, team size, stable IDs or source revision. Preserve old unknown/retired approved IDs unless explicitly authorized otherwise. No stale rehearsal count assumptions.
4. Deploy coordinated game GAS candidate as a new version of existing deployment. Do not expose maintenance helpers to public clients. Keep write pause until data migration finished. Replace production EVENT_LOG rows only with the verified fresh A1 dataset and reset old summary generations together (retain headers). Preserve original workbook ID, timestamp value types, stable event IDs, and 15-column contract. Never reuse old row offsets or verification hashes. Update totals header N safely using setup; leave M untouched.
5. Rebuild every completed A1 date (including zero days within range) using runUsageRollupDateU3S1, then runUsageRollupParityDateU3S2. Use true GAS digests and verified readback. Do not publish current incomplete day as complete. Check parity against independent fresh snapshot. Any existing V4 seal/watermark state requires separate verified migration; never edit it blindly.
6. Deploy separate stats Code.gs as new version of existing web app. Keep original sheet ID; remove stale HOJA15_STATS_FIRST_ROW property (new code rescans schema) and refresh. New cache key avoids old cached payloads. Confirm all A1 units and labels plus time/day/team charts.
7. Verify one new real game start, one retry, one multi-unit selection, team counts, and dashboard refresh. Resume writers and restore exactly one daily rollup trigger, verify next actual trigger execution and COMPLETE manifest. Record results and remaining issues. No fabricated overnight test.
8. If anything fails, maintain pause, restore from fresh backup and prior deployed source/version/properties/triggers, check any new events recorded after snapshot so no accepted event is lost, then resume only on parity. Never use the older rehearsal backup as sole production restore source.
