# Phase 04 — inventory scan foundation

## Safety boundary
- No phone access during archive replay, planning, diagnostics, or cloud report publication.
- Explicit user approval is required for each live session. Never infer approval from an old endpoint or an existing job.
- The live adapter reads only the current foreground package and screenshots. It does not connect/reconnect, navigate, tap, swipe, release, feed, plant, or fight.
- A central database lease is required for live capture. The lease expires after five minutes and each capture checks it before and after the read. A lease is a coordination signal, not proof of a connected phone.
- Private manifests, captures, connection requests, and tokens belong outside the repository. Use the existing private PIKMIN_AUDIT_DATABASE_URL configuration; never print or commit it. Both PC1 and PC2 can use the same scripts, but actual dual-PC operation still needs validation.
- Archive replay never modifies inventory. Full inventory promotion is a separate reviewed operation using the existing audit upload dry-run workflow; do not promote based on this prototype.

## Offline workflow (PC1 / PC2)
Requires Node.js with project dependencies and Python with Pillow. Use the same archived source directory and its existing main-decor-roster, c1-decor-roster, c2-decor-roster folders.

1. Run `python scripts/scan-image-diagnostics.py SOURCE DIAGNOSTICS.json`.
2. Run `node scripts/scan-offline.mjs --source SOURCE --job PRIVATE_JOB_DIR --baseline STATE.json --revision REV --census REVIEWED_CENSUS.json --diagnostics DIAGNOSTICS.json`.
3. Optionally append `--stop-after 12` to test recovery; rerun with the same arguments (without stop-after). The manifest verifies the SHA-256 of both original and copied evidence. A completed report is immutable; an identical rerun is a no-op.
4. To transfer a stopped job, copy the entire private job folder (manifest and evidence) and provide the same source, baseline and diagnostics. Do not transfer while the lock is active. A crashed process can leave .scan.lock; verify that its recorded host/PID is stopped before removing that lock manually.
5. Review the report. The image comparison identifies possible overlaps/same views only; it is not a reliable individual classifier. The report uses independently reviewed census data, and explicitly marks other fields as not rescanned.
6. To publish a report, place the following object in a private request file: kind=publishArchived, report=the report object. Run `node scripts/scan-cloud.mjs REQUEST.json` for a transaction rolled back by default; append `--apply` only to publish metadata. Existing snapshots and operations are preserved.

## Plan and future approved live capture
`node scripts/scan-plan.mjs STATE.json quick|incremental|full BASE_REV` creates a ledger-derived plan (not a phone measurement). Optional PRIVATE_JOB_DIR and explicit PAGE_COUNTS_JSON create a live manifest without phone access.

After the user approves the specific session, a separate operator must create a private claim request containing kind=claim, host=PC1 or PC2, jobId, mode, baseKey, revision, consent=true and a fresh 32-byte random hex token. Use the cloud command's explicit apply mode. Do not expose the token in logs or the dashboard. A second host must wait for release/expiry and obtain new approval. The data baseline must still match.

The prototype `node scripts/scan-capture.mjs PRIVATE_CAPTURE_REQUEST.json` requires the approved manifest, cloud configuration, consent=true, host, jobId, token, account, endpoint, adb executable and jobFolder. It takes a single screenshot only if the expected package is foreground, the lease is valid, and the checkpoint is unchanged. Manually navigate to the correct next page. This adapter is not yet tested on POCO. Release the lease via a private request with kind=release, host, jobId, token.

