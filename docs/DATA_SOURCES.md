# Data sources and ingestion contracts

> **Scope:** the CMS public datasets and their field mappings (verified through the MVP). V2 sources (Sixtyfour, first-party pages, manual network entry, the synthetic scenario) are described in [ARCHITECTURE.md](ARCHITECTURE.md) sections 7 to 10; no provider data or raw responses are stored in this repository.

Status: Phase 1A investigation 2026-12-09, reconciled in Phase 1A.1 after architectural review (DECISIONS D14, D15, D20, D21). Live public CMS endpoints and the official CMS dictionary PDFs were read; no application code exists. Labels: **VERIFIED** (observed directly or stated in an official CMS document read in this investigation), **INFERRED** (derived from observed data, not stated by CMS), **UNVERIFIED** (could not be confirmed), **UNCLASSIFIED** (value present in source whose meaning is not established; must be preserved as such).

Method: catalog `https://data.cms.gov/data.json`; CSV downloads (SHA-256 of original bytes) and full paginated API pulls compared by key; official dictionary PDFs. Raw pulls were kept outside the repository. No rows, contact fields or fixtures are committed.

## Corrections to Phase 0 assumptions
| # | Phase 0 statement | Finding |
|---|---|---|
| C1 | Latest performance is PY2024 | VERIFIED: a PY2025 release exists (section 2b). Approved decision D14 uses both years. |
| C2 | Roster endpoint untested | VERIFIED: HTTP 200, 511 rows, 32 columns. |
| C3 | Roster UUID is the pinned version | UUIDs and "latest" aliases are not immutable pins (PY2024 corrected in place). D15: pin by SHA-256 of the original downloaded bytes. |
| C4 | AIP/PSS are year-grain | VERIFIED: **wide** by year (`Projected_Spending_2024`…). Year is in column names. |
| C5 | Participants identified | VERIFIED: `Par_LBN` legal business name only; no TIN/NPI/CCN. |
| C6 | API page limit unknown | VERIFIED: default 1,000; docs state max 5,000; `size>5000` silently truncates (10,000 requested → 6,500 returned). |
| C7 | Typed values | VERIFIED: the API returns every value as a string. CSV is also text. |
| C8 | Cross-year fields are comparable | VERIFIED: **not always.** PY2025 percent-type fields are 0–1 fractions while PY2024 uses 0–100 (section 2b). Equivalent-definition checks are mandatory (D14). |
| C9 | Roster `aip` flag indicates spend-plan presence | VERIFIED: unreliable (e.g. A5453 `aip=0` with 21 AIP rows and PY2024 `AIP=1`). Preserve both indicators with provenance. |

## Dictionary references (official CMS)
| Dataset | Dictionary | Status |
|---|---|---|
| 2026 ACO roster | https://data.cms.gov/sites/default/files/2026-01/SSP_ACO_Data_Dictionary_2026.pdf | Read in full (3 pages). VERIFIED |
| 2026 ACO participants | https://data.cms.gov/sites/default/files/2026-01/SSP_ACO_Participants_Data_Dictionary_2026-508.pdf | Read in full (2 pages). VERIFIED |
| 2026 Prepaid Shared Savings | https://data.cms.gov/sites/default/files/2026-04/SSP_Prepaid_Shared_Savings_Data_Dictionary_2026-508.pdf | Read in full (1 page). VERIFIED. **Header mismatch:** dictionary lists `Cost_Sharing_Group`; data header is `Cost_Sharing_Support`. Parsers key on data headers. |
| AIP 2025 (old schema) | https://data.cms.gov/sites/default/files/2025-01/Advance%20Investment%20Payment%20Spend%20Plan%202025.pdf (dated 12/23/2024) | Read. Describes `Total_AIP_Funding_Received_through_December_2024` and 2024/2025 columns only. **Does not describe the 2026 file** (`…December_2025`, 2026 columns, `N/A` summary rows). |
| AIP 2026 | https://data.cms.gov/resources/advance-investment-payment-spend-plan-data-dictionary | Client-rendered page; **no PDF located. UNVERIFIED.** |
| PY2024 results | https://data.cms.gov/sites/default/files/2025-09/239940c3-90de-4717-bfe2-2755e2147ef1/UPDATE-DD-Medicare_SSP-PY_Financial_and_Quality_Results_2024_Rerun_20250925.pdf (31 pages) | Read in full. VERIFIED. Dated 2025-09-25, **before** the July 2026 revised data file; the dictionary may not reflect the revision. |
| PY2025 results | https://data.cms.gov/resources/performance-year-financial-and-quality-results-data-dictionary | Client-rendered page; **no PDF located. UNVERIFIED.** |
| Methodology | https://data.cms.gov/resources/performance-year-financial-and-quality-results-methodology | Client-rendered; not read. |

