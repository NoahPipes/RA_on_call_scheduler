# Pilot checklist (spec section 10.5)

## Quick version: you plus a few RAs, the rest fake

This tests the whole RA experience (sign-in, the calendar on a phone, submitting, the published schedule) with only a few real people, without waiting for all 16.

1. **Roster:** add each real tester (name, email). Add yourself as an RA too, with your RA email.
2. **Terms → New term:** choose *Start from an academic calendar* (or enter dates), then Create.
3. **Members tab → "Pilot: a few real RAs, the rest fake":** set *Total RAs* to the real headcount (e.g. 16) and press **Fill with N fake RAs**. Do this **before** testers fill in their forms: the number of picks each RA is asked for depends on the total.
4. **Settings:** set the status to **Collecting** and Save.
5. **Sign-in without email:** on the **Roster** page press **Sign-in code** on a tester's row (or **Make codes for everyone**) and give them the code or the link (text, GroupMe, or the printed sheet). They open the sign-in page, choose *I have an access code instead*, and type their email + code, or just open the link and tap Sign in. Emails still work too.
6. Testers fill in and submit their preferences. They can tap **Send feedback** at the bottom of any page; you read it under **Feedback** in the top bar.
7. When they are done: status **Generating**, then **Generate**, open **Results → What each RA got**, **Publish**, and have testers look at **My schedule**.
8. **Clean up:** on the Members tab press **Remove all fake RAs**, or delete the term (that also deletes its fake RAs).

Fake RAs can never sign in and never receive email.

---

## Full pilot (spec section 10.5)

Run one practice term with **3–4 RA volunteers** on their real phones and real
university email addresses before the real term.

## Before
- [ ] Deployed and working (`DEPLOY.md` step 5).
- [ ] Try the **Simulator** page (quick report with your real RA count and
      date range), then **Create sandbox term** → Generate → Results, so you
      know what the admin flow looks like. Delete the sandbox afterwards.
- [ ] Add the volunteers on **Roster**.
- [ ] **Terms → New term**, e.g. "Pilot", 2–3 weeks, deadline in a few days.
      Settings: keep the defaults or lower the blackout range for a short
      term (e.g. 2–5). Status → **Collecting**.
- [ ] **Export → Send invites.**

## During
- [ ] Did every code email arrive within a minute or two? Any in junk or
      quarantine? (University filters are the most likely problem; if codes
      are blocked, ask campus IT to allow your sending domain.)
- [ ] Could everyone mark days with one thumb? Was anything confusing about
      top pick / backup / blackout, or the counters?
- [ ] **Submissions** tab: does the heatmap match what people told you?
- [ ] **Comments** tab: after you generate, the AI scores each comment against each schedule. Read a few of its one-line reasons: do they match what the RA asked for? (No approval step.)

## After the deadline
- [ ] Settings → status **Generating** (locks edits).
- [ ] **Generate** with the default 30 s budget on your phone *and* laptop.
      Note how many schedules each finds.
- [ ] **Results**: open #1, compare with #2, try a manual edit, then
      **Publish** and **Export → Announce published schedule**.
- [ ] Ask the volunteers: does the schedule look fair? Did they get the
      nights they wanted? Did the calendar (.ics) import work on their phones?

## Write down
- Anything that confused people → tell Claude, and it can adjust wording or flow.
- Whether 30 seconds was enough on a phone (the Advanced panel can change it).