## Phase 04.3 — private feature review
Requires Python with Pillow. Uses archived five-column 1280x2772 roster screenshots only.
- `python scripts/recognize-roster.py SOURCE PRIVATE_OUTPUT` detects heart rows and visible filled heart slots, exports screenshot-coordinate cells, conservative species/star hints and adjacent row overlap suggestions. The review directory contains contact sheets. No OCR or unique individual merging.
- Create a private annotations JSON with schema roster-review-annotations-v1. calibration and variantCalibration use main account only; benchmark and variantBenchmark use C1/C2 only. Each row has account, page, heartY, col, and relevant manually observed labels. Null is unobservable. Variant labels are ordinary roadside only.
- `python scripts/recognition-benchmark.py SOURCE PRIVATE_OUTPUT/features.json PRIVATE_ANNOTATIONS.json PRIVATE_OUTPUT` verifies source hashes, compares category icons and roadside references, produces recognition-benchmark.json, summary.json, and review-queue.csv with empty verified fields. Do not use screenshot locations as persistent game IDs.
- `python scripts/test-recognize-roster.py` runs synthetic layout/heart-count checks. Actual benchmark coverage and accuracy on emitted predictions are separate metrics, not global accuracy. The original 58-cell set mostly consists of four-heart individuals; zero-fill, partial overlays, rare variants, full roster recall and false positives need broader validation.
- Publish only the whitelisted aggregate summary via kind=publishRecognition, archiveId and summary, using the existing scan-cloud dry-run and explicit apply flow. Individual crops, names, evidence paths, annotations, and CSV remain private.
- Roadside reference suggestions have incomplete class coverage, no rare coin validation, and are not accepted as exact inventory or release identities.

## Phase 04.3 — local sticker refinement and overlap acceptance
- Run `python scripts/refine-recognition.py SOURCE PRIVATE_V2/recognition-benchmark.json PRIVATE_ANNOTATIONS.json PRIVATE_HOLDOUT.json PRIVATE_V3`. The holdout schema refinement-holdout-v1 uses rows with account, page, heartY, col, species and variant. Use independently annotated C1/C2 pages not used in the prior variant benchmark.
- Local pastel ring plus dark glyph matching is only a sticker suggestion. Strong prior coin templates are a separate fallback; absence of a detected sticker never establishes a coin. Ordinary yellow sticker and coin still have false positives; rare variants are not validated.
- A single consistent scroll offset, independent name/location evidence, and conflict rejection support adjacent-row review. The capture gate distinguishes stationary screens, partial overlap and missing evidence. Aim for one actual row of screen displacement (about 267 half-resolution pixels here), and at least two strongly matching rows; no unverified row is merged or counted as a persistent individual.
- The archived files may not contain enough shared visible rows for exact deduplication. This gate is a future capture acceptance policy, not an implemented automatic swipe/recapture loop.
- Publish only aggregate refinement diagnostics with kind=publishRefinement, archiveId, summary. The server requires the prior evidence digest and preserves both the previous benchmark and inventory ledger. Keep the raw crops and CSV private.

## Phase 04.3 — ordinary family references, white-eye and gray-heart diagnostics
- Run `python scripts/evaluate-ordinary-reference.py SOURCE PRIVATE_V3/refinement-full.json PRIVATE_BASE_LABELS.json PRIVATE_ORDINARY_LABELS.json PRIVATE_V4`.
- The annotation schema ordinary-reference-labels-v1 has training (main only), benchmark, hearts and species (C1/C2 only). Each annotation has screenshot page, heartY and col plus human-verified category/series/species or heartCount. Archive labels are not persistent IDs.
- Category-constrained body shape/histogram matching suggests convenience bottle-cap/snack, bakery bread/pastry and forest beetle/acorn families. All rare statuses remain unverified. Forest is explicitly withheld after weak evaluation; preserve raw errors for regression.
- White-eye evidence requires paired red blobs and gray body; gray-heart recovery only uses established rows with at least three other detected cells and a matching heart silhouette. No additional inventory is counted.
- The evaluation separately compares the new low-heart/white-species sample and frozen prior species sample. These hand-selected small samples are not population accuracy.
- Publish only aggregate reports through kind=publishOrdinaryReference, archiveId, summary. The previous evidence digest and refinement hash must match. Private screenshots, annotations, and review CSV are never committed or published.