## Value-state taxonomy (applies to every source field)
Each parsed cell stores a state plus, when present, a typed value: `present`, `missing` (empty/blank), `suppressed`, `not_applicable`, `unclassified` (sentinel whose meaning is unknown; raw text kept), `invalid` (fails the type parse; raw text kept and record flagged). Never coerce any non-present state to zero.

Sentinel semantics:
| Token | Dataset | Meaning | Status |
|---|---|---|---|
| `*` | PY2024 | Suppressed by CMS cell-size policy (cells with value 1–10, or derivable) | VERIFIED (PY2024 dictionary, page 31) |
| `-` | PY2024 | Blank / not applicable / unavailable, defined per column: AIPBalance/Recoup/Owe = ACO did not receive AIP; Met_AltQPS = alternative standard does not apply; DisAdj, FinalLossRate = one-sided model; PriorSavAdj = not eligible; Guardrail = agreement began before 2024-01-01; CAHPS/Measure/QualityID = missing or unavailable | VERIFIED per column; for columns not enumerated, UNCLASSIFIED |
| `N/A` | Roster `basic_track_level` | Not applicable when `basic_track ≠ 1` | VERIFIED (roster dictionary) |
| `N/A` | AIP / PSS | Appears in `Payment_Use`, category, subcategory and spend columns on exactly one row per ACO that carries the funding total (AIP) | UNCLASSIFIED (not described in any dictionary read); treat as an ACO summary row structurally, preserve raw |
| `*`, `-` | PY2025 | Same symbols observed; dictionary not obtained | UNVERIFIED for PY2025 |
| blank | PY2024 `Demog_RiskScore_*_BY3` (326–336 of 476) | Not described | UNCLASSIFIED (`missing`) |

## Source contracts
Base API: `https://data.cms.gov/data-api/v1/dataset/{uuid}/data?size=1000&offset=N`; count `…/data/stats`. No key, auth or rate-limit headers observed; rate limits UNVERIFIED. Responses `Cache-Control: no-store`, no ETag use. Offset past the end returns `[]` (no error). Under D15 the primary path is CSV; the API is an optional adapter that must fail closed on truncation (fetched rows must equal `/stats.total_rows`).

### 1. 2026 MSSP ACO roster
- Landing: https://data.cms.gov/medicare-shared-savings-program/accountable-care-organizations. Catalog title "Accountable Care Organizations : 2026-01-02", catalog `modified` 2026-04-16, period 2026-01-01..2026-12-31, annual.
- CSV: `https://data.cms.gov/sites/default/files/2026-04/358ddf60-c203-41ef-a0c6-a62a79f466ee/PY2026_Medicare_Shared_Savings_Program_Organizations.csv` — 190,392 bytes, UTF-8 **with BOM**, SHA-256 prefix `e8639a0f4f4bcfa5` (observed 2026-12-09; full hash computed at fixture time).
- API distributions: `51375656-155a-4711-99f5-5eeabe9646df` and "latest" `69ec2609-5ce5-4ce1-b14c-1f8809fda2c2` (identical content on 2026-12-09).
- 511 rows × 32 columns, one row per ACO; `aco_id` unique. CSV and API equal by key except date rendering (API rewrites `current_start_date` to ISO).
- Dates: CSV `MM/DD/YYYY` zero-padded in both date columns; API mixes `MM/DD/YYYY` (`initial_start_date`) and ISO (`current_start_date`). Other CSVs use non-padded `M/D/YYYY` (PY2024 `7/1/2019`, PY2025 `1/1/2025`): the date parser must accept padded and non-padded.
- Duplicate names: 508 distinct `aco_name` for 511 IDs (Ascension Care Management A1061/A2599/A2600; On Belay Health Solutions A5260/A5702).
- Contains personal-contact fields (executive, public-reporting contact, compliance, medical director name/email/phone) and an address. See "Contact-field exclusion".

