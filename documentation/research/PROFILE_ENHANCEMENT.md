# Research note: CSV profile enhancement workflow (issue #28)

## 1. Question

Issue #28 has no body. The team's requirement for it: "As a user, I want my connections enriched beyond the raw export
columns so that ranking has more to work with." The open question is what "enhancement" means: fetching external
profile data, user-authored notes and tags, or something else.

## 2. What a LinkedIn export contains and what the app reads

The importer opens the LinkedIn "Get a copy of your data" zip in the browser and decompresses only a whitelist of 14
files ([`lib/linkedinExport.ts:5-9`](../../lib/linkedinExport.ts), whitelist at lines 87-102). Everything else is
listed as skipped and never inflated. Columns are read by header name, not position.

| Level | Files read | Used for |
|---|---|---|
| Connection | `Connections.csv` (required) | the people |
| Connection | `messages.csv`, `Invitations.csv`, `Notes.csv`, `Endorsement_Received_Info.csv`, `Recommendations_Received.csv` | per-person signals (message counts and dates, invitation direction, your note, endorsements, recommendations) |
| Owner | `Profile.csv`, `Positions.csv`, `Education.csv`, `Skills.csv`, `Company Follows.csv`, `Job Applications.csv`, `Saved Jobs.csv`, `Job Seeker Preferences.csv` | who you are and which companies you target (`OWNER_FILES`, [`lib/linkedinExport.ts:108-117`](../../lib/linkedinExport.ts)) |

The plain `Connections.csv` has the columns First Name, Last Name, URL, Email Address, Company, Position, Connected On
([`testdata/README.md:90-93`](../../testdata/README.md)). It has no industry and no summary column. The older format has
no URL column at all, so rows must be joined by name. Some rows have a blank Company or Position
([`testdata/README.md:112-113`](../../testdata/README.md)).

## 3. Options considered

**(a) Read the full export zip, not only `Connections.csv`. Built.** Commit `1e171ed`, "Import the full LinkedIn data
export and rank by relationship strength", in [`lib/linkedinExport.ts`](../../lib/linkedinExport.ts). It gives
relationship facts the CSV lacks. Cost: more parsing code and a join rule (profile URL first, then a unique name).
Only derived aggregates are kept, never message text ([`lib/linkedinExport.ts:9-10`](../../lib/linkedinExport.ts)).
Decision: adopted.

**(b) Scrape or automate collection from LinkedIn pages. Rejected.** The project's own record of the risk is in
[`experimental/linkedin-signals/README.md`](../../experimental/linkedin-signals/README.md) ("Account risk"): LinkedIn's
User Agreement forbids browser plugins that scrape or copy data from its site, and the account that installs one is at
risk. No scraper was built.

**(c) Browser extension that marks signals while the user browses. Built as an experiment, unpublished.** "Network
Signals" badges posts and profiles from people in your imported network (open to work, hiring, new role, role match).
It reads only what is on screen, keeps derived flags, and sends nothing out. It was tested only on fictional pages and
"Do not publish it" ([`experimental/linkedin-signals/README.md`](../../experimental/linkedin-signals/README.md)).
Sending its signals to the platform (phase 2) was never built. Status: [`experimental/README.md`](../README.md).
Decision: keep as documented prototype only.

**(d) AI tagging of industry from the company name. Not built.** Considered under issue #52, which was closed as not
planned on 2026-12-02: hosted AI is limited to approved accounts on the free Gemini tier, search already infers a
connection's industry from the company name with the local taxonomy ([`lib/searchTaxonomy.ts`](../../lib/searchTaxonomy.ts)),
and using AI-written tags in ranking would mean re-tuning against a benchmark whose blind test sets are already spent.

**(e) User-authored notes and tags inside the app. Not built.** LinkedIn's own note per connection is already imported
from `Notes.csv` ([`lib/linkedinExport.ts:806-825`](../../lib/linkedinExport.ts), capped at 500 characters) and counts in
search through `noteMatches` ([`lib/relationship.ts:112`](../../lib/relationship.ts)). There is no screen to write or
edit notes or tags in the app.

## 4. Outcome

For #28 the delivered enhancement is option (a). Each imported connection gains message counts and dates, invitation
direction, a note, endorsement and recommendation flags, and the owner's context (positions, skills, target
companies). These feed `relationshipSignals` ([`lib/relationship.ts`](../../lib/relationship.ts)):

- a relationship bonus capped at `MAX_RELATIONSHIP_BONUS = 15` ([line 29](../../lib/relationship.ts)); it only reorders
  rows within the same relevance tier;
- display chips such as message count and month, `Also at X`, `Former colleague`, `Target company`, `Endorsed you`,
  `Recommended you`, `Invited you`, `Has note` (lines 229-311);
- a fixed-template `aiSummary` of at most 200 characters, and an owner context of at most 600 characters
  ([lines 38-39](../../lib/relationship.ts)).

External profile data was not added. The export does not contain it, and the only route that could (b, c) carries the
risk above.

## 5. Privacy rules any future enhancement must keep

- The zip is read in the browser; non-whitelisted files are never decompressed
  ([`lib/linkedinExport.ts:6-11`](../../lib/linkedinExport.ts)).
- Message text, subjects, invitation messages and recommendation text are never kept
  ([`lib/linkedinExport.ts:9-10`](../../lib/linkedinExport.ts)).
- To the AI proxy, only these free-text fields go: `relationship` (per candidate, max 200 characters) and `context`
  (per request, max 600). Both are sanitized and dropped when blank
  ([`server/README.md:119-122`](../../server/README.md), table at lines 260-261).
- The extension keeps only a hash of the profile URL, names, title and company; raw URLs, emails, messages and notes are
  discarded ([`experimental/linkedin-signals/README.md`](../../experimental/linkedin-signals/README.md), "What it keeps").
- Tests and benchmarks use only the synthetic people in [`testdata/`](../../testdata/README.md).

## 6. If someone continues this

- Add in-app editing of notes and tags (option e); today only the imported LinkedIn note exists.
- AI industry tagging (option d) was closed as not planned under issue #52 for the reasons in section 3; any later
  attempt would need a stated taxonomy and storage place, and the export has no industry or summary column to fill.
- Ask the client what "profile enhancement" means; issue #28 never said, and the export-based work is the team's reading.
- Decide whether the extension's phase 2 (sending signals to the platform) is worth its account risk; it needs sign-in,
  a new owner-only collection and a rules change.
- Join signals more robustly: a signal row without a profile URL joins by name only when that name maps to exactly one
  connection ([`lib/linkedinExport.ts:612`](../../lib/linkedinExport.ts)), so a signal for a shared name is dropped.