## Phase 04.3 — archived dex detail and species-filter evidence
- Run `python scripts/evaluate-dex-filter-evidence.py SOURCE PRIVATE_DEX_ANNOTATIONS.json PRIVATE_V5`. The dex-filter-annotations-v1 manifest specifies local PNG names, manually calibrated title/divider template coordinates and per-screen expected state, category, selected species and visible name-card count.
- The detail corpus is distinct from the general roster image corpus. Exclude the exact template calibration frames from reported validation metrics. Keep local hashes and screen-level results private; publish aggregate diagnostics only through kind=publishDexFilterEvidence, archiveId, summary.
- Recognize the owned-list divider before counting visible name cards. A header-only or missing owned-list section is unknown, never a zero-inventory claim. A visible color swatch requires a selected-state shadow and faded alternative chips; a clipped ice swatch remains unknown.
- Model color is only a visibility hint, not confirmation that a decoration is worn. Loading and obscured models remain unverified. The category or a single species filter cannot assign an exact series or rare status; the output must not populate inventory or release decisions.
- Live navigation, multi-page filtered completeness and linking to persistent individual identities require further verification and explicit permission before accessing POCO.

## Phase 04.4 — ordered dex scan replay
- Run `python scripts/dex-scan-runner.py SOURCE PRIVATE_REPLAY_PLAN.json PRIVATE_DEX_ANNOTATIONS.json PRIVATE_JOB_DIR`. The plan schema dex-scan-replay-v1 maps account:category:species keys to up to three local PNGs with account and file. Frames and anchors are local and hashed; the plan is for archived simulation only.
- The runner creates 96 tasks (3 accounts, 4 supported screen categories, 8 species). A verified category, visible owned list, selected species, visible name cards and model visibility are required before a frame becomes review_ready. This is NOT complete list coverage or proof of worn/rare variant. Other categories need templates.
- Uncertain frames emit next-action requests (open category, reveal/select color, wait/recapture or manual review). No actual phone input occurs. Exact duplicate frame hashes are rejected, including when used for another task on the same account. At most three attempts per task; missing archive frames remain not_captured. It never treats an unknown or empty-looking list as zero inventory.
- Checkpoints bind the replay plan, calibration references and all image hashes. Use --stop-after N to test interruption and run again with identical inputs to resume; the final summary should be unchanged on a third run. Do not remove an active lock. A new plan/changed frames require a new private job folder.
- Publish only final aggregate replay diagnostics via kind=publishDexScanReplay, archiveId, summary. No automatic application, persistent identity, exact variant confirmation, actual recapture, complete multi-page scan or live navigation is asserted.

## Phase 04.5 — evidence-bound navigation intents and page acceptance
- Run `python scripts/replay-dex-navigation.py SOURCE PRIVATE_REPLAY_PLAN.json PRIVATE_DEX_ANNOTATIONS.json PRIVATE_V4_REPLAY/summary.json PRIVATE_V3/refinement-full.json PRIVATE_JOB_DIR`. The runner replays actual archived single-filter frames, generates the next action intent from each observed screen, and separately evaluates historical roster overlap pairs. It does not issue device commands.
- Each reply must bind the expected intent, account, and screenshot hash. A duplicate frame cannot extend a page chain. A continuation requires the same task and previous accepted screenshot hash, consistent positive displacement, distinct ordered row mappings, and two strong matching rows. This is review-only evidence, never a persistent identity merge.
- Three consecutive failures or a 40-page safety cap require human review. Unknown list end is incomplete; a stationary screenshot is never proof of list completion. Checkpoint resumes bind the archived inputs; `--stop-after N` supports interruption testing.
- Publish final aggregate diagnostics only via kind=publishDexNavigation, archiveId, summary. No device commands, actual filtered continuations, complete list, or inventory update can be claimed by this replay.