### 2. Corrected PY2024 Financial and Quality Results
- Landing: https://data.cms.gov/medicare-shared-savings-program/performance-year-financial-and-quality-results. Catalog "…: 2024-01-04", `modified` 2026-07-20, period 2024-01-01..2024-12-31.
- CSV: `https://data.cms.gov/sites/default/files/2026-07/fb6ba14b-3450-47c2-8ff5-d1f2a5bdb3e3/PY_Financial_and_Quality_Results_2024_revised%202026_07_17.csv` — 437,855 bytes, no BOM, SHA-256 prefix `b32873e80634f122`. API `d33cf946-28cd-4479-b55e-73024331f4ca` (the only UUID exposed; "latest"-labelled).
- 476 rows × 189 columns; one row per ACO; `ACO_ID` and `ACO_Name` unique.
- API/CSV differences: dates (`7/1/2019` vs `2019-07-01`) and trailing zeros (`2.00` vs `2`) in `MinSavPerc, FinalShareRate, QualScore, Sav_rate`. Numerically equal.

### 2b. PY2025 Financial and Quality Results (D14: used as latest historical enrichment once verified)
- Same landing page. Catalog "…: 2025-01-01", `modified` 2026-12-02, period 2025-01-01..2025-12-31, annual. API (version distribution) `c08d0d26-8791-477a-9ae5-0c1ec06e8227`; "latest" `73b2ce14-351d-40ac-90ba-ec9e1f5ba80c`.
- CSV: `https://data.cms.gov/sites/default/files/2026-11/8e11a398-9cca-4159-8da1-47c8cfe2912d/PY_2025_PUF_suppressed_20261119.csv` — 446,651 bytes, no BOM, server `Last-Modified` 2026-11-25, **SHA-256 `dd313fbece2ebc7859545d67f51da95fc45a76a2b06c88b18aebb09c057a492d`** (observed 2026-12-09). File name carries 20261119.
- **Publication date: not independently verified.** Evidence: file name date 2026-11-19, server last-modified 2026-11-25, catalog modified 2026-12-02; secondary press coverage places the release in November 2026. The stated 2026-11-17 CMS announcement was **not found on a CMS page**; record as "announced November 2026 (per review and press), exact date UNVERIFIED".
- 472 rows × 200 columns; `ACO_ID` and `ACO_Name` unique; CSV and API equal by key (only `Current_Start_Date` rendering differs). `EarnSaveLoss`: 379 positive, 80 zero, 13 negative (80% positive, consistent with press-reported 80% earning payments; consistency check, not confirmation).
- Schema drift vs PY2024: 175 shared columns; PY2025 adds `Report_eCQM, Report_CQM, Report_MedicareCQM, PopulationAdj, SL_Guardrail, MUSPCC_Guardrail_ESRD, MUSPCC_Guardrail_AGEDIS, QualityID_112_eCQM/MIPSCQM/MedicareCQM, PC_FLEX_ACO, EarnSaveLoss_FLEX, BnchmkMinExp_FLEX, GenSaveLoss_FLEX, PPCP_elig_count`; PY2024-only columns include `Report_WI, Guardrail, Measure_484, QualityID_318/110/226/113/112/438/370, *_WI`.
- **Unit change (VERIFIED by data, definition UNVERIFIED):** median PY2025/PY2024 ratio ≈ 0.01 for `Sav_rate, MinSavPerc, QualScore (PY24 34–99 vs PY25 0.32–1.00), FinalShareRate, FinalLossRate, Perc_Dual, Perc_LTI`. PY2025 values look like fractions (max 1.0) and PY2024 like percents (max 98.7). Never compare these columns across years without an explicit, tested unit conversion confirmed against the PY2025 dictionary.
- N_AB ≥ N_AB_Year_PY in every row of both years (consistent with headcount vs person-years).
- Limitation: dictionary not obtained; same-named columns are not assumed to have the same definition.

