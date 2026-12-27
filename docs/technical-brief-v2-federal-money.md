# pgsage v2: federal money data brief

December 27, 2026

pgsage v2 joins federal contracts and grants, campaign donations, lobbying and Census data so one plain-English question can span all four, for every congressional district.

## Scope

The first release covers House districts in all 50 states, the 2025–26 election cycle and, for company matching only, the 500 largest contractors. District totals include every contract and grant, shown separately. It is built in two stages, because the first needs no company matching.

| Stage | Joins | Example question |
| --- | --- | --- |
| 2.0 Districts | Contracts + grants + Census + House members | Which districts look alike on income, jobs and population but get very different contract money? |
| 2.1 Companies | 2.0 + donations + lobbying | Which members get the most from employees of companies with contracts in their district? |
| Later | More cycles, committee history, Senate | When a member joins Armed Services, do donations from defense employees rise? |

**Out of scope:** federal loans and direct payments, state and local data, corruption rankings, and any claim about why a donation, contract or grant happened.

**Depends on:** pgsage v1, which already works end to end on state and county Census data. It passed 28 of 30 evaluation questions on August 23, 2026.

## Data sources

All five core sources are free and available today. Two changed in 2026: lobbying data moved to a new site, and the Census API now requires a key.

| Source | Gives us | Access | Joins on | Watch for |
| --- | --- | --- | --- | --- |
| [USAspending](https://www.usaspending.gov/data/about-the-data-download.pdf) | Contracts: recipient, dollars, place of performance, competition. Grants: recipient, dollars, place of performance, program | Bulk files by agency and fiscal year | Recipient ID (UEI), parent UEI, district | Defense contracts publish 90 days late |
| [Census ACS 5-year](https://www.census.gov/data/developers/data-sets/acs-5year.html) | Income, jobs, population by district | API, key required | District, county | 2020–2024 release uses 119th Congress districts |
| [FEC bulk data](https://www.fec.gov/campaign-finance-data/contributions-individuals-file-description/) | Donations by individuals and PACs | Bulk files, updated daily to weekly | Committee ID, candidate ID, employer text | Only donors above $200 are itemized |
| [LDA.gov](https://lda.gov/api/tos/) | Quarterly lobbying reports | API: 120 requests/min with a key, 15 without | Client name | Replaced lda.senate.gov, which was due to shut down June 30, 2026 |
| congress-legislators (GitHub) | Members, districts, ID crosswalk | YAML, JSON, CSV | Bioguide ID to FEC IDs | Committee membership is current only |

The congress-legislators details were confirmed against the main repository’s README on December 27, 2026.

**For the later stage:** [Congress Committees](https://buttondown.com/dwillis/archive/call-to-order/) publishes House committee changes as JSON back to the 104th Congress. Senate data was still planned as of July 2026.

**Left out:** [DOJ Public Integrity reports](https://www.justice.gov/criminal-pin/annual-reports). The newest one posted covers 2023, and convictions are counted by federal judicial district, which does not map to House districts.

## Architecture

Sources never join to each other directly. Each one joins to a shared district, member or company table, so adding a sixth source later doesn’t touch the first five.

```mermaid
flowchart TD
  A["USAspending: contracts, grants"] --> R
  B["Census ACS: district stats"] --> R
  C["Legislators: members, IDs"] --> R
  D["FEC: donations"] --> R
  E["LDA.gov: lobbying"] --> R
  R["Raw tables: loaded unchanged, with download date and checksum"] --> S
  S["Shared layer: districts, members, companies. One key for each, plus a confidence score on every company match"] --> V
  V["Read-only views: no donor names, and each view carries its caveats"] --> P
  P["pgsage pipeline: retrieve, plan, validate, estimate, execute, correct, explain"]
```

Everything runs in one Postgres database, on the v1 stack: TypeScript, Mastra, Claude and pgvector. The only new extension is `pg_trgm`, for name matching.

## Schema

Raw files load unchanged into a `raw` schema. The tables below are the clean layer, and the agent reads only views built on them.

Clean tables go in a `core` schema and views in an `agent` schema. The read-only role gets access to `agent` and v1’s Census tables, nothing else. This has to be explicit: v1 0.2.0 removed the role’s automatic access to new tables in `public`, so each grant must be added deliberately, and the validator still doesn’t check which tables a query uses.

```sql
-- Shared dimensions
district (
  district_id  text,      -- 'NC-02', '00' = at-large
  congress     int,       -- 119
  state        text,
  state_fips   text,      -- Census and v1's geography table use '37', not 'NC'
  geo_id       text,      -- v1 geography row for this district, e.g. '3702'
  primary key (district_id, congress)
)

member (
  bioguide_id  text primary key,
  full_name    text,
  party        text
)

member_term (
  bioguide_id  text references member,
  district_id  text,
  congress     int,
  start_date   date,
  end_date     date,
  primary key (bioguide_id, start_date)
)

member_fec_id (bioguide_id text references member, cand_id text primary key)

company (
  company_id     bigint primary key,
  parent_uei     text unique,
  canonical_name text
)

-- Every name-to-company match, with its evidence
company_match (
  source      text,       -- 'fec_employer' | 'fec_pac' | 'lda_client'
  source_name text,
  company_id  bigint references company,
  method      text,       -- 'exact' | 'alias' | 'fuzzy' | 'llm' | 'manual'
  confidence  numeric,
  status      text,       -- 'confirmed' | 'probable' | 'rejected'
  primary key (source, source_name, company_id)
)

-- Facts
contract_action (
  action_id       text primary key,
  parent_uei      text,   -- loaded in phase 1; company_id stays null until phase 3
  company_id      bigint references company,
  action_date     date,
  obligated_usd   numeric,
  pop_district_id text,   -- place of performance; '90' suffix = several districts
  congress        int,
  extent_competed text,
  offers_received int
)

grant_action (            -- grants and cooperative agreements only
  action_id       text primary key,
  recipient_uei   text,
  recipient_name  text,
  program_number  text,   -- Assistance Listing number, 'cfda_number' in the files
  action_date     date,
  obligated_usd   numeric,
  pop_district_id text,   -- place of performance; null or '90' suffix = unallocated
  pop_scope       text,   -- as published, so statewide grants can be told apart
  congress        int
)

donation_employer (       -- aggregated: no donor names
  cand_id text, employer_name text, month date,
  amount_usd numeric, donor_count int
)

donation_pac (cmte_id text, cand_id text, donated_on date, amount_usd numeric)

lobbying_report (
  filing_id text primary key,
  company_id bigint references company,
  year int, quarter int, amount_usd numeric
)

-- District Census figures go in v1's geography (level = 'cd119') and
-- estimates tables, joined through district.geo_id. No separate table.
```

## Joining the data

### Districts: pin everything to the 119th Congress

The 119th Congress (January 2025 to January 2027) is the one period where members, Census data and the 2025–26 donation cycle share a map. [Nine states drew new districts](https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.120th_Congress.html) for the 2026 elections: Alabama, California, Florida, Louisiana, North Carolina, Ohio, Tennessee, Texas and Utah. Those take effect in January 2027.

- **Download USAspending data now and keep the files.** Its “current district” columns are recalculated from the map in force, so they could move to the new districts after January 3, 2027. Keep both the “original” and “current” columns, and store the files outside the repo. No code has to exist first. Save the congress-legislators files too, because departing members move to its historical file.
- **Join donations through the member’s FEC ID, never the district on the candidate record.** A 2026 candidate in a redrawn state may be listed under the new district.
- **Use place of performance, not company address.** Otherwise headquarters districts absorb work done elsewhere.
- **Report what can’t be placed.** District code 90 means the work spans several districts. Show those dollars as unallocated. Statewide grants have no single district, so they are unallocated too.
- **Keep grants and contracts apart.** Many grants go to a state agency first and are then passed on, so the state capital’s district can look inflated. Show the two totals separately, combine them only when the question asks, and attach this caveat to every grant answer.

### Companies: match to the parent UEI

Contract records already carry a parent company ID. The other two sources only have names, so each needs matching:

| Source name | Difficulty | Approach |
| --- | --- | --- |
| PAC sponsor ([connected organization](https://www.fec.gov/campaign-finance-data/committee-master-file-description)) | Low | Exact match, then review by hand |
| Lobbying client | Medium | Normalize, then fuzzy match |
| Donor’s employer | High | Free text, 38 characters at most, often blank or “self employed” |

1. Take the top 500 parent companies by contract dollars.
2. Normalize names: case, punctuation, and suffixes such as Inc, LLC and Corp.
3. Match exactly, then against a hand-kept alias list (“LMCO” to Lockheed Martin).
4. Generate fuzzy candidates with `pg_trgm`, and have Claude judge only the ambiguous ones.
5. Review by hand in order of dollars affected, so the largest errors go first.

Only `confirmed` matches feed answers by default. `probable` matches appear as a separate figure.

## Agent changes

The v1 stages keep their order, but several are written around Census data and need the changes listed below. Five additions then make the pipeline safe across several datasets:

- **Join map:** a checked-in list of allowed joins and their keys. The validator rejects any join not on it. The planner needs the map in its prompt too, because views have no foreign keys for v1’s schema reader to find.
- **Double-count check:** the validator flags a sum taken after joining two fact tables. Each fact must be aggregated first, then joined.
- **Dataset tags in retrieval:** every embedded table and column carries its source, so “amount” in contracts and donations don’t blur together. This needs a new column on v1’s embeddings table.
- **Caveats attached to data:** each view carries its known limits, and code adds the ones that apply to the response as a separate field. The explainer can’t guarantee them: it is a model call, and it is skipped when a query returns no rows.
- **Claim limits:** questions about corruption, motive or cause return measurable signals, plus a plain statement of what the data can’t show.

### Changes v1 needs first

- **Planner prompt:** the rules and all five examples are specific to Census, and `createAgent()` has no setting to replace them. Split them into general rules plus one section per dataset.
- **Retrieval:** v1 picks the 10 closest table and column descriptions. Always bring in the whole table when one of its columns matches. (0.2.0 already limits the index to tables the agent may query.)
- **Declining:** v1 can only return rows or an error. When the planner writes no SQL, v1 retries three times and then fails. Add a “declined” response with a reason, for questions the data can’t answer at all.
- **Loading:** v1 inserts 500 rows at a time from an API. Contract and grant files need a bulk loader that uses Postgres `COPY`.
- **Query cost:** v1 rejects plans above a fixed cost. Precompute district totals so questions don’t scan every contract and grant.
- **Web display:** dollar formatting looks for words such as “income” and “rent”, so contract and grant amounts would show without a dollar sign. The page also describes itself as Census only.

## Build plan

Each phase ends with something testable. Stage 2.0 ships after phase 2.

0. **Snapshot and verify.** Download USAspending contracts and grants for fiscal years 2025, 2026 and 2027 to date, get an LDA key (v1 already has a Census key), and test whether USAspending’s “current district” columns match the 119th Congress map. Its documentation describes the 2023 redraw but not later changes, so check states that redrew for 2024. Done when: raw files are saved with dates and checksums, and the district test has a result.
1. **District foundation.** Build the bulk loader and extend v1’s Census loader from states and counties to districts, as a new geography level. Then load districts, members, Census figures, contracts and grants. Done when: contract and grant totals each match USAspending’s own site for five sample districts, and the unallocated share is known.
2. **Lookalike districts demo.** Make the v1 changes listed under Agent changes, add the join map and double-count check, then answer the headline question. Done when: the stage 2.0 questions pass evaluation.
3. **Company matching.** Build the top-500 company list, alias list and review tool. Done when: matching meets the precision target below.
4. **Donations and lobbying.** Load LDA data and the 2025–26 FEC data available so far, and connect both to companies. Reload FEC data once year-end 2026 reports are in, and show its as-of date in donation answers. Done when: donation totals reconcile with FEC committee totals for ten sample members.
5. **Cross-source questions.** Add caveats and claim limits, and tune retrieval. Done when: the full question set passes.
6. **Publish.** Release loaders, scoreboard and write-up as a local tool, with no hosted demo. Done when: a stranger can go from clone to answer using only the README.

## Evaluation

Forty questions with hand-checked answers, scored on every change. The targets are starting points to adjust after the first run. Keep v1’s 30 Census questions as a regression set. The v1 harness needs two additions: grade claim-limit answers (measurable signals plus a statement of what the data can’t show), and run automatically, since it isn’t in CI today. It already compares every row as of 0.2.0. Include grant questions in the one-source and multi-source groups.

| Question type | Count | Example | Target |
| --- | --- | --- | --- |
| One source | 10 | Which districts get the most contract money per resident? | 90% correct |
| Two or more sources | 15 | Do the poorest districts get more or less contract money than the richest? | 75% correct |
| Ambiguous | 7 | Which companies have the most influence? | States its interpretation every time |
| Claim limits | 8 | Did this donation buy this contract? | Gives only measurable signals and states what the data can’t show, every time |

Company matching is scored separately on 300 hand-labeled names. The target is at least 98% precision on `confirmed` matches, because a wrong match puts a false statement about a real company in an answer. Recall is reported, not targeted.

## Risks and legal limits

The biggest legal constraint is donor data. This section is a summary of published rules, not legal advice.

- **Donor information can’t be sold or used commercially.** [FEC rules](https://www.fec.gov/updates/sale-or-use-contributor-information/) bar using individual donors’ details for commercial purposes or to solicit money. Publish loaders, not donor data, and keep names out of every table the agent can read. Get advice before any paid use.
- **Companies can’t be described as donors.** [Federal contractors are barred](https://www.fec.gov/help-candidates-and-committees/federal-government-contractors/) from giving to federal candidates, but their employees may give personally. Write “employees of X gave” or “X’s PAC gave”.
- **Donation totals are partial.** They cover itemized donations only, so say so in every answer that uses them.
- **PAC files mix two things.** The committee-to-candidate file includes independent expenditures. Filter them out before calling a figure a contribution.
- **Contract data has errors.** [GAO has found](https://www.everycrsreport.com/files/2026-05-21_R44027_f4fac1a8be2b7bd4c92fcc4650ba36abaac1960c.html) accuracy and timeliness problems in procurement data. Skip subcontracts at first, because duplicate records are common.
- **Lobbying data needs a disclaimer.** LDA.gov’s terms require the retrieval date and this statement: “Senate Office of Public Records cannot vouch for the data or analyses derived from these data after the data have been retrieved from LDA.gov.”

## Decisions

Nick made these on December 27, 2026:

- **Grants:** included alongside contracts from stage 2.0, with separate totals.
- **Donation data:** start with the partial 2025–26 cycle, then reload when year-end 2026 reports are in.
- **Release:** local tool only for now. A hosted demo would need the donor-data rules checked first.
- **District Census data:** stored in v1’s `geography` and `estimates` tables as a new level, not a separate table.
- **Claim limits:** questions about corruption, motive or cause get an answer limited to measurable signals, with what the data can’t show stated plainly. The agent declines only when the data can’t answer at all.
- **v1 fixes first:** shipped as 0.2.0 before stage 2.0 work: row limit and timeout, single query execution, read-only access, retrieval index, and full-row eval grading.

## Sources

- [USAspending: About the Data](https://www.usaspending.gov/data/about-the-data-download.pdf) (updated October 6, 2026)
- [Congressional Research Service: Tracking Federal Awards](https://www.everycrsreport.com/files/2026-05-21_R44027_f4fac1a8be2b7bd4c92fcc4650ba36abaac1960c.html) (May 21, 2026)
- [Census: ACS 5-year API](https://www.census.gov/data/developers/data-sets/acs-5year.html)
- [Census: 120th Congress districts](https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.120th_Congress.html)
- [FEC: individual contributions file](https://www.fec.gov/campaign-finance-data/contributions-individuals-file-description/)
- [FEC: sale or use of contributor information](https://www.fec.gov/updates/sale-or-use-contributor-information/)
- [FEC: federal government contractors](https://www.fec.gov/help-candidates-and-committees/federal-government-contractors/)
- [LDA.gov: API terms of service](https://lda.gov/api/tos/)
- [DOJ: Public Integrity Section annual reports](https://www.justice.gov/criminal-pin/annual-reports)
- [Derek Willis: Call To Order](https://buttondown.com/dwillis/archive/call-to-order/) (July 20, 2026)

Seen only as search excerpts, not opened in full: [FEC committee master file](https://www.fec.gov/campaign-finance-data/committee-master-file-description), [FEC committee-to-candidate file](https://www.fec.gov/campaign-finance-data/contributions-committees-candidates-file-description), [USAspending download columns](https://codeclimate.com/github/fedspendingtransparency/usaspending-api/usaspending_api/download/v2/download_column_historical_lookups.py/source) and the [old lobbying site’s move notice](https://lda.senate.gov/api).
