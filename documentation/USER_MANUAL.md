# Connection Recommender: User Manual

Connection Recommender helps you find **whom in your own LinkedIn network to contact first** for a goal: a role,
a company or an industry. You upload the data export that LinkedIn gives you, type what you need, and the site ranks
the people you already know and explains every match.

- Live site: <https://connectionrecommender.web.app>
- Who this manual is for: anyone using the live site. You do not need any technical knowledge.

> **About the screenshots.** All pictures in this manual were taken on 2026-11-18 from a test copy of the site
> filled with fictional sample people (the names and numbers are not real). In that test copy the AI features were
> switched on; on the live site they may be unavailable for your account (see [Reorder with AI](#reorder-with-ai)
> and [Assistant](#assistant)).

## Contents

1. [Quick start](#quick-start)
2. [Create an account and sign in](#create-an-account-and-sign-in)
3. [Get your LinkedIn data export](#get-your-linkedin-data-export)
4. [Import your connections](#import-your-connections)
5. [Find your way around](#find-your-way-around)
6. [Home](#home)
7. [Search](#search)
8. [Connections](#connections)
9. [Network (optional sharing)](#network-optional-sharing)
10. [Assistant](#assistant)
11. [Profile](#profile)
12. [Command bar (Ctrl+K or Cmd+K)](#command-bar-ctrlk-or-cmdk)
13. [Light and dark themes](#light-and-dark-themes)
14. [Phones and tablets](#phones-and-tablets)
15. [Signing out](#signing-out)
16. [Privacy summary](#privacy-summary)
17. [Troubleshooting and FAQ](#troubleshooting-and-faq)

---

## Quick start

1. Create an account at <https://connectionrecommender.web.app> (email and password, or **Continue with Google**).
2. Ask LinkedIn for a copy of your data and download the `.zip` file it emails you.
3. On the **Search** page, select **Choose export file**, pick the `.zip`, check the summary, and confirm.
4. Type who you are looking for (for example `engineering manager` or `someone at Microsoft`) and select **Search**.
5. Read why each person was suggested, save the people you want to contact, and mark results **Relevant** or
   **Not relevant** to improve the order next time.

---

## Create an account and sign in

![Sign-in page with Email and Password fields, a Forgot password? link, a Sign in button, a Continue with Google button and a Create an account link](images/sign-in.png)

*The sign-in page. New users select "Create an account" at the bottom.*

### Create an account with email and password

1. Open <https://connectionrecommender.web.app>. The **Sign in to Connection Recommender** page opens.
2. Select **Create an account** (under "New here?").
3. On **Create your account**, fill in:
   - **Your name**
   - **Email**
   - **Password** (at least 6 characters; select **Show** to see what you typed)
4. Select **Create account**. You land on the **Home** page.

If the email already has an account, the page says so and offers **Sign in** or **reset your password**.

### Sign up or sign in with Google

1. On the sign-in page or the create-account page, select **Continue with Google**.
2. A Google window opens. Choose your Google account.
3. You land on the **Home** page.

If nothing happens, your browser may have blocked the window: the page then says "Your browser blocked the sign-in
popup." Allow pop-ups for the site and try again.

### Sign in

1. Type your **Email** and **Password**.
2. Select **Sign in**.

If the email or password is wrong, the page says "Incorrect email or password." and shows a **Reset your password**
link.

### Reset a forgotten password

1. On the sign-in page, select **Forgot password?** (next to the Password label).
2. Type your **Email** and select **Send reset link**.
3. The page shows: "If an account exists for *your email*, a reset link has been sent. Check your spam folder if it
   does not arrive."
4. Open the link in the email and choose a new password (at least 6 characters).
   - If the link opens this site's **Reset your password** page, type the new password in **New password** and
     **Confirm password**, then select **Update password**. When you see **Password updated**, select **Sign in**.
   - If the link has expired or was already used, the page shows **Link unavailable**. Select **Send a new link** and
     start again.
5. Select **Back to sign in** at any time to return to the sign-in form.

---

## Get your LinkedIn data export

The site works from the data export that LinkedIn gives you. The site's own help text describes the steps like this:

1. On LinkedIn, open **Settings**, then **Data privacy**, then **"Get a copy of your data"**. Ask for the **full
   archive**.
2. When LinkedIn emails you, download the **.zip** file.
3. Keep the file as it is. You do not need to unzip it: the site reads the `.zip` directly.

The full archive gives the best results, because it includes your message history, invitations, notes,
endorsements, recommendations and your own profile files. A smaller export that only has `Connections.csv` also works,
but then the site has less to go on (no message counts, no "Former colleague" and similar signals).

### Which files the site reads

The `.zip` is opened **in your browser**. The site looks for the 14 files below (in any folder of the archive). Every
other file in the archive is **never opened**; the import summary lists those files as skipped.

| File in your export | What the site keeps |
|---|---|
| `Connections.csv` (required) | Each connection's name, job title, company, email address (only if the export has one), profile link and the date you connected. |
| `messages.csv` | Per connection: how many messages you exchanged, how many you sent and received in one-to-one conversations, and the dates of the first and last message. **Never the message text or subjects.** Conversations with more than 5 other people are ignored. |
| `Invitations.csv` | Who invited whom, and when. Never the invitation message. |
| `Notes.csv` | Your own note about a connection (up to 500 characters). |
| `Endorsement_Received_Info.csv` | How many accepted endorsements a connection gave you. |
| `Recommendations_Received.csv` | Whether a connection wrote you a visible recommendation. Never the recommendation text. |
| `Profile.csv` | Your name, headline and industry. |
| `Positions.csv` | Your own jobs (titles, companies, current or past). |
| `Education.csv` | Your schools. |
| `Skills.csv` | Your skills. |
| `Company Follows.csv` | Companies you follow. |
| `Job Applications.csv`, `Saved Jobs.csv` | Companies and job titles you applied to or saved. |
| `Job Seeker Preferences.csv` | Your target companies and desired job titles. |

The files about you (the last seven rows) form your **profile context**. The site uses it to recognise shared
employers, target companies and similar links between you and your connections.

---

## Import your connections

You import on the **Search** page. You can get there from several places: the **Import** button on Home, the
**Import** button on Connections, **Import a new export** on Profile, or **Import connections** in the command bar.

### Steps

1. Go to **Search**. If you have no saved connections yet, the page shows **Start by adding your LinkedIn export**.
2. Select **Choose export file** and pick your file, or drag the file onto the box that says "Drop your export here, or
   choose a file." The site accepts:
   - the LinkedIn `.zip`,
   - `Connections.csv` on its own,
   - a `.json` file that holds a list of people (see [Other file formats](#other-file-formats)).
3. Wait while the page says **Reading *file name*…** (select **Cancel** to stop).
4. Check the summary on **Check your import**. **Nothing is saved until you confirm.** The summary shows:
   - **File used / Rows**: each file the site read and how many rows it found.
   - **Match coverage** (`.zip` only): for example "Message history matched to *X* of *Y* connections". There is a
     line for messages, invitations, notes, endorsements and recommendations when your archive had that file (the
     messages line only when the site could tell which messages are yours).
   - **Your profile context**: counts only, for example "Found: industry · headline · *N* positions · *N* skills". For a
     CSV, a JSON file or a connections-only archive it says "No profile files in this import (connections only)."
   - Warnings, if any (see [Troubleshooting](#troubleshooting-and-faq)).
   - **N files skipped (not read)**: open it to see the names of the files the site did not open.
   - Two reminders: "Message text is never stored; only counts and dates." and "AI requests include relationship
     facts (message counts, last contact month, shared employers) but never your notes or job applications."
   - **What changes**: how many connections you have saved **Now** and how many come **After** from this file, and
     what is **Kept as they are**: your Relevant / Not relevant votes and saved people, your saved searches and
     profile, and your sharing setting.
5. Confirm with the main button:
   - **Save these *N* connections** (first import), or
   - **Replace my *X* connections with these *N*** (a later import **replaces** everything you saved before).

   You can also select **Choose a different file** or **Cancel** ("Import cancelled. Nothing was saved.").
6. The status line says "Saving *N* connections to your account…" and then "Saved *N* connections to your account."
   (plus "Saved your profile context." when your archive had profile files). You can search right away; you do not
   have to wait for the save.

### Other file formats

- **`Connections.csv`**: the file from LinkedIn's export. The notes block LinkedIn puts at the top is skipped
  automatically.
- **`.json`**: a list (array) of objects, one per person, using the same column names as `Connections.csv`, for
  example `First Name`, `Last Name`, `Company`, `Position`, `URL`, `Email Address`, `Connected On`. Capital letters,
  spaces and punctuation in the names do not matter.

A CSV or JSON import has no profile context and no message history, so results are ranked on the match alone. Such
an import also clears the profile context of an earlier `.zip` import.

---

## Find your way around

Every page you see after signing in has the same layout.

- **Sidebar** (left): **Home**, **Search**, **Connections** (with your number of saved connections), **Network** and
  **Assistant**. Under **Saved searches** you see your saved searches; select one to run it. At the bottom: your name
  (opens **Profile**), a moon or sun button to switch between dark and light mode, and the **Sign out** button.
- **Top strip**: the page title and the **Jump to…** button, which opens the [command bar](#command-bar-ctrlk-or-cmdk)
  (it also shows the shortcut, **Ctrl K** or **⌘ K**).
- **Lists and details side by side**: on Search, Connections and Network, the list is on the left and the details of
  the selected person (or member) are on the right. On narrower screens the details slide in over the list; select
  **Close** (or **Back to list** on a phone) to return.
- **Status messages** appear at the bottom of the page (on Search, at the bottom of the list). They disappear after a
  few seconds; select the **×** (Dismiss message) to close one sooner. When an action can be undone (for example
  deleting a saved search or un-starring a person), the message has an **Undo** button.
- Keyboard users can press Tab at the top of any signed-in page to reach **Skip to content**.

---

## Home

![Home page showing four summary tiles, a Top 10 companies bar list, a Recently connected list and a Worth a catch-up row](images/home.png)

*Home: a summary of your saved network, with the people you connected with most recently and people worth a
catch-up.*

**Home** gives you a summary of the connections saved in your account.

- **Before your first import** it says **Start by adding your LinkedIn export**, repeats the export steps, and has an
  **Import your LinkedIn export** button.
- **After an import** it shows:
  - **Find someone** (opens Search with the search box ready) and **Import** buttons.
  - Tiles: **Connections saved**, **With a job title** (share of connections whose title is known; a blank title or just `-`/`--` counts as missing, as in the Search list and the Connections filter), **Companies**
    (how many different companies, and the top one), and, when your archive had message history, **Messaged in the
    last 12 months**.
  - **Top 10 companies**: where most of your connections work.
  - **Recently connected**: the five people you connected with most recently. Select a person to open their details
    on Connections, or **All connections** for the full list.
  - **Worth a catch-up** (only when your archive had message history): up to five people you have messaged before
    but not in over 180 days, warmest relationship first, each with a short reason and an **Open** button.

---

## Search

![Search page with the query engineering manager, a ranked list of ten results with reasons and stars, and the details of the first result on the right](images/search-results.png)

*Search: ranked results on the left; the selected person's details, reasons and facts on the right.*

Search ranks the people you already know for what you need and explains each match. It runs in your browser on your
own saved connections. When you open Search and you have saved connections, they load automatically ("Loaded *N*
connections from your account.").

### Run a search

1. Type who you are looking for in the box ("Who can help? e.g. engineering manager"). Examples: a role
   (`engineering manager`), a company (`someone at Microsoft`), an industry, or a mix.
2. Select **Search** (or press Enter). While it works, the button says **Searching…**.
3. Up to 10 people appear, best first. Above the list, **Top 10 of *N*** tells you how many people matched in total.
   The status line says, for example, "Found 10 people who could help."

The search box is greyed out until you have imported and confirmed your connections.

### Read the results

Each result shows:

- its rank, the person's **name**, their **title · company**;
- at most one **chip** with the strongest relationship sign, for example `20 msgs · Jul 2026` (number of messages
  and month of the last one), `Former colleague`, `Target company`, `Endorsed you`, `Recommended you`, `Invited you`,
  `Has note`, or `Semantic match` (see [Meaning-based search](#meaning-based-search));
- one line saying why, for example "You have written both ways. You follow Google.";
- a **star** to save the person (see [Save people](#save-people)).

Select a result to see its details:

- **Save**, **Relevant** and **Not relevant** buttons.
- **Why this person**: every reason for the match, for example "Title fits “engineering manager”." and the
  relationship facts.
- **How the order is built** (select to open): the **Relevance tier**, **Relevance score**, **Relationship bonus** and,
  with meaning-based search, **Semantic similarity**. As the page says: "Better matches come first; your relationship
  only changes the order within a relevance tier." In other words, a match in a higher relevance tier always beats a warmer contact, and
  within the same tier the people you know better can come first (recent and two-way messages, a shared current or
  former employer, a company on your target list, endorsements, recommendations, an invitation they sent you).
- **Facts**: messages (with one-to-one sent and received), last contact, first contact, date connected, endorsements,
  recommendations and invitations, when known.
- **Your note**, if you wrote one on LinkedIn.
- **Members who also know *name***, only if you share on the Network page (see
  [Network](#network-optional-sharing)), with a **Show in Network** button.

### Title matches only

Tick **Title matches only** (above the results) when you only want people whose **job title** matches the role you
typed. It only has an effect when your search names a role. If nothing is left, the page says "No results. Turn off
“Title matches only” to include people without title matches."

### People without a job title

LinkedIn's export has no job title for some connections, so a search for a role cannot match them. After a search
that names a role, or that finds fewer than 10 people, a folded section below the results says **No job title in your
export (*N*)** when some of these people are not already in the results: "These connections can't match a title
search because LinkedIn's export has no job title for them. Check them by name or company."

- Open it to see up to 50 of them, by name, with their company (or "No company") and an **Open** button that shows
  the person on the Connections page.
- With more than 50, select **+*M* more — see all in Connections** to open Connections with the **Missing job title**
  filter on.
- These people are never part of the ranked results, the result count or what is sent to the AI.

### Meaning-based search

**Meaning-based search** "also finds titles that mean the same in other words", as the site puts it: people whose
job title fits what you typed even when the keywords differ. It is **off by default**.

1. Turn on the **Meaning-based search** switch under the search box. Select **What is this?** to read the details.
2. **The first time only**, your browser downloads about **23 MB** (a language model from Hugging Face) plus about
   **6 MB** (the program that runs it, from jsDelivr). The status next to the switch shows "Downloading once, 23 MB…"
   with a percentage, then "Reading titles… *x*/*y*", then **Ready · on device**.
3. Search as usual. People found only by meaning get a `Semantic match` chip, and a bar above the list says
   "+*N* found by meaning: *name*". Select **Show** to jump to that person.

Good to know:

- The model runs **in your browser**. Your connections never leave your browser for this feature.
- The downloads are kept by your browser, so later visits start faster. Your connections' titles are read again
  after each page reload. In the team's test (2026-10-27) the first use took about 17.5 seconds for 1,450
  connections; later searches took well under a second.
- Your choice is remembered in this browser. Turn the switch off to go back to keyword search.
- If something fails, the status says **Failed · using keywords** and Search keeps working with keywords. See
  [Troubleshooting](#troubleshooting-and-faq).

### Reorder with AI

**Reorder with AI** asks an AI model (Google Gemini) to pick and reorder the best people for your search.

1. Run a search first.
2. Select **Reorder with AI**. The button says **Asking AI…** while it waits.
3. The list shows up to 10 people in the AI's order, each with the AI's reason added to their reasons.
   The status line says "Reordered with AI." and **How the order is built** says "Reordered by AI".

How it works and its limits:

- The AI only chooses among the **top 50** people of the local ranking. It cannot bring in anyone else.
- It always starts from the keyword ranking, even when Meaning-based search is on, so it never sees people that only
  meaning-based search found.
- Your Relevant / Not relevant votes still win over the AI's order.
- What is sent to the AI is listed in the [Privacy summary](#what-may-be-sent-to-the-ai).

**When it is unavailable.** On the live site, AI features run on Google's free Gemini tier and are currently turned
on only for accounts the project team has approved. For other accounts the button is greyed out and a note above the
results explains why, for example "AI features aren't available for this account right now." Other messages you may
see: "AI features (Reorder with AI and the AI assistant) are switched off right now.", "AI features (Reorder with AI
and the AI assistant) are unavailable: the AI proxy can't be reached right now. Reload the page to try again." and
"AI features aren't available in your region." While the site checks, the note says "Checking whether AI features are
available…". Everything else on the site works without AI.

When AI is available, a note above the results explains what is sent to Google (see
[Privacy summary](#what-may-be-sent-to-the-ai)). If the AI cannot answer, an error message appears and your current
results stay as they were.

### Relevant and Not relevant

Your votes teach the site which people fit a search.

1. Select a result. **Relevant** and **Not relevant** buttons appear on the row (on narrow screens) and in the
   details.
2. Select **Relevant** to move the person up, or **Not relevant** to move them down.
   - People you marked relevant come first, with the note "Moved up: you marked this relevant for this search."
   - People you marked not relevant leave the top list and go to a folded section, **Marked irrelevant (*N*)**, below
     the results. Open it to see them. Their vote buttons still work there.
3. Votes are remembered in your account **for that search text** (capital letters and extra spaces do not matter)
   and are applied every time you run the same search again, also after a new import. The status line says, for
   example, "Your feedback moved *N* up and *N* down."

A vote cannot be deleted, but you can switch it: choose the other button. When you switch a vote, the status message
has an **Undo** button.

### Save a search

1. Type a search.
2. Select the **bookmark** button next to **Search** ("Save this search").
3. Give it a **Title for this search** (up to 80 characters; it starts as your search text) and select **Save
   search** (or **Cancel**).

Saved searches also remember whether **Title matches only** was on. You find them:

- in the sidebar under **Saved searches** (select one to run it),
- on the **Saved searches** tab of the Search page (**Run** runs it; the **×** deletes it, with **Undo**),
- in the command bar.

You can keep up to 50 saved searches. A search longer than 500 characters cannot be saved.

### Save people

Select the **star** on a result (or **Save** in the details) to keep that person on the **Saved people** tab of the
Search page. They stay there across searches and visits. On that tab, **Open** shows the person's details and the
filled star removes them. The status message has an **Undo** button. You can also save people from the details on
the Connections page.

### Keyboard shortcuts on Search

These work when you are not typing in a box. The list of keys is shown under the results on larger screens.

| Key | Action |
|---|---|
| `/` | Jump to the search box |
| `J` / `K` | Move to the next / previous result |
| `S` | Save or unsave the selected person (star) |
| `R` | Mark the selected person **Relevant** |
| `X` | Mark the selected person **Not relevant** |

In the tabs (Results, Saved people, Saved searches) the arrow keys, Home and End move between tabs.

### Import a new export or clear the page

Under the results:

- **Import a new export** opens the import steps (see [Import your connections](#import-your-connections)).
- **Clear loaded data** empties the Search page in this browser tab. Your connections **stay saved in your account**;
  use **Use in Search** on the Connections page (or open Search again later) to load them back.

---

## Connections

![Connections page with a filter box, a sort menu, a sharing status line, a table of connections and the selected person's details on the right](images/connections.png)

*Connections: every saved connection in a table you can filter and sort; details on the right.*

**Connections** lists every connection saved in your account.

- **Header**: the number of connections, **Use in Search** (loads your saved connections into Search), **Import**, and
  **Refresh**.
- **Filter**: type in "Filter by name, title, company or email".
- **Missing job title (*N*)**: tick it to list only the connections without a job title in your export. It works
  together with the filter box. The page address then ends in `?filter=no-title`, so you can bookmark it; untick it
  to see everyone again.
- **Sort** menu: **Default order**, **Warmest first**, **Most in common**, **Name A–Z**, **Last contact**, **Most
  messages**. You can also sort by selecting the **Name**, **Messages**, **Last contact** or **In common** column
  headings.
  - **Warmest first** puts the people you know best first, using messages, shared employers and other relationship
    facts.
  - **Most in common** is only available while you share on the Network page. It sorts by how many sharing members
    also know the person.
- **Table** columns: **Name**, **Title**, **Company**, **Messages**, **Last contact**, **In common**. A dash (—) means
  the export had no data for it. On phones the table becomes a list of cards.
- **Sharing line**: tells you whether you share on the Network page, with **Open Network** or **Manage sharing**.
- **Pages**: choose **Rows per page** (25, 50 or 100) and use **Previous** and **Next**.

Select a person to see their details:

- **Save** (adds them to Saved people on the Search page) and **Find people like this** (runs a search for their job
  title, or their company when there is no title).
- **Relationship**: plain-language facts, for example "You follow PitchBook."
- **Facts** and **Your note**, as on Search.
- **Members who also know *name*** and **Show in Network**, while you share.

---

## Network (optional sharing)

![Network page with sharing turned on, counts of members and people in common, a graph with You in the centre, members as squares and shared people as circles, and a side list of members](images/network.png)

*Network: once you share, see which other members know the same people you do.*

The **Network** page lets you see which **other members of the site** know the same people you know, so you can ask
them for an introduction. Sharing is **optional and off** until you turn it on, and you can stop at any time. Until
you share, this page shows nothing about other members, and they see nothing about you.

### What is shared and what is never shared

The page lists this before you start:

| Shared, and what members see | Never shared |
|---|---|
| A one-way hash (a scrambled code) of each connection's LinkedIn profile link, never the link itself. | Names, titles, companies, emails, notes or messages of your connections. |
| Your display name. | Your email address. |
| A member who already has one of your connections sees that you know that person too. Nothing about your other connections. | Connections without a profile link (they are skipped). |

**Known limitation** (as the page states it): "a member who already knows someone's profile link can check whether
other members have that person." Up to 5,000 connections are shared.

To see exactly what is stored, open **What the database stores**. It shows the real stored record for up to three
shared people: only a hash, member ids and an update time. The names you see next to them come from your own saved
connections.

### Start sharing

1. Import your connections first (the button is greyed out until you have saved connections).
2. Go to **Network**. The status says **Sharing is off**.
3. Read what is and is never shared, then select **Share my connections**.
4. The status changes to **Sharing is on**, with "*N* of *M* shared".

When you later import a new export, what you share is updated automatically. **Re-sync now** updates it by hand and
shows how many entries were **Added**, **Removed** and **Kept**. **What members see** opens the sharing details again.

### Read the graph

- Counts: how many **members** share people with you, how many **people in common**, and how many people **no other
  member knows**.
- **Graph** tab: **You** in the centre, **members as squares**, **shared people as circles**. The graph draws at most
  28 shared people; the **List** tab has all of them. Use **Zoom in**, **Zoom out** and **Reset zoom**.
- Select a **member** to see "You both know *N* people", the list **People you both know**, and a suggestion to ask
  that member for an introduction before you reach out.
- Select a **person** to see which members also know them.
- If nobody shares with you yet, the page says "No other members share connections with you yet."

Members see the display name that was saved **when you started sharing**. If you change your name on Profile later,
stop sharing and share again to show the new name.

### Stop sharing

1. Select **Stop sharing…**.
2. Read the warning **Stop sharing?** ("This will remove your *N* shared entries, and other members will no longer
   see that you know anyone. You can share again later.").
3. Select **Stop sharing** to confirm, or **Keep sharing** to go back.

The status message says "Sharing stopped. Your shared entries were removed."

---

## Assistant

![Assistant page with a New conversation button, four example questions with pencil buttons, an Ask box and a note explaining what is sent to Google](images/assistant.png)

*Assistant: ask questions about your network in plain words (shown here with AI available).*

The **Assistant** answers questions about your network in plain words, for example "Who works on machine learning or
data science?". Answers name real people from your saved connections.

### Ask a question

1. Go to **Assistant** (or type a question in the command bar and choose **Ask the assistant "…"**).
2. Select one of the example questions to ask it, or the **pencil** next to it to edit it first. Or type in the box at
   the bottom and select **Ask**.
3. While it works, the page says "Looking through your connections…". Select **Stop** to cancel; you can then edit
   your question and ask again.
4. The answer lists up to 10 people with a reason each. Select **Open** to see a person on the Connections page.

Conversations:

- **New conversation** starts a fresh one. Earlier conversations are listed on the left (on narrow screens under
  **Conversations**).
- "Conversations are kept for this visit only." Reloading the page or signing out clears them.

### What is sent to the AI

To answer, the site first picks up to 50 of your connections that best match the words of your question (on your own
device), then sends them to the project's AI service, which passes Google's Gemini model your question, the earlier
turns of the conversation (up to 8), those people's names, titles and companies, a short summary of how you know each
one, and a short summary of your own profile. **Message text and notes are never sent.** The page shows this notice under the
box (on phones under **What is sent?**). The full list is in the [Privacy summary](#what-may-be-sent-to-the-ai).

### When the Assistant is unavailable

On the live site AI is currently turned on only for accounts the project team has approved (see
[Reorder with AI](#reorder-with-ai)). Otherwise the page shows **Assistant unavailable** with the reason, the line
"Search, Connections and Network work without AI." and a **Go to Search** button. If you have no saved connections,
it shows **Add your connections first** with an **Import your LinkedIn export** button.

---

## Profile

Open **Profile** by selecting your name at the bottom of the sidebar (or **Profile** at the top right on a phone).

**Your details** (select **Save changes** to save, **Cancel** to undo your edits; the page stays open and shows
"Saved at *time*"):

- **Display name** (required), **Job title**, **Pronouns**
- **Email**: read-only. "Used to sign in. Never shown to members."
- **Date of birth** (today or earlier), **Gender** (Male, Female, Non-binary, Other, Prefer not to say)
- **Profile picture URL** (a web address of a picture; it replaces your initials in the sidebar)
- **About you** (optional, up to 500 characters; "Only you see this for now.")

The other panels:

- **Account**:
  - **Sign-in method**: **Email and password**, **Google**, or both.
  - **Email**: **Verified** or **Not verified**. An email-and-password account that is not verified has **Send
    verification email** ("Verification email sent to *address*.").
  - **Member since** (the date you created the account) and **Last sign-in** (date and time).
  - **Password**: **Email me a password reset link** for an email-and-password account ("We sent a password reset
    link to *address*."; then follow [Reset a forgotten password](#reset-a-forgotten-password)). An account that
    signs in only with Google shows "You sign in with Google, so your password is managed by your Google account."
  - After an email is sent, its button stays greyed out until you leave the page. The site has no option to delete
    the account.
- **Your data**: how many connections are saved, and **Import a new export** (or **Import your connections**).
- **Network sharing**: whether sharing is **On** or **Off**, and **Open Network**.
- **Appearance**: **System**, **Light** or **Dark** (see [themes](#light-and-dark-themes)).
- **Sign out**.

---

## Command bar (Ctrl+K or Cmd+K)

![Command bar open over the Home page, with the text eng typed and matching People, Saved searches and Search for groups listed](images/command-bar.png)

*The command bar: type to find a page, a person, a saved search or an action.*

The command bar is the fastest way to move around.

1. Press **Ctrl+K** (Windows, Linux) or **Cmd+K** (Mac), or select **Jump to…** in the top strip (the magnifying-glass
   button on a phone).
2. Start typing. The list shows:
   - **Go to**: Home, Search, Connections, Network, Assistant, Profile.
   - **People**: up to 6 of your connections whose name matches; choosing one opens their details on Connections.
   - **Saved searches**: choosing one runs it on Search.
   - **Actions**: **Import connections**; **Turn meaning-based search on** / **off** (only while you are on Search);
     **Theme: light**, **Theme: dark**, **Theme: system**; **Sign out**.
   - **Search for**: **Search for "*your text*"** runs a search; **Ask the assistant "*your text*"** sends it to the
     Assistant (only shown when AI is available for your account).
3. Use **↑** and **↓** to move, **Enter** to run, and **Esc** (or **Close**) to close.

---

## Light and dark themes

The site matches your device's light or dark setting until you choose otherwise. To choose:

- select the **moon** or **sun** button at the bottom of the sidebar ("Switch to dark mode" / "Switch to light mode"),
- or use **Appearance** on Profile (**System**, **Light**, **Dark**),
- or choose **Theme: light**, **Theme: dark** or **Theme: system** in the command bar.

Your choice is remembered in this browser.

---

## Phones and tablets

The site adapts to the screen size.

![Search page on a tablet-sized screen: the sidebar is reduced to a narrow column of icons on the left](images/tablet-icon-rail.png)

*On tablets the sidebar becomes an icon rail.*

- **Tablets and narrow windows**: the sidebar shrinks to a column of **icons** (hover or focus an icon to see its
  name). The theme and **Sign out** buttons stay at the bottom of the rail. The saved-search list is not in the rail:
  use the **Saved searches** tab on Search or the command bar. Person details slide in over the list; select
  **Close**, press **Esc** or use your browser's Back button to return.

![Search page on a phone: the search box, a Refine button, Results, Saved people and Saved searches tabs, a list of results, and a tab bar at the bottom](images/phone-search.png)

*On phones the pages are reached from the tab bar at the bottom.*

- **Phones**: a **tab bar** at the bottom has **Home**, **Search**, **Connections**, **Network** and **Assistant**.
  **Profile** is at the top right, next to the magnifying-glass button that opens the command bar.
  - On Search, select **Refine** to show **Meaning-based search**, **Title matches only** and **Reorder with AI**
    (select **Hide options** to hide them again).
  - Selecting a person opens a full-screen view; select **Back to list** to return.
  - Connections shows a list of cards instead of a table.
  - The keyboard-shortcut hints are hidden on phones.

---

## Signing out

Sign out in any of these ways:

- the **Sign out** button at the bottom of the sidebar (or the icon rail),
- **Sign out** on the Profile page (this is the way on a phone),
- **Sign out** in the command bar.

Signing out clears the working copy of your connections that this browser tab kept, your search results for the
visit, and your Assistant conversations. Everything saved in your account (connections, saved searches, saved people,
votes, profile and sharing setting) stays and is there when you sign in again.

---

## Privacy summary

### What stays in your browser

- **Your export file.** It is read in your browser. Files that are not on the [read list](#which-files-the-site-reads)
  are never opened.
- **Message text, message subjects, invitation messages and recommendation text.** They are never kept; only counts
  and dates are.
- **Meaning-based search.** The model is downloaded to your browser and runs there; your connections never leave your
  browser for this feature.
- **Assistant conversations** (kept only for the current visit) and your search results for the visit.
- **Your theme and the Meaning-based search on/off choice**, remembered in this browser.

### What is stored in your account

These are saved in the site's database (Google Firebase). The database's access rules allow only your own signed-in
account to read them:

- **Your connections**: name, title, company, email address (if your export had one), profile link, date connected,
  message counts and first/last message dates, invitation direction and date, your note (up to 500 characters),
  endorsement count, and whether they recommended you. A new import replaces them.
- **Your profile context** from the `.zip`: your name, headline, industry, jobs, schools, skills, followed companies,
  target companies and titles, and the companies and titles you applied to or saved.
- **Your Profile page details**, **saved searches**, **saved people** (name, title, company, profile link) and your
  **Relevant / Not relevant votes** (with the search text).
- Each vote is also added to a feedback log together with your account id, the search text and a coded identifier of
  the person (not their name). The website itself cannot read that log back.
- **Only if you share on Network**: one-way hashes of your connections' profile links, linked to your account id, and
  your display name. See [Network](#network-optional-sharing). **Stop sharing** removes your entries.

The site has no button to delete your account or all your saved data. [placeholder: how a user asks the team to
delete their account and data]

### What may be sent to the AI

Only when you use **Reorder with AI** or the **Assistant**, and only when AI is available for your account. As the
site's own notice says, "AI features use Google's free Gemini tier, so Google may use what is sent to improve its
products". What is sent:

- your search text or question (and, in the Assistant, the earlier turns of the conversation, up to 8);
- for up to 50 people considered: name, title and company. (Your browser also sends each person's profile link, email
  address and connection date to the project's AI service, but the service does not pass them on to Gemini. The
  site's notice lists profile links and email addresses anyway, to be on the safe side.)
- for each of them, a short summary of how you know them: roughly how many messages (1-2, 3-9 or 10+), the month of
  your last contact, whether you have written both ways, a shared current or former employer, whether their company
  is on your target list, and whether they endorsed you, recommended you or invited you;
- a short summary of your own profile: headline, industry, current title and company, desired titles, target
  companies and up to 10 skills.

**Never sent**: message text, your notes, your name, your schools, the companies you follow, and the jobs you applied
to or saved.

---

## Troubleshooting and FAQ

### Importing

**"No Connections.csv found in this .zip."**
The archive does not contain `Connections.csv`. Upload the archive from LinkedIn's "Get a copy of your data", or the
`Connections.csv` file itself.

**"This file is not a .zip archive."**
The file is not a real `.zip` (for example it was renamed). Upload the `.zip` LinkedIn sent you, or `Connections.csv`.

**"Could not read this .zip archive. It may be damaged or use an unsupported format…"**
Download the export from LinkedIn again and retry.

**"Unsupported file type. Please upload a .zip, .csv or .json file."**
Only those three file types are accepted.

**"No rows found in file." or "JSON must be an array of objects."**
The file has no people in it, or a `.json` file is not a list of objects. See
[Other file formats](#other-file-formats).

**Warning: "Could not tell which messages are yours; message history was not used"**
The site could not work out which side of the conversations in `messages.csv` is you. Everything else is imported;
only message counts and dates are missing. Importing the full archive (which includes `Profile.csv`) gives the site
more to go on.

**Warning: "Connections.csv has no connections in it." or "Found more than one … ; used …"**
The first means the file is empty. The second means the archive had two copies of a file; the site used the one
named in the message.

**I selected "Clear loaded data". Are my connections gone?**
No. Clearing only empties the Search page in this tab. Your connections stay in your account; open **Connections** and
select **Use in Search**.

### Searching

**The search box and the Search button are greyed out.**
Import and confirm your connections first (see [Import your connections](#import-your-connections)).

**"No results."**
Try fewer or broader words, such as a role or a company. If **Title matches only** is on, turn it off.

**Meaning-based search shows "Failed · using keywords".**
Search keeps working with keywords. The next **Search** tries once more with a fresh start. If it fails again, turn
the switch off and on. The download comes from Hugging Face and jsDelivr, so it cannot finish on a network that
blocks those sites. Select **What is this?** to see the error.

**I can't save a search.**
Type a search first. You can keep up to 50 saved searches ("Delete one to save another"), and a search longer than
500 characters cannot be saved.

### AI features

**"Reorder with AI" is greyed out, or the Assistant says "Assistant unavailable".**
AI is not available for your account right now; the message says why (see [Reorder with AI](#reorder-with-ai)).
Search, Connections and Network work without AI. [placeholder: how to ask the team for AI access]

**The AI returned an error.**
Your current results stay as they were. In the Assistant, your question is put back in the box so you can try again.
"Could not reach the assistant. Check your connection and try again." means the request did not get through.

### Accounts

**"Your browser blocked the sign-in popup." or "Sign-in was cancelled."**
Allow pop-ups for the site and select **Continue with Google** again.

**"Incorrect email or password." or "Too many attempts. Try again later."**
Check what you typed, or use **Reset your password**.

**The reset link says it expired or was already used.**
Select **Send a new link** (or **Forgot password?** on the sign-in page) and use the newest email.

**"Could not confirm the save. Check your connection and try again." (Profile)**
Your profile changes may not be saved. Check your internet connection and select **Save changes** again.

### Network

**"Share my connections" is greyed out.**
Import your connections first.

**Some of my connections are not shared.**
Connections without a LinkedIn profile link are skipped, and at most 5,000 connections are shared.

**"Most in common" is greyed out on Connections.**
It only works while you share on the Network page.

**Members still see my old name.**
Members see the name saved when you started sharing. Stop sharing and share again to show your new name.

### Other questions

**My Assistant conversations disappeared.**
Conversations are kept for the current visit only. Reloading the page or signing out clears them.

**Does the site read my LinkedIn messages?**
It reads `messages.csv` in your browser only to count messages and find dates per connection. The message text is
never kept, stored or sent anywhere.

**Can other members see my connections?**
Only if you turn on sharing on the Network page, and then only as described in
[What is shared and what is never shared](#what-is-shared-and-what-is-never-shared).