### 3. 2026 ACO Participants
- Landing: https://data.cms.gov/medicare-shared-savings-program/accountable-care-organization-participants. Catalog `modified` 2026-02-04, period 2026. CSV `…/2026-01/453bc69c-61a4-4030-8d03-e33895fd1cfd/PY2026_Medicare_Shared_Savings_Program_Participants.csv`. API `b3c3be81-298c-4dba-8883-e6b5895c0e66` (latest `9767cb68-8ea9-4f0b-8179-9431abc89f11`).
- 15,370 rows × 31 columns (ACO attributes repeated per row + `Par_LBN` "Legal Business Name of ACO Participant", VERIFIED). Header casing differs from the roster API (`ACO_ID` vs `aco_id`). Personal-contact fields repeated on every row.
- All 511 roster ACOs present (set equality); repeated ACO attributes agree with the roster on name, start date and `Adv_Pay` in every row. Participants/ACO: 1 / median 17 / 823.
- 41 exact duplicate rows (25 ACO+participant pairs); 44 participant names appear under more than one ACO. Exact duplicates are collapsed with the count retained as import accounting; same-name rows under different ACOs are kept distinct. A participant legal-name record is **not** a verified unique practice or physical site.

### 4. 2026 Advance Investment Payment (AIP) Spend Plan
- Landing: https://data.cms.gov/medicare-shared-savings-program/advance-investment-payment-spend-plan. Catalog `modified` 2026-05-01. CSV `…/2026-04/dd8a4ac9-a731-4c59-a5b4-0e802f71e0e9/Advance_Investment_Payment_Spend_Plan_2026.csv` (42,195 bytes; equals API cell-for-cell). API `9114fce8-57ba-4838-9b7a-66928cfa7fc5` (latest `a3d35ba1-3ff4-48dd-91b4-8e1f9e7a19b7`).
- 272 rows × 12 columns: `ACO_ID, ACO_Name, Payment_Use, General_Spend_Category, General_Spend_Subcategory, Total_AIP_Funding_Received_through_December_2025, Projected_Spending_2024/2025/2026, Actual_Spending_2024/2025/2026`. The funding-total column name embeds a date and changes by release (old dictionary: `…December_2024`).
- Dictionary (2025 schema, VERIFIED): amounts are dollars; Projected = ACO estimate for the performance year; Actual = ACO actual spend; General category is one of three required categories (increased staffing, health care infrastructure, accountable care for underserved beneficiaries).
- Structure observed: 38 ACO IDs + 1 fully blank row (rejected record); one `N/A` row per ACO holding the funding total on 29 of 38 (detail rows never hold it). **Funding totals and itemized spending are separate quantities and must never be summed together.** Amounts are integers or decimals (`96254.4`); blank for not yet reported.
- Overlap: 37 of 38 ACOs are in the 2026 roster; A5374 is not (historical-only, section Entity resolution).

### 5. 2026 Prepaid Shared Savings (PSS) Spend Plan
- Landing: https://data.cms.gov/medicare-shared-savings-program/prepaid-shared-savings-spend-plan. Catalog `modified` 2026-05-01. CSV `…/2026-04/Prepaid_Shared_Savings_Spend_Plan_2026_.csv`. API `41441d34-8b22-44e1-8e0b-b47a05e7416d` (latest `522f7e2d-58fc-4267-a073-8fa5fd18859f`).
- 29 rows × 9 columns; 4 ACOs (A1401, A1737, A3834, A5177) matching roster `pss=1` exactly. Categories per dictionary: investing in staffing, healthcare infrastructure, direct beneficiary services (differs from AIP categories). `Actual_Spending_2026` blank in all rows.

## Field mapping (fields intended for application use)
Source columns are text. "Target" is the normalized type. All are subject to the value-state taxonomy. Reference column: R = roster dictionary, P = participants dictionary, Y24 = PY2024 dictionary, A25 = AIP 2025 dictionary, S = PSS dictionary.