## Phase 04.6 — offline operation interface and safety barriers
- Run `python scripts/test-dex-operation-guard.py` to exercise the concrete scripted transport. `scripts/dex-operation-guard.py` accepts **only** that transport; it has no ADB, network, device, cloud or inventory calls. Simulated frame hashes and account observations are fixtures, not real screenshots or account verification.
- Initialize one private journal per unique session/host/account/task. Use `session_intent(state)` and `dispatch(journal_path, intent, SimulatedTransport(frames))` for one step. The intent binds host, session and a generated unique journal identifier as well as the underlying task, sequence and navigation evidence. A stale, foreign, or already-completed intent cannot read or dispatch a second operation.
- Before a simulated category/filter/scroll action, validate the foreground account and package, the previously observed frame hash, and the navigation screen predicate. Recheck the account and package on the returned observation. Unknown or empty lists only request a read/recapture, not an automatic scroll. The existing Phase 04.5 evidence gate still decides whether a page is accepted.
- A journal lock excludes concurrent local dispatch. Persist a pending intent before simulated input. Interrupted or uncertain input is retained and stops the journal; a subsequent invocation cannot automatically replay it. Create `<journal>.stop` to trigger the simulated emergency-stop checks at each action boundary. Do not remove a stale lock until its owner is confirmed stopped; do not reset an uncertain journal to replay it.
- Only offline behavior is validated. A future real adapter requires separate explicit per-session approval, a current central lease, independently observed account identity, live screen/target validation, bounded timing and a safe stop/reconciliation procedure. The existing live capture adapter remains read-only; no actual tap, swipe, reconnect or phone access is enabled by this change. PC1/PC2 logic in fixtures does not prove real dual-host operation.

## Phase 04.6 — integrated offline archive replay
- Run `python scripts/replay-dex-operation.py SOURCE PRIVATE_REPLAY_PLAN.json PRIVATE_DEX_ANNOTATIONS.json PRIVATE_V4_REPLAY/summary.json PRIVATE_JOB_DIR`. The tool consumes the existing Phase 04.4 plan, calibration anchors and completed report. Use a new, private empty job folder outside version control; do not overwrite an older phase's output.
- Every PNG is hash-checked and inspected through the existing pixel classifier. The simulated transport reuses the previous archived observation as the pre-action frame and the next archived observation as the simulated response. These associations do not establish that the action caused that screen, nor verify a live account or real device. Archive account labels are fixtures. No phone access, network calls or data publication occur.
- All 96 planned tasks are explicitly classified; the runner stops each task after its first review-ready page. A missing frame remains not_captured, an exhausted uncertain task needs review, and reusing identical evidence across tasks for the same account is rejected. No complete filtered list, continuation, or inventory change is asserted.
- Use `--stop-after N` for a clean interruption and rerun with identical inputs to resume. The manifest binds archive evidence, prior report and simulation host. Each task journal's history, navigation state, accepted frame hashes and pending intent are reconstructed against its source evidence before any further simulated action. A pending/uncertain operation or emergency stop blocks the batch; do not erase it or replay automatically. Verify the lock owner before any manual lock recovery.
- The final private summary is written only when review-ready, needs-review, not-captured and observation counts match the existing Phase 04.4 report; completed reruns verify rather than rewrite the report. `python scripts/test-replay-dex-operation.py` exercises real generated PNG pixels (synthetic fixtures) through the classifier and the complete guard/recovery path. This does not validate the user's historical screenshot corpus, live behavior, or exact recognition accuracy.

## Known gaps
- Automatic screen navigation, layout/individual detection, exact decor/friendship/favorite recognition, and seed recognition are not implemented to a production-ready level.
- The image diagnostics are intentionally conservative; low-confidence pairs require visual review. No image is dropped.
- The archived report is not a new complete inventory. The live capture-to-reviewed-snapshot pipeline and cross-PC end-to-end tests remain pending.
- Do not claim a complete scan or apply new snapshot counts without actual evidence and reconciliation.