### Roster-only slice (Phase 1B.1 scope), dataset year 2026 — Status VERIFIED unless noted
| Source column | Target | Definition (official) / observed domain | Missing semantics | Ref |
|---|---|---|---|---|
| `aco_id` | string `A\d{4}` | ACO identifier, unique per ACO (2017–present). Observed 511 unique, all match pattern | missing/invalid → reject record | R |
| `aco_name` | string | ACO DBA name, else Legal Business Name. Not unique, not stable across years | — | R |
| `aco_service_area` | list of state codes | States with counties holding >1% of assigned beneficiaries. Observed `XX, XX` form in 511/511 | — | R |
| `agreement_period_num` | int | Agreement period the ACO is currently in. Observed 1–6 | — | R |
| `initial_start_date` | date | Start of initial agreement period. CSV `MM/DD/YYYY` | — | R |
| `current_start_date` | date | Agreement renewal/current start date. Not a first-participation date | — | R |
| `re-entering_aco` | bool | 0/1 flag. Observed 413/98 | — | R |
| `basic_track` / `enhanced_track` | bool | 0/1 flags; exactly one is 1 in all 511 rows (observed) | — | R |
| `basic_track_level` | enum A–E | Level when `basic_track=1`; otherwise `N/A` (= not_applicable). Observed A55 B66 C9 D3 E82 N/A296 | `N/A` → not_applicable | R |
| `high_revenue_aco` / `low_revenue_aco` | bool | 0/1 classification flags | — | R |
| `adv_pay`, `aim`, `aip`, `pss` | bool | 0/1 program-participation flags (AIP 2024–present, PSS 2026–present). Observed aip 36, pss 4, adv_pay 2, aim 7 | — | R |
| `snf_3-day_rule_waiver`, `prospective_assignment`, `retrospective_assignment` | bool | 0/1 flags | — | R |
| `pc_flex_agreement_status` | bool | 0/1 flag, ACO PC Flex Model approved (2025–present). Observed 23 | — | R |
| `aco_public_reporting_website` | URL | Organization public reporting website; 1 blank | missing | R |
| `lat`, `long` | decimal | **EXCLUDED by default (see allow-list).** Coordinate of the ACO ZIP code (approximate; not a site location). Observed lat 21.3–61.2, long −157.9…−68.8 | — | R |

### Proposed roster field allow-list (Phase 1B.1; requires user approval, DECISIONS O12)
The 2026 roster header has 32 columns (first column carries a UTF-8 BOM that must be stripped). Proposal: retain 21, exclude 11. Parsing is by header name; an import fails if a retained column is missing; an unknown extra column is recorded in the schema hash and dropped. Excluded columns are discarded at parse time, before any storage, logging or error formatting.

| Retained column | Justification (why the foundation needs it) |
|---|---|
| `aco_id` | Canonical key `mssp:<aco_id>`; join key for every dataset |
| `aco_name` | Display name; name history under the stable ID |
| `aco_service_area` | State-level geography for filtering; replaces the need for coordinates |
| `agreement_period_num` | Program maturity context shown in the evidence inspector |
| `initial_start_date` | Program tenure context |
| `current_start_date` | Current agreement start; renewal-aware, not "new to program" |
| `re-entering_aco` | Program-history context |
| `basic_track`, `enhanced_track`, `basic_track_level` | Risk-track context; `N/A` level kept as not_applicable |
| `high_revenue_aco`, `low_revenue_aco` | Official ACO classification context |
| `adv_pay`, `aim`, `aip`, `pss` | Program-participation flags; `aip` and `pss` feed conflict preservation (C9) and D21 |
| `snf_3-day_rule_waiver`, `prospective_assignment`, `retrospective_assignment` | Official program-design attributes shown in the inspector |
| `pc_flex_agreement_status` | Program-participation flag (2025-present) |
| `aco_public_reporting_website` | Organization-level public URL: a starting point for later public-evidence research and for domain-based organization verification. Stored as data only, validated as http(s), never fetched or followed by the foundation |

| Excluded column | Reason |
|---|---|
| `aco_address` | Mailing address; may be an individual's or executive's address; no 1B.1 feature needs it |
| `aco_exec_name`, `aco_exec_email`, `aco_exec_phone` | Personal contact data; contacts are a later, evidence-based, separately reviewed capability |
| `aco_public_name`, `aco_public_email`, `aco_public_phone` | Personal contact data (public-reporting contact) |
| `aco_compliance_contact_name`, `aco_medical_director_name` | Named individuals; no 1B.1 need |
| `lat`, `long` | Approximate ZIP-centroid coordinates; no map or distance feature in 1B.1; `aco_service_area` covers geography. May be added later by explicit decision |

Participants file: retain only `ACO_ID` and `Par_LBN`; every other column (including repeated ACO attributes and contact fields) is excluded.

### Performance results prepared contract (full ingestion is a later phase)
| Source column | Years | Definition (official) | Type / unit | Missing semantics | Status |
|---|---|---|---|---|---|
| `ACO_ID` | 24, 25 | Unencrypted ACO identifier (see crosswalk note) | string | — | Y24 VERIFIED; PY25 UNVERIFIED |
| `N_AB` | 24 | "Number of assigned beneficiaries, performance year" (headcount) | integer | none observed | Y24 VERIFIED; PY25 UNVERIFIED |
| `N_AB_Year_PY` | 24 | Assigned beneficiaries adjusted downward for <12 months eligibility; person-months ÷ 12 (person-years) | decimal | none observed | Y24 VERIFIED; PY25 UNVERIFIED |
| `EarnSaveLoss` | 24 | Earned shared savings payments (positive) or owed shared losses (negative), after sharing rate, sequestration, payment limit, guardrail; equals 0 for certain mid-year terminations; dollars | signed integer USD (observed Y24: 360 positive, 100 zero, 16 negative) | none observed | Y24 VERIFIED (dollar unit INFERRED from "$0" wording on AIP fields); PY25 UNVERIFIED |
| `GenSaveLoss`, `BnchmkMinExp`, `ABtotBnchmk`, `ABtotExp` | 24 | Generated total savings/losses; benchmark minus expenditures (negative = losses); total benchmark and total expenditures = per-capita × `N_AB_Year` | signed integer USD | — | Y24 VERIFIED; PY25 UNVERIFIED |
| `Sav_rate`, `MinSavPerc`, `FinalShareRate`, `FinalLossRate`, `QualScore`, `Perc_Dual` | 24 | Percent values (0–100 in PY2024) | decimal percent | `-` per column | Y24 VERIFIED; **PY2025 is 0–1 fraction (unit conversion unverified)** |
| `Current_Track`, `Risk_Model`, `Assign_Type`, `Agree_Type`, `Rev_Exp_Cat` | 24 | Track A–E/EN; One-/Two-Sided; Prospective/Retrospective; Initial/Renewal/Re-entering; High/Low Revenue | enum | — | Y24 VERIFIED |
| `AIP`, `AIPBalance`, `AIPRecoup`, `AIPOwe` | 24 | AIP received flag and recoupment amounts; `-` when the ACO did not receive AIP; `$0` when received but none | flag / USD | `-` = not_applicable | Y24 VERIFIED |
| `Met_QPS`, `Met_AltQPS` | 24 | Quality-standard flags; `Met_AltQPS` `-` = does not apply | flag | `-` = not_applicable | Y24 VERIFIED |
| `N_PCP, N_Spec, N_NP, N_PA, N_FQHC, N_RHC, N_Hosp` | 24 | Counts of participating providers/facilities on the certified participant list (PECOS-based) | integer | `*` = suppressed | Y24 VERIFIED; **not practice or site counts** |
| all of the above | 25 | Same column names | — | — | **UNVERIFIED** until the PY2025 dictionary is obtained |

### Participants (prepared contract)
`ACO_ID` (VERIFIED), `Par_LBN` (VERIFIED: Legal Business Name of ACO Participant). Repeated ACO attributes duplicate the roster and are not stored from this file.

### Spend plans (prepared contract)
AIP 2026: `ACO_ID, Payment_Use, General_Spend_Category, General_Spend_Subcategory` (definitions VERIFIED from the 2025 dictionary, structurally unchanged), `Total_AIP_Funding_Received_through_December_2025` (definition by analogy to the 2025 dictionary, **INFERRED** for the 2026 file), `Projected/Actual_Spending_{2024,2025,2026}` (dollars; meaning VERIFIED for 2024–2025, **INFERRED** for 2026). PSS: `Payment_Use, General_Spend_Category, General_Spend_Subcategory, Beneficiary_Group, Cost_Sharing_Support (dictionary: Cost_Sharing_Group), Projected/Actual_Spending_2026` (VERIFIED apart from the header mismatch). The `N/A` summary-row semantics are **UNCLASSIFIED**.

## Entity resolution (VERIFIED)
Canonical key `mssp:<aco_id>`; every ID observed (roster, PY2022–PY2025, participants, AIP, PSS) matches `^A\d{4}$`. Normalizer trims, upper-cases, rejects non-matches. Keep as string. **Crosswalk caveat:** the PY2024, AIP and PSS dictionaries say `ACO_ID` is an unencrypted identifier linkable to an *encrypted* identifier used in "prior performance years" through a CMS crosswalk. Files for PY2022 and PY2023 on data.cms.gov already use `A####` IDs (PY2022: 482 of 482 match the pattern, 372 overlap PY2024; PY2023: 453 of 453, 407 overlap). Continuity of identity before PY2022 is UNVERIFIED; do not assume it.

| Join | Cardinality | Observed coverage |
|---|---|---|
| Roster → Participants | 1:N (1–823) | 511/511; 0 orphans |
| Roster → PY2024 | 1:0..1 | 389 matched; 122 roster ACOs without PY2024 (43 began 2025, 79 began 2026); **87 PY2024 ACOs not in roster** |
| Roster → PY2025 | 1:0..1 | 439 matched; 72 roster only (all began 2026); 33 PY2025 only |
| PY2024 ↔ PY2025 | 1:0..1 | 419 both; 57 / 53 one-sided |
| Roster → AIP | 1:N | 37 of 38 AIP ACOs in roster; 474 roster ACOs have no AIP rows (absence = not in file, not zero) |
| Roster → PSS | 1:N | 4/4 |

- **Name history (D21 additional requirement):** same ID, different name is normal (163 of 389 roster/PY2024 matches; 38 of 438 between the 2025 and 2026 rosters). Store a name history keyed by canonical ID with the source snapshot and year of each observed name. Same name with different IDs also occurs (Ascension ×3, On Belay ×2): identity is by ID only. Never merge or dedupe by name; of 87 PY2024-only ACOs only 1 shares a name with a different roster ID, which must not be merged without review.
- **Historical-only organizations (D21):** an ID present in a historical dataset but absent from the current roster is kept as the same canonical organization with MSSP roster membership `historical_only`. It is excluded from default active-prospect discovery, retains its historical enrichment, does not imply the organization ceased operating, does not authorize outreach, and is reactivated to the same canonical record if a later roster includes the ID. Examples: A1051 (PY2024 only), A5374 (AIP and PY2024/25, absent from 2026 roster).
- `current_start_date` 2026 does not mean new to the program (renewals reset it; e.g. A1026, A5067 have PY2024 results).
- Preserve conflicting indicators with provenance: roster `aip`, PY2024 `AIP`, and presence of AIP spend-plan rows can disagree (A5453); store each as a separate observation and surface the conflict.

### Manual join checks (13; raw CSV lookups, organization-level fields only)
| # | ID | Case | Result |
|---|---|---|---|
| 1 | A2811 | Full chain | roster, PY2024 (N_AB 28,757), PY2025, 2 participants |
| 2 | A5067 | Roster start 2026, has PY2024 | renewal; start date ≠ new |
| 3 | A5554 | New 2025 ACO | roster + PY2025, no PY2024 |
| 4 | A1051 | Exited ACO | PY2024 only (historical_only) |
| 5 | A1026 | Name change | "Atlantic ACO" vs "AHS ACO, LLC"; joined by ID |
| 6 | A2599 | Duplicate name | 1 participant; PY2024 name "… Evansville, LLC" |
| 7 | A2600 | Duplicate name | same roster name as A2599; PY2024 "… Indianapolis, LLC" |
| 8 | A5260 | Duplicate name | 23 participants; PY2024 "OBHS ACO 2, LLC" |
| 9 | A5702 | Duplicate name, new 2025 | PY2025 only; 11 participants |
| 10 | A5374 | AIP orphan | 13 AIP rows, PY2024+PY2025, absent from 2026 roster |
| 11 | A5328 | AIP match | roster `aip=1`; 3 AIP rows; PY2024 `AIP=1` |
| 12 | A1401 | PSS match | roster `pss=1`; 9 PSS rows |
| 13 | A5453 | Flag conflict | roster `aip=0`, 21 AIP rows, PY2024 `AIP=1` |

## Ingestion contract (D15)
1. **CSV first.** Download the CSV, store the original bytes' SHA-256 as the snapshot identity. UUIDs and "latest" aliases are metadata, never pins.
2. Persist: source URL, retrieval timestamp (UTC), applicable period, schema version (column list hash), byte size, row-count reconciliation.
3. Record accounting categories that are mutually exclusive and sum to source rows: `accepted`, `rejected` (e.g. blank key, invalid ID), `duplicate` (exact duplicate rows collapsed). Rows read = accepted + rejected + duplicate.
4. Strip a CSV BOM; parse as UTF-8; per-dataset, per-year column allow-lists (case-sensitive); unknown new columns are recorded in the schema hash but not stored; missing required columns fail the import.
5. Parse booleans, dates (padded and non-padded `M/D/YYYY`, ISO), money (decimal to integer cents), percents (explicit unit per dataset-year); failures produce `invalid` states, not zeros.
6. Retain only allow-listed organizational fields; never commit raw datasets containing contact fields; fixtures are non-contact column subsets labelled with their source hash.
7. Optional API adapter: paginate with `size≤1000`, assert fetched count equals `/stats.total_rows`, fail closed on any mismatch or short page.
8. Stage and validate, then atomically promote; an interrupted or failed import never replaces the active snapshot.

## Normalization
SourceSnapshot: dataset key, SHA-256, publication/modified dates, period, retrieval UTC, request URL, schema version, bytes, rows. Row identity: snapshot + row key/hash; canonical key `mssp:<aco_id>`. Performance records are stored separately by organization ID, performance year and source snapshot (never overwritten). Spend-plan lines keep funding totals and itemized spending in separate records. Money integer cents (USD, with year); counts integer; percent units explicit per dataset-year. Preserve history; current roster membership is never inferred from historical financial rows. Public contact data is restricted to relevant professional roles, avoid bulk republication.

## Contact-field exclusion
Allow-list ingestion only (see the proposed roster allow-list). Contact fields present in roster and participants files (executive, public-reporting, compliance, medical-director names, emails, phones, address) and `lat`/`long` are dropped at parse time and are not logged. Tests assert none of these columns appear in any stored record, log line or fixture.

## Refresh and fixtures
Manual refresh V1; snapshot immutable; a source correction creates a new snapshot and invalidates affected current assessments. Annual freshness is by publication/version. Fixtures are small, labelled, public non-contact subsets with manifests; synthetic adversarial fixtures are labelled separately.

## Open semantic items (do not block the roster-only slice)
1. PY2025 dictionary and AIP 2026 dictionary not located; PY2025 field definitions, units and sentinels UNVERIFIED (D20).
2. PY2024 dictionary dated before the July 2026 data revision; confirm no definition changed.
3. Meaning of AIP/PSS `N/A` summary rows UNCLASSIFIED.
4. Money-unit statement for `EarnSaveLoss` and spend fields is INFERRED (dollars).
5. Exact PY2025 publication date UNVERIFIED.
6. API rate limits UNVERIFIED.
7. ACO ID continuity before PY2022 UNVERIFIED.

## Not yet covered
| Source | Intended grain | Caveat |
|---|---|---|
| [MA enrollment](https://www.cms.gov/data-research/statistics-trends-and-reports/medicare-advantagepart-d-contract-and-enrollment-data/monthly-enrollment-contract) | Contract ID + month | Exclude non-MA categories; parent organization mapping separately reviewed |
| [MA star ratings](https://www.cms.gov/newsroom/fact-sheets/2027-medicare-advantage-part-d-star-ratings) | Contract ID + rating year | Rating year distinct from measurement and enrollment period |
| Official organization sites and careers pages | Dated announcements, leadership, postings | Confirm organization via domain and identifiers; no login-gated sources or automated LinkedIn |
No ACO REACH ingestion in V1; identifiers are separate namespaces.

## Block B ingestion notes (2026-12-09, executed and observed)
- PY2024 results: pinned original SHA-256 `b32873e80634f122bc6ce8ef9614c0a87f44852e27ebb6b0217284c4a8a19c62` (437,855 bytes, 476 rows, 189 columns); 22 columns retained by allow-list, 167 discarded at parse. Observed value states in retained columns: `*`/blank absent; `Met_AltQPS` uses `-` (not applicable) for 447 rows.
- Participants: pinned original SHA-256 `64890239d5b369b45a842d9175c508c70be7e023c6a9ed6a2e5b17b93dd17314`, **5,908,105 bytes** (the Block A 5 MB cap did not apply; this source has its own 8 MB cap), 15,370 rows, 31 columns, UTF-8 BOM, header `ACO_ID ` has a **trailing space** (headers are trimmed). Only `ACO_ID` and `Par_LBN` are read; the other 29 columns, including every contact, address and personnel field, are discarded unread. 41 exact duplicate rows; 15,329 unique pairs across 511 ACOs.
- Fixtures: `fixtures/py2024` and `fixtures/participants`, each with a manifest recording both the original and the sanitized-fixture hashes.
