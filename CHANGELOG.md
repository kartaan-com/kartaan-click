# What changed, and when

Newest first. Every released version has an entry here — the repository refuses a
change whose version is not listed.

## 1.8.22 — 24 December 2026

**A stopped print is not the end.** When a print stops on a fault, Dispatch reloads the portal page and tries once more by itself 5 minutes later. The stop says plainly what to do (press **Print now**, or print by hand from the portal), a stop box on the Printing tab and a mark on the toolbar button stay until a print works, and your AI can read the stop from the status. **Meesho's "Temporary Issue with Label Generation" box** is passed with its **Got it**: the labels Meesho made are printed and the rest wait for the next print. **A tidier Printing tab**: the same lines in every box, the cutoff time in words under it, saved times on their own row, and the Mark RTD warning behind an ⓘ. The "remind me before the cutoff" notice is gone; a cutoff still decides what prints.

## 1.8.21 — 23 December 2026

**Due within, per portal.** On the Accepting tab, Meesho and Flipkart each have their own "Accept orders due within N day(s)"; a number saved before carries over to both. **When Mark RTD is pressed.** The Flipkart box on the Printing tab has a choice: after you confirm you got the labels (as before, the default) or straight after printing, with a warning that a jammed or missed print still gets marked. **A cutoff that cannot be misread.** Beside every cutoff box the time is written out (for example "= 14:00, in the afternoon"), and a time from 00:00 to 05:59 is asked about before it is saved. Your AI app can read and set all three through MCP (dispatch_settings, and at_night on dispatch_set_cutoff). Dispatch now brings its own tools to Kartaan Bridge 0.1.7 under dispatch_ names; the old click_ names still work.

## 1.8.23 — 24 December 2026

**Pop-ups.** Every Dispatch pop-up starts with "KD" (then the business name once the seller can set one), and the platform starts the message. One print-time pop-up (Print now / Wait) and one "did you get them?" pop-up (Open Dispatch) per business for all its platforms; Yes and No are answered on the Printing tab, in straight columns. **Printing tab boxes.** Meesho, Flipkart and Amazon are the same height and line up, each with just **Print now**; the two "Test:" buttons are gone. **Business name.** The Printing card has a Business name box and Save (up to 40 letters, also set by MCP); the pop-ups of that Chrome profile say "KD · name".

**Amazon labels.** At an Amazon print time Dispatch reads every page of Easy Ship > Unshipped, books the pickup of every order that must ship by the cutoff (late ones first, at the earliest slot), fetches the labels Amazon makes, and prints them through the Label Cropper as for Meesho and Flipkart, then asks "did you get N?". Three new Amazon settings in the Amazon box on the Printing tab: the lowest weight in grams, the saved package name (empty = keep what Amazon shows), and **Due within** (default 1 day): labels are made only for orders whose ship-by date is within that many days, and the later ones are left and named. Your AI app reads and sets all three through MCP (dispatch_amazon_settings). Amazon's slot list is read as it now shows on the page (no "Get handover slots" button), and a page with several order groups stops with plain words. Every order left out is named with the reason; Self Ship orders are left alone. An order is never booked twice: if the print fails, its labels are fetched again from Amazon at the next print. If Amazon is signed out, Dispatch tries once to sign in with what Chrome has saved. A print that has not ended 30 minutes after it started is given up, the run list says why, and the next prints and check-ins go on. The old "cannot fetch Amazon labels yet" line is gone.

## 1.8.18 — 22 December 2026

**Let my AI run Dispatch** now stays on until you press **Stop**: no more turning off after 60 minutes, and a Kartaan Bridge update, restart or close no longer turns it off. Dispatch stays connected to the Bridge by itself, and connects again within a minute when the connection drops. Before a print, and before a check-in round, Dispatch asks the Bridge whose turn it is, so only one run works on your seller pages at a time; a print goes first and a check-in round gives way to it. Without the Bridge, Dispatch keeps its own rules as before. Each Chrome profile tells the Bridge which profile it is, and Dispatch tells the Bridge its print times. When the Flipkart page is hidden at print time, Dispatch brings it to the front and tries again, 3 times over 10 minutes. The Amazon "cannot fetch labels yet" line is said once when the print times are set, not every day.

## 1.8.15 — 21 December 2026

A print that waits for your answer no longer holds back the next print. At the next print time Dispatch prints anyway, closes the old pop-up and shows one pop-up for both prints: **Yes, got them all** answers both, **No, open the panel** opens the panel, where each print has its own Yes and No. You can still answer each print later on the panel or through your AI app. An order that is in both prints counts only for the newest one.

## 1.8.14 — 16 December 2026

When Meesho has nothing to ship, Dispatch now says "Nothing to print". Until now it waited, loaded the page again and then said that something went wrong. It says so only when Meesho's Ready to Ship tab shows (0) for 10 seconds, and again after the page was loaded once more; anything else is still told as a fault.

## 1.8.13 — 16 December 2026

You can answer "did you get your labels?" on the Dispatch panel too, not only on the pop-up. While a print waits for your answer, it is at the top of the Printing tab with **Yes, got them** and **No**; the Yes there does what the pop-up's Yes does, Mark RTD on Flipkart included. Answered in one place, it goes from the other. The question now says what No means, the waiting pop-up says that it prints by itself, and a question left open for more than an hour no longer holds back an update of Dispatch. Your AI app can read the open questions and hand on your answer through MCP, as soon as the Kartaan Bridge offers it.

## 1.8.12 — 15 December 2026

A print and a check-in never work at the same time. A print that waits for you to leave the computer keeps its place and prints by itself when the computer is quiet; until now it could stop waiting after a minute and ask "Print now?" as if the computer had been off. No check-in round, and no accepting after one, starts while a print runs, waits for you to leave the computer, or is due within 10 minutes: the round runs after the print. A print that comes during a round waits for the portal it is on, not for the whole round, and for an accept run until it is finished. After 10 minutes of waiting, that run is told to stop, gets time to end the order it is on, its window is closed, and the print goes. Two print times close together run one after the other. The Status card, and `click_status` over MCP, say which one is waiting. The Order record line says in plain words why Google refused (too much asked at once, a fault at Google, or lines it did not accept, often because the sheet has no empty rows left). Orders that could not be written are dropped after 7 days; Dispatch now says so once on day 5.

## 1.8.11 — 14 December 2026

Every order Dispatch prints is written to your order record, also when no one is signed in on the Label Cropper page: press **Allow** once on the Printing tab. When Dispatch accepted it on Meesho, when its label went to paper (once you say you got it), and when Mark RTD was pressed are written too. Orders that could not be written wait on your computer and are sent again by themselves; the Printing tab says how many wait and why. A print never waits for this. New permission: `identity`, to ask Chrome for the Google pass; the browser needs one reload of the extension for it.

Meesho printing no longer stops when Meesho's label count differs from the orders ticked: Dispatch reads which orders came, prints what was not printed before, asks twice more for a label that did not come and names what is still missing. Labels left waiting in Meesho's "Labels generated" box are taken. The Ready to Ship list is scrolled to its end, so orders further down are not missed. Dispatch keeps its own list of Meesho order numbers (accepted, label made, printed), and names orders that were shipped or cancelled, or that Accept was pressed on but that never arrived. If you download a Meesho label file yourself, it asks whether you printed them. Accepting waits for Meesho's answer before the page is loaded again. An order with two parcels is counted as two labels for one order.

Flipkart labels now print by themselves, the way Meesho's do. Keep a Flipkart seller tab open and signed in: at a print time (or on **Print now**) Dispatch opens To Pack → Pending Label, ticks all orders due by your cutoff and presses **Print Labels** once for all of them, sends the label files through the Label Cropper and prints them. It presses **Mark RTD** only after you answer **Yes** to "did you get them?" (never on No, never for an order already waiting on Pending RTD before the run), and it saves the ready file in Downloads → Kartaan Dispatch Labels, with the date and time in its name, so a jam can be reprinted. **Test: print one order** is on the Flipkart card too. The old Flipkart label test button is gone. If the Label Cropper fails after Flipkart has made the labels, Dispatch keeps them for 2 days and prints them with the next print.

The AI switch no longer turns itself off because the computer slept, and stays on through a reload of Dispatch or a Chrome restart. Meesho labels are now taken for all due orders in one download; a label Dispatch made but never printed is fetched again, one made by hand is left and counted. Before a Meesho or Flipkart print run, Dispatch now accepts the waiting orders first (same rules as accepting on its own), so they are printed in that run.

## 1.8.9 — 9 December 2026

New card on the Tools tab, "Use Dispatch from your AI". It is off until you press "Let my AI run Dispatch". Then an AI app on the same computer can, through the Kartaan Bridge, read Dispatch's status and what it did, set a cutoff, print a platform's labels, and do one check-in round. Anything that works on a seller page waits until the computer has been left alone for 3 minutes. It turns itself off after 60 minutes with no request. The first time, the browser asks for one new permission and you press reload on this extension once.

## 1.8.7 — 9 December 2026

Check-ins are now set on the Dispatch panel, Check-ins tab, and the old Settings page is gone. The three lists on the panel (check-in rounds, accepted orders, print runs) are tables. Your saved choices are kept.

## 1.8.6 — 8 December 2026

Accepting orders is now set on the Dispatch panel, Accepting tab: the switch, portals, SKUs, due days, limits and the list of what it accepted. It has left the Settings page. Your saved choices are kept.

## 1.8.5 — 8 December 2026

The Dispatch panel now carries its own Kartaan fonts, and its buttons match the latest Kartaan ERP ones.

## 1.8.4 — 8 December 2026

The Dispatch panel has five tabs: Today, Printing, Accepting, Check-ins and Tools. On Printing, each platform shows its cutoff with how many minutes before it to remind you, set right there; the Cutoff reminders card has left the Settings page.

## 1.8.3 — 8 December 2026

Pressing the Dispatch icon now opens the panel straight away (the little pop-up is gone). Copy product details moved to the right-click menu on Amazon.in, Meesho and Flipkart product pages. New permissions: `contextMenus`, for that menu line, and `clipboardWrite`, to put the details on your clipboard.

## 1.8.2 — 8 December 2026

Kartaan Click is now called Kartaan Dispatch, with a new icon: the Kartaan K and a small truck. Your settings stay as they are; labels now save into Downloads → Kartaan Dispatch Labels.

## 1.8.1 — 8 December 2026

**New: Meesho labels print from Click.** At a Meesho print time, or on Print now, Click uses a Meesho tab you already have open: on Ready to Ship it takes each order due by your cutoff whose label is not downloaded, presses its Label button and the box's Label button as you would, reads back the file Chrome saves, hands it to the Label Cropper and puts the cropped labels in front of you. Then it asks "did you get N?" and marks orders printed only on your yes. A page that does not look as expected stops it, saying what differs. Also: where no cutoff is set, you can type it and press Save right in the panel. New permission: `storage.googleapis.com`, only to read the one label file Meesho hands Chrome.

## 1.8.0 — 16 November 2026

**Groundwork: Click can now hand label files to the Kartaan Label Cropper and take the cropped labels back.** Nothing new appears on screen yet. Click opens kartaan.com/label-cropper in a background tab, passes the label PDFs to it over Chrome's own connection between a page and an extension, receives the finished PDFs and the counts, and closes the tab. Only that page, in the tab Click opened, can answer. It remembers which orders were printed so none is sent twice, and says plainly if the number of labels out does not match the number in. New: the manifest names the cropper page as allowed to connect ("externally_connectable"); no new permission. Also in this version, still with nothing on screen: several print times a day per platform, each one looking at the next cutoff; if the computer was off at a print time Click asks instead of printing late; if you are using the computer it waits for a quiet moment or asks "Print now?"; the finished labels open in a tab to print, and Click then asks "Printed N — did you get N?" and counts the orders as printed only on your yes. Nothing runs until the label download for each platform is added in a later version.

## 1.7.0 — 15 November 2026

**New: cutoff reminders.** On the settings page, set the time orders must be ready by on each of Flipkart, Meesho and Amazon, and how many minutes before it you want a reminder. Every day at that moment one small notice appears on your computer. It opens no portal page, and if the computer was off or asleep at that time the notice is skipped rather than shown late. This needs the browser's `notifications` permission; the times stay on your computer.

## 1.6.9 — 14 November 2026

**Every overlay is now a small round icon.** Click's own panel on the Meesho and Flipkart seller pages folds to a round KC icon, and other add-ons' boxes on Meesho, Flipkart and Amazon seller pages are shrunk to a round icon that opens with one click. If a box cannot be kept small, the panel says so in plain words and the icon shows a dot. Sign-in pages are left alone. The privacy page now explains this, and kartaan.com/click has download and privacy help. The GitHub host permission is removed (the version check still works), the download link is accepted only from Kartaan Click's own GitHub page, and a content policy is added.

## 1.6.8 — 16 October 2026

**New: Copy product details.** Open a product page on Amazon.in, Meesho or Flipkart, open
Click and press the button. It copies the product's title, price, MRP, description, bullets,
specifications, category, rating, seller and image links (on Meesho and Flipkart, the text the product page shows) as one block of plain text, ready to
paste into ChatGPT, Gemini or Claude. It reads only the page you are looking at, only when
you press the button, and if the page is a robot check it tells you instead of going round it.
New permissions: `activeTab` and `scripting`.

## 1.6.7 — 12 October 2026

**A missed round no longer leaves a time in the past.** If the computer was off when a
round was due, the settings page kept showing that old time and the next round never came
round. Now, whenever Click wakes up, and at the start of a round you press by hand, a time
that has already passed is worked out again from your hours and gap. Nothing else changed.

## 1.6.6 — 11 October 2026

**Check-in rounds wait while you are using the computer.** A timed round only goes once
the computer has been left alone for 3 minutes (a locked screen counts). Until then it opens
nothing and checks again every minute. If the next round's time comes first, the waiting one
is dropped. The round list says `waited N min — computer in use` or `skipped — computer in
use all along`. Same for Flipkart, Meesho and Amazon. A round you start by hand never waits.
New permission: `idle`.

Also fixed, from a fresh check of 1.6.4 and 1.6.5:

- Meesho: a batch pressed just before a run stopped is now counted against today's limits
  (it used to be dropped uncounted, so a daily limit could be overrun).
- Flipkart: the "groups selected" count is no longer read from Click's own log by mistake.
- Flipkart, by hand, with a "never" list: ticking nothing now means every order except the
  never list, as it should, instead of only old saved SKUs.

## 1.6.5 — 11 October 2026

**Flipkart bulk accept now works on a real run: 10 of 10 orders accepted.** Three things
stopped 1.6.4 on the real page, all fixed: it looked for a "groups selected" line that only
appears after something is ticked; it held on to tick-boxes that Flipkart redraws after every
tick, so it lost track of which were ticked; and it did not know which part of the page was
the list. Click now finds the list by its heading row and looks each row up again after every
tick. If anything is not exactly as expected, nothing is pressed and the log says what was seen.

## 1.6.4 — 11 October 2026

**Flipkart now accepts the way Meesho does, and there is a "never" list.** Click ticks only
the Flipkart rows that pass your rules (never the whole column), presses the blue
"Accept N Orders" button, presses the confirmation if a box comes up, and checks Flipkart's
"To Accept" count really went down. The box that comes up after that button has never been
seen: if it is not one Click knows, nothing in it is pressed and its exact words go to the log.

- **Why Flipkart accepted nothing before:** its run stopped itself three times with "you came
  to this tab" even though it was in Click's own window. Fixed — in its own window it just
  carries on.
- **A "never accept these" list, next to the accept list, on Flipkart and Meesho.** Only an
  accept list: only those. Only a never list: everything except those. Both: both. Neither:
  nothing (unless "only ticked" is switched off). Tick "never" beside a SKU after Scan SKUs,
  then Save. Save no longer wipes saved SKUs that are not on screen at the time.
- Meesho: the "accepted successfully" message is no longer read from Click's own log, and an
  old unfinished batch is dropped instead of counted.
- Not yet seen on a real Flipkart run: the box after the blue button.

## 1.6.3 — 11 October 2026

**Meesho orders are now accepted the way you do it by hand — and it works.** Tested on
the real Meesho panel, 11 October. Click ticks only the rows that pass your SKU rules,
presses Meesho's one "Accept Selected Orders", presses "Accept Order" in the box that
comes up, waits, reloads, presses "Got it", and goes round again until nothing is left.
If anything on the page is not exactly as expected, nothing is pressed and the log says
what was found. Chrome slowed Meesho down when it sat in a background tab, which is why
accepts never finished.

- **Every portal now works in a window of its own.** Flipkart, Meesho and Amazon each get
  one, opened without taking your screen, full-size, the same way Rumee Auto-Sync does it.
  None of your own tabs is borrowed. The window closes when the run ends, successful or
  not (a window waiting for you to sign in stays open).
- **No built-in limit.** The old limits of 20 per run and 60 per day are gone: Click
  accepts every order that passes your SKU rules unless you save a number in settings
  (blank boxes mean no limit). If you had saved numbers before, clear the two boxes.
- Not yet checked on a real run: Flipkart's own window opening, and the new window
  behaviour on Amazon check-ins.

## 1.6.2 — 11 October 2026

**Finding out why Meesho orders are not clearing.** Click presses Accept on a Meesho
order and the order stays on the Pending tab, four times, then stops. The log did not
say what Meesho showed in between. When this happens the log now also writes down any
box or message that is on screen after the press. It only reads; it presses nothing.

## 1.6.1 — 6 September 2026

**The "a new version is out" notice now actually works.** It has never once told
anybody anything, and this is why: it read a file from kartaan.com, a site that has
not been built yet, so every check quietly failed and every user stayed on whatever
version they first installed.

- It now reads that file from this extension's own public repository — the same
  place the download itself comes from, so there is nothing extra to set up and
  nothing that can be forgotten.
- Making a release now writes that file automatically from the version being
  packaged, so it can never fall behind what was actually released.
- No new permission. It is still one small read of one public file, once a day,
  with nothing about you in it.

## 1.6.0 — 6 September 2026

Two things you can see, both asked for after using it.

- **The panels on Flipkart and Meesho now start closed.** You get the title bar and
  a **+**; press it and the panel opens as before. It remembers what you choose — open
  it once and it stays open on that portal from then on. Only the very first time,
  before you have ever pressed it, has changed.
- **The panel could lock up the Flipkart page on a busy order list.** Six of its
  searches read the on-screen text of every box on the page, and each of those reads
  makes the browser work out the whole page layout again. On a 26-order list that was
  tens of thousands of times over — four times a second while a run was going — and
  the page stopped responding for minutes. They now sift on the underlying text
  first, which costs nothing, and only read the on-screen text of the few that could
  possibly match.
- **The panel's warnings are readable without opening it.** The "ask where to save"
  notice and the new-version banner now sit above the collapse, since both are there
  to be read before you start rather than after.
- **Both counts under the settings lists were wrong.** "N rounds" was counting one
  line per portal, so a hundred rounds read as three hundred; "N orders" was counting
  the end-of-run summary as an order, and counting a press that took twelve orders as
  one. Both now count what they say, and a press that took several orders says so.
- **The panel opens even in a tab left over from before an update.** The button used
  to wait on stored settings first, which fails in such a tab — so nothing happened,
  including the message telling you to refresh the page.
- **Scan SKUs could hang for ever on a tab with exactly one dispatch group.** It
  pressed that group's heading before reading it — but pressing a heading that is
  already showing turns the filter off and redraws the whole list, so the scan sat
  waiting for rows that were being rebuilt underneath it. No SKUs came back, no
  message said why, and on a real 26-order list it left the Flipkart page unable to
  respond. With one group there is nothing to switch to, so it no longer presses.
- **The two lists on the settings page are now a proper table, and they keep 15 days.**
  They used to keep a fixed number of lines — 50 rounds and 300 orders — so one busy
  evening could push a whole quiet week off the end, and there was no way to answer
  "what did it do last Tuesday". Now anything from the last 15 days is there, laid out
  as Date / Time / Portal / What it did / How it went, with the date written once per
  day. Anything needing your attention is shaded so you can find it without reading
  every line. Older than 15 days clears itself.

## 1.5.4 — 5 September 2026

The fourth independent review, and the first to come back with **nothing that could
accept an order you had not agreed to** on any path the code actually takes. It also
re-checked, from scratch rather than trusting the round before it, that the by-hand
Flipkart tool is untouched by all of this. Seven small things, all fixed here.
Nothing in the 1.5.x series has ever been pushed or released.

- **The whole safety system was conditional on a second file loading.** Every filter,
  date check and limit lives in one file. If that file had not loaded, a run started
  by a round would have carried on as though somebody had pressed Start by hand — no
  limits, no dates, and a copy running in every open Flipkart tab. It now stops and
  says so. The absence of the rules must stop it, never relax it.
- **A group could be counted twice.** The same group can appear on the page both as
  the filter button above the list and as a header inside it. Adding both up made the
  total disagree with the tab's own count, which since the last version stops the run
  — so the Flipkart side would have done nothing at all, on any day with a group like
  that. Each group is now counted once.
- **Permission to run was granted on the tab alone.** The note of which tab a run
  belongs to outlives the run, so a page reloading hours later could be told to go
  ahead when there was no run at all. It now has to find a live run as well.
- **The tidy-up after a failed row did not tidy anything.** It pressed the row again
  — but opening a row replaces it, so that press went nowhere, and in the other case
  it opened a row rather than closing one. It now presses Escape, and if two rows
  miss in a row the list is reloaded, which clears everything properly. One awkward
  miss can no longer end the whole run.
- Every open Flipkart tab used to wake up and re-check itself every forty-five
  seconds, whenever a run stamped itself as alive. Only the moment a run begins
  counts now.
- A guard that reads a timing value now sits beside it rather than four hundred lines
  away, and an error message no longer assumes it has something to name.
- The manual said it "holds still until you leave again" if you switch to the tab it
  is working in. It stops, and picks the work up at the next round.

**Still to be checked on the real pages before switching this on**, and both are
buttons that only read: press **Probe** on the To Accept tab to confirm each row's
text begins with its order count, and **What a round would do now** on a busy tab
with more than one "Dispatch by…" group. Everything verified so far was on a tab
with a single group of six orders, which is the arrangement that proves the least.

## 1.5.3 — 5 September 2026

A third independent review. It confirmed the by-hand Flipkart tool — the Start
button, Mark RTD, Print Labels, Accept — is untouched by all of this, checked hunk
by hunk against the last released version. The rest was fifteen findings, none of
them a crash and none on the by-hand path. Nothing was ever pushed or released.

**The pattern this time**, and it is worth naming: three fixes were made in the
engine and not in the switch beside it.

- **A cap of 0 was honoured by the rules and thrown away by the panel.** Setting a
  SKU to "none today" worked — until you pressed Scan SKUs again, when the box came
  back blank, and blank means "no limit". So the number that stops a SKU quietly set
  it free the next day. The panel now shows a 0 as a 0.
- **The new heading cross-check switched itself off** whenever the "To Accept" count
  could not be read — which is exactly the case it exists for. No count, no run.
- **The "a run nobody picked up is not a run" rule reached Meesho and not Flipkart**,
  so a Flipkart run that never got going still stopped that portal being checked in
  on, round after round.

**And the rest**

- **It now stops rather than waits when you come to the tab it is working in.** The
  previous version held still until you left — with no time limit, while telling the
  worker it was still alive, which stopped that portal being checked in on for as
  long as the tab stayed on screen. And unticking the setting during one of those
  holds did nothing. Stopping frees everything at once, and the next round picks the
  work up when you have moved on.
- A group heading count that disagrees with the tab's own total is now looked at
  twice before the run is stopped — both numbers drop as orders are accepted and
  Flipkart updates them separately, so a single glance can catch the page
  mid-redraw and stop a perfectly healthy run.
- If opening a row fails, what it opened is now closed again. Otherwise the next
  attempt saw two open rows, refused, and five refusals in a row ended the run over
  one transient miss.
- The round list says why nothing happened again after six hours, rather than once
  in the life of the install — switch a portal off months later and you would have
  had no line at all, in the very list you are told to look at.
- A run announced on a tab that was already open is now picked up straight away
  instead of waiting for something to reload the page.
- The store listing and the privacy policy now match the manual on what it presses
  and how far ahead it will go, and the 1.5.0 entry below has been marked where it
  described what that version was meant to do rather than what it did.

## 1.5.2 — 5 September 2026

A second independent review of 1.5.1. It confirmed the four serious faults from the
first review were properly fixed, and then found **twenty more** — including one
that would have broken every run on Flipkart, by-hand ones included. Neither 1.5.0
nor 1.5.1 was ever pushed or released.

**The one that broke everything**

- A stray word — a timer declared inside the wrong pair of brackets — meant the
  tidy-up at the end of every Flipkart run threw an error instead of running. The
  panel would have stopped on its last line, no "finished" would ever have been
  written, and a timer would have been left ticking. Found by reading, reproduced,
  fixed. **The by-hand Start button was affected too**, which is the part that has
  been in daily use for months.

**Three more that could have accepted the wrong orders**

- **It could take a row it had not decided on.** When only one row's panel was open
  it was used without checking whose row it was — and a panel left open by a failed
  attempt a moment earlier is still on screen. Most rows read "1 Order", so the
  count check could not tell them apart. A round now proves the row is the one it
  decided on, and takes nothing if two panels are open.
- **A group heading it did not recognise was invisible to it.** The date check only
  understood two wordings; anything else — "Non-Breached Orders (30)", for one —
  was not checked at all, and the tab was declared safe on the strength of the
  headings it could see. The headings' counts now have to add up to the number on
  the tab itself, so a group it cannot read stops the run.
- **Typing 0 against a SKU meant "no limit" instead of "none".** The one number
  somebody would type to stop a SKU for the day was the number that set it free.
  0 now means none; only a blank box removes a limit.

**And the rest**

- Closing a stray tab used to disable the by-hand Start button for good, and the
  message it showed told you to do the one thing that guaranteed it stayed stuck.
  Start now clears a run that has stopped moving, and says to press Stop.
- **It now holds still if you switch to the tab it is working in**, which is what
  the manual has been promising. It was only refusing to *start* in a tab you were
  reading.
- The per-run ceiling is checked before a press rather than after, so "never more
  than 20 in one go" is true even when a row covers twelve orders.
- A run that is announced but never actually picked up no longer counts as running
  — that had been quietly stopping the check-in round for that portal, over and
  over, and the check-in is the thing that notices you have been signed out.
- The reason nothing happened is written to the settings page **once**, not every
  twenty minutes, so it no longer pushes the check-in history out of the list.
- A hang while starting a run can no longer take the check-in timer down with it.
- The order count is read from the front of the row, where Flipkart puts it —
  a SKU named something like "MY-100 Orders-Pack" used to stop the run every time.
- Flipkart's confirmation step now notes what was on screen *before* it presses,
  not after, so a box that appears quickly is still answered.
- A missing or nonsensical order count is refused outright instead of being read as
  "one". "No longer breached" no longer reads as breached. A portal tab left open
  in a minimised window no longer blocks accepting for ever.
- README, the manual and the store listing corrected again: what one Flipkart press
  actually takes, the two ceilings, that orders you accept by hand are not counted
  against your limits, and that it opens rows and pages as well as pressing Accept.

## 1.5.1 — 5 September 2026

Everything an independent review found in 1.5.0, fixed. That review was asked to
be adversarial and it was: **four of its findings could have accepted orders that
were never agreed to.** 1.5.0 was never pushed or released, so nothing reached
anybody — but it is written down here because the same mistakes are easy to make
again.

**The four that could have accepted the wrong orders**

- **A Flipkart row is a GROUP, and one press took all of it.** The button says
  "Accept All 12 Order(s)" and the code counted that as one order. A daily limit of
  five could have taken twenty-one. Everything is now counted in orders, never
  presses: a row that would take more than the remaining allowance is left alone
  entirely, and just before pressing, the number on the button is checked against
  the number that was counted — if they differ, nothing is pressed.
- **It could have worked a group of orders it had been told to skip.** Flipkart puts
  the dispatch date on the group heading, and the old version pressed the heading it
  wanted and carried on — but nothing on the page reliably says which heading is
  live, and pressing the one already showing can switch the filter off and show
  everything. So the question is no longer asked: if every heading on the tab is due
  soon enough, it works the tab; if even one is too far out, it accepts nothing there
  and says which heading stopped it.
- **Meesho's confirmation step could have pressed the next order's Accept.** Every
  order row's button reads exactly "Accept", so accepting that word as a
  confirmation could not tell one from the other — and a re-drawn order list looked
  like a freshly opened box. "Accept" is off that list, and only a box that declares
  itself a dialog counts.
- **Meesho started a run in every open Pending tab at once**, including one being
  read. Two runs, one shared count, each losing the other's tally — which made the
  per-SKU limit exceedable just by having two tabs open. A run now only acts in the
  tab it was actually started in, and it will not start at all while that portal is
  open in front of you.

**Two ways the date reader said "already late", which means accept**

- The words **"Non-Breached Orders"** contain "breached", and that was enough.
- A **December date read in January** was corrected into last year's and came back
  as 36 days overdue, when it was 329 days away. The correction that did that has
  been removed: when the two readings of a bare date disagree, it now says nothing.

**And the rest**

- The off switch now works on a run already going — it is checked before every
  order — and the Meesho panel has a **Stop** button, which the manual had been
  promising it had.
- A new **daily ceiling per portal**, because a per-run limit is not a limit when
  rounds happen every 20 to 60 minutes. Counts every order accepted since the
  morning, including SKUs with no limit of their own.
- **Saving ticks no longer deletes limits it cannot see.** A SKU that had sold out
  for the day vanished from the list, and re-saving removed its limit — which reads
  as "no limit", not "nothing left". Only the SKUs on screen are changed now, and
  the cap boxes have been taken off the Print Labels tab, where saving them wiped
  the accept limits entirely.
- Flipkart's confirmation step now ignores boxes that were already open, the same
  way Meesho's does, and no longer treats "OK" or "Continue" as an accept.
- When a round cannot find the exact row it decided on, it takes nothing rather than
  the first one it can see.
- The "still alive" signal now beats on its own timer rather than once per order, so
  a genuinely slow run in a background tab is no longer mistaken for a dead one and
  cleared — which would have started a second run on the same orders.
- The settings page now shows the accept lines properly instead of "— nothing", and
  says plainly when nothing happened because the feature, the portal, or the SKU
  ticks were not set.
- Meesho's table reader copes with merged cells, refuses a card holding several
  orders behind one button, and stops if the date column does not line up with the
  rows.
- The manual, the privacy policy and the store listing were corrected where they
  described the code as safer than it was.

## 1.5.0 — 4 September 2026

**A new tool, and the first one that commits you to anything.** Everything before
this only ever rearranged your own screen. This one presses **Accept** on real
orders, which is a promise to dispatch them by a date — so it is built the opposite
way round to the rest: it assumes the answer is no, and it has to be told yes three
separate times before it touches anything.

- **Accepting orders on its own, on Flipkart and Meesho.** At the end of each
  portal check-in round, it works down the orders waiting to be accepted and
  presses Accept on the ones that pass rules you set. Off out of the box, and still
  doing nothing once switched on until you have ticked the SKUs you are happy for
  it to take on. Amazon is deliberately not in this — its orders move on by
  themselves once payment clears, and that is being looked at properly before
  anything is promised.
- **Two filters, both yours.** By **SKU** — tick the ones it may accept on the
  portal's own orders page, using the same list the Flipkart panel has always used.
  And by **when they are due** — accept what is due today, or today and tomorrow, or
  any number of days out, and choose separately whether orders already past their
  date are included. If today is the 4th and an order is due the 9th, it is left
  alone.
- **A daily number per SKU.** Beside each SKU you can put the most of it you are
  willing to take on in a day, because the real reason to cap anything is stock.
  Blank means no limit. The count starts again each morning.
- **If it cannot read a date, it does not accept the order.** Always, with no
  exception. On Flipkart the dispatch date is only ever on the group heading
  ("Dispatch by 12 PM, Tomorrow"), so a To Accept tab with no headings has nothing
  accepted on it at all. On Meesho the date is on each row, in a column found by its
  heading name rather than by counting across — if Meesho renames it, the run stops
  and says which one went missing.
- **It presses Accept and nothing else.** Not Cancel, and nothing inside a box that
  was already open when it clicked. If a confirmation box comes up because of its
  own click, it presses only a button whose whole label is one of a short fixed
  list — otherwise it presses nothing, writes down the box's exact words, and stops.
  *(Two of the claims in this 1.5.0 entry were not actually true of 1.5.0: the
  "already open" check did not exist on Flipkart, and "Accept" was on the
  confirmation list, where it could not be told apart from an order's own button.
  Both were fixed in 1.5.1 and 1.5.2. 1.5.0 was never pushed or released.)*
- **A new list on the settings page: what it accepted for you.** Every order,
  newest first, with its SKU and when it was due. That is the list to read after a
  day away.
- **The Flipkart panel gains a Save ticks button** and a small box beside each SKU
  for its daily number. Pressing **Start** by hand behaves exactly as it always has:
  none of the new rules apply to a run you are sitting and watching, and "nothing
  ticked" still means "work through all of them" there. For accepting on its own it
  means the opposite — nothing ticked, nothing accepted — and the panel says so on
  screen, because a list nobody has filled in is not permission.
- **A Meesho panel, on the Pending tab**, for the same job: scan the SKUs, tick
  them, set daily numbers, and ask what a round would do right now. It has no Start
  button on purpose — accepting happens on the round and nowhere else, because one
  way in is easier to keep safe than two.
- **A run that stops moving no longer blocks its portal.** A run whose tab was
  closed under it used to be able to say "running" for ever. Anything that has not
  moved for twenty minutes is now cleared, and the portal is free again.
- Check-in rounds now skip Meesho while a Meesho accept run is going, the same way
  they have always skipped Flipkart during a Flipkart run — two copies clicking the
  same live orders is exactly the thing that guard exists to stop.

## 1.4.14 — 4 September 2026

Found by opening the real Meesho panel and watching a real pop-up, rather than
reading the code and reasoning about it. The pop-up that came up was a credit
offer — *"Your Approved Limit is Expiring"*, with a **Withdraw Now!!** button in
the middle of it. A better test than anything that could have been invented.

- **The close cross was found and then missed by a hair.** Meesho draws that cross
  as a picture inside a box, both exactly 25 pixels square, both sitting in the
  same place, and neither with any words. Both matched, and the search took the
  first one in the page, which is the outer box — while Meesho has put the actual
  close handler on the picture inside it. A press on the box travels outwards, not
  inwards, so the handler never ran: the round found precisely the right spot and
  pressed a hair's breadth behind it, and the pop-up stayed open. Every way of
  finding an icon now takes the innermost one, which is the thing a person's click
  would land on — the same rule the order tabs have always used. Watched again
  afterwards on the same pop-up: it closes.
- **Words that commit you to something are now refused by name.** Nothing could
  have pressed "Withdraw Now!!" — a close button has to be wordless, or a bare
  cross, or an exact "go away" word, and it is none of those. But not one of the
  four rules that kept us off it was a rule that knew the word was dangerous, and
  that is a thin thing to rely on. Withdraw, Apply, Pay, Buy, Subscribe, Upgrade,
  Renew, Recharge, Activate, Participate, Claim, Redeem and Agree now join Accept
  on the list of words this will not press, matched anywhere in the label rather
  than only at the start — the real button began with a pointing-finger picture,
  which a test for what a label starts with would have sailed straight past.

Also confirmed on the live portals, pressing nothing: Meesho's On Hold, Pending
and Ready to Ship all resolve to the real tab buttons with a live order on screen,
and none of them to anything in the orders table.

## 1.4.13 — 4 September 2026

- **The check-in round no longer treats our own Flipkart panel as a pop-up.**
  Watched on the real Flipkart orders page rather than reasoned about: the order
  panel is 340 pixels wide, which on that screen is 19.9% of the window — one
  tenth of one per cent under the line at which a floating box starts counting as
  a pop-up. On any window narrower than about 1700 pixels it would have crossed
  that line, and a round would have started looking for a way to close our own
  panel. Nothing inside it would have been pressed — the minimise button has
  words on it, and the corner rule refuses anything with words — but our own
  furniture has no business being guessed at. It is now excluded by name, the
  same way the sign-in note already was.

## 1.4.12 — 4 September 2026

Everything in this version came out of an independent review of the check-in
feature by someone who had not written any of it. Twenty-six things were raised
and all of them are fixed here. Nothing about what the feature does has changed —
what changed is how carefully it does it, and how honestly it is described.

**The clicking is much less willing to guess.**

- **Pop-ups now have to be box-shaped.** "Lifted off the page and big enough to be
  in the way" also describes the strip across the top of every one of these
  portals and the menu down the side, and both were being treated as pop-ups to
  close. A pop-up now has to be at least a fifth of the window wide *and* an eighth
  of it tall. Page furniture is left alone.
- **The corner rule is fenced in.** Pressing a small wordless thing in a pop-up's
  top-right corner is the least certain thing in here. It must now also not sit
  inside a button that has words, not be inside a link to another page — an advert
  or a cross-sell tile is — and not be named in the page as a menu, a gear, a bell
  or anything else that lives in a corner. Clicks it worked out for itself are
  rationed to three for a whole visit, where the ceiling used to be nine.
- **The list of words it refuses now guards every way it looks**, not just one of
  them. A thing could be refused for its words and then pressed anyway a moment
  later because of its class name or its position.
- **"OK" is no longer pressed.** On a notice it means "go away"; on a question —
  *Cancel this order? Cancel / OK* — it is the answer, and nothing here can tell
  the two apart. Escape is tried instead.
- **"cross" is no longer read as a close button in a class name.** It matched
  cross-sell, cross-border and cross-listing, which on a marketplace are adverts.
- **Escape is not pressed while you are typing.**
- **Order tabs are no longer looked for inside the orders table.** "Pending" is a
  tab and also the status of every second row, and the row was sometimes closer to
  the top of the page.

**Signing in got stricter, not looser.**

- **It will not press a Log in button if there is anywhere on the page to type a
  password, a phone number or a code.** It never typed anything — but pressing a
  form's own button when the browser has already filled it in sends those saved
  details, and that is not what a promise about your passwords should mean.
- **"Continue" is no longer treated as a way in.** On Meesho's shop window it is
  the button beside a phone number box, so pressing it starts sending somebody an
  access code.

**Two ways it could have acted somewhere it should not.**

- **A tab number is not a name.** The list of tabs waiting to be signed in to kept
  raw tab numbers for ever, and browsers hand those numbers out again from the
  bottom each time they start — so a note left over from yesterday could have given
  a round permission to click about in an ordinary tab of yours. The list is now
  emptied when the browser starts, an entry goes the moment its tab is closed, and
  every entry says which portal and when, both of which are checked before it is
  believed.
- **The Flipkart order panel is checked for a second time**, at the last moment
  before a tab is opened, and on the sign-in resume path which had no such check at
  all. Starting a second copy of an order run on live orders is the one thing in
  here that would actually cost money.

**It can no longer stop without saying so.**

- **A round that fails no longer ends check-ins for good.** The next round was only
  set at the end of the last one, so anything going wrong in the middle stopped the
  feature silently — while the settings page went on showing a time for a round
  that was never coming.
- **A second timer now watches the first**, every fifteen minutes, and sets a round
  if none is due.
- **Only one round at a time.** The timer could go off while "Do one round now" was
  still going, and the two rounds shared one set of notes — which is where the
  duplicate tabs and the "the page never answered" lines came from.
- **Rounds are never closer together than ten minutes.** One minute was accepted,
  which is hundreds of automatic visits a day to your own account.
- **An order run that was interrupted no longer blocks Flipkart check-ins for
  ever.** A run whose tab was closed part way says "running" with nothing left to
  clear it.

**The manual and the store listing now say what the code actually does.** Three
documents said the round is inert on any tab you opened yourself. It is not: it
borrows a background tab you already have on that portal, which is the thing that
finally got past Meesho's sign-in, and it acts in a tab left open for you to sign
in to. What is true — and now what is written — is that it never acts in the tab
you are looking at. Five places still said the round closes the tab afterwards,
which stopped being true on 30 August. The privacy policy no longer says the Meesho
account code is only read while check-ins are on, because it is read whenever you
are on your own panel. And the settings page now says plainly that the random gaps
and pauses are there to resemble a person.

**The release rules were checked too, and one of them was for show.** The rule
meant to catch code contacting a server nobody had disclosed only recognised two
ways of writing a request, and would not have caught a single other one — including
a call already in this extension. It now checks every web address written anywhere
in the shipped code against a list, bans the ways of reaching a server this
extension does not use, and requires any request whose destination is not written
out on the spot to carry a note saying where it goes. The manifest description
length the store enforces is now checked here as well.

## 1.4.11 — 4 September 2026

- **Stopped mistaking "login" for your Meesho account code.** Meesho's own sign-in
  route sits in the very place the account code does, so `login` was learned as the
  code and a whole round was sent to the sign-in page because of it. A real code is
  a meaningless little string, so ordinary words are now refused — and refused
  again when one is used, so a wrong one already stored is ignored and puts itself
  right the next time you are on your panel.

## 1.4.10 — 4 September 2026

- **Fixed "Do one round now" appearing to hang with every tab sitting idle.**
  Since tabs are now left open, a round reuses one that is often already on the
  very page it wants — and telling a tab to go where it already is does nothing at
  all. On Flipkart it was worse: the order tab lives after the "#" in the address,
  and changing only that part moves the page without loading it. Either way no
  page load happened, so nothing ever reported back and the round waited out its
  full time on each portal in turn. A reused tab is now reloaded when the address
  leads to the same page.
- **The settings page no longer waits for the whole round.** It gets an answer
  straight away and the list fills in as each portal reports, so there is
  something to watch instead of "Running…" and silence.

## 1.4.9 — 4 September 2026

- **Closes a pop-up whose close button is only a picture.** Meesho's promotion box
  — "Update Now!", with a Participate Now button — has a cross in its corner that
  is a drawing with no text, no label and no helpful name in the markup, so
  nothing could find it and the round sat behind it. Three more ways of finding
  the way out, tried in order: a close named in the markup (`close-icon`,
  `modal-close`), then a small, wordless, clickable thing tucked into the pop-up's
  top-right corner, which is a close button and is not anything else.
  - It must have **no words of its own**, so a real button like "Participate Now"
    can never be mistaken for it, and it is only ever looked for inside a box
    already judged to be a pop-up.
- **The "please sign in" message stays put.** Portals redraw the whole page after
  a sign-in step, which was throwing the message away along with everything else —
  so the one thing asking you to do something was the thing that vanished. It is
  now put back for the next half minute.

## 1.4.8 — 4 September 2026

- **A portal tab is left open when the round finishes.** Closing it meant the next
  round started from nothing again — the front door, the sign-in, the whole wall.
  Left open, the next round finds it and is already through. One tab per portal,
  sitting there signed in, and no login to get past again.
  - A tab that was yours to begin with is still put back on the page it was on.
    One the extension opened stays on the orders page, which is where the next
    round wants it anyway.
- **Pop-ups that do not announce themselves are now closed too.** Meesho's in
  particular are plain boxes floated over the page with none of the usual
  markings, and one of those over the order tabs stops a round dead. Anything
  *behaving* like a pop-up — lifted off the page, stacked above it, big enough to
  be in the way — is now looked at as well.
  - **This widens where it looks, not what it presses.** It is still only a close
    control, a bare cross, or one of the short list of words that can only mean
    "go away". Never Cancel, never Continue, never anything beginning with Accept.
  - If a box is plainly there but has no way out that can be found, it presses
    Escape — which closes most of them, and on a page with nothing open does
    nothing at all.

## 1.4.7 — 4 September 2026

- **A round uses a portal tab you already have open, instead of opening another
  one.** A brand new tab starts from nothing, which on Meesho means the shop
  window and a sign-in — the thing that had stopped every Meesho round. A tab you
  already have open is already signed in and already through the door, so the
  problem goes away rather than being worked around. It is also one fewer tab.
  - Your tab is **put back on the page it was on** when the round finishes, and it
    is never closed. Only a tab the extension opened itself gets closed.
  - **If you are looking at that portal right now, the round skips it.** Working in
    a page somebody is reading would take it out from under them — and there is
    nothing to prove anyway, since being on it is the very thing a check-in stands
    in for.
  - The list of rounds says which ones used your own tab.
- The three seller portals are now listed as sites the extension may ask the
  browser about, which is what lets it find an already-open tab. It is used for
  that and nothing else; tabs on any other site are never looked at.

## 1.4.6 — 4 September 2026

- **Meesho: being on the shop window is not being signed in.** `supplier.meesho.com`
  on its own is Meesho's advert for sellers, not your panel — no password box, no
  "sign in" anywhere, and no way through. Two rounds were spent hunting for an
  order tab on it. A round now knows that being signed in to Meesho means being
  somewhere under `/panel/`, and treats anything else as needing you: it presses
  Meesho's own Log in button, and if that does not work it leaves the tab asking
  you to sign in and picks up the moment you do.

## 1.4.5 — 4 September 2026

- **A sign-in page pauses a portal now, it does not drop it.** Three changes, all
  from watching a real round:
  - The round presses the portal's own **Log in** button once. Browsers usually
    have the sign-in saved and that press walks straight through. It never types a
    password, never fills a box, and never touches saved passwords.
  - If that does not get in, the tab is left open asking you to sign in — and
    **when you do, it picks up by itself in that tab** and finishes that portal's
    round there. You do not have to do anything else, and the portal is back to
    normal from the next round.
  - The other portals are checked as usual meanwhile, as before.
- **Meesho finds your account from any panel page, not just the orders one.** A
  round that landed on the panel home was reading nothing and going back to the
  front door next time. The code is in the address of every panel page and is now
  read from all of them.

## 1.4.4 — 4 September 2026

- **A round closes pop-ups that are in the way.** A "what's new" card or a cookie
  strip sitting over the order tabs was enough to stop a round. It now closes them
  first, and again if one appears while it is waiting.
  - Deliberately timid, and it stays that way: it only presses something that is
    both inside a box the page itself calls a dialog and says one of a short list
    of words that can only mean "go away" — Got it, OK, Close, Dismiss, No thanks,
    Not now, Skip. Never Cancel, never Continue, never Accept.
  - The settings page lists what it closed, so it is never doing this invisibly.
- **Fixed Meesho never answering.** A round tab was allowed exactly one page load,
  but Meesho's front door redirects into the panel — so the first attempt was
  carried off mid-sentence and the second was refused, and nothing ever reported
  back. A redirect chain now gets three hops, which is enough for a real way in and
  still short enough that a reload loop gets nowhere.
- The release rules now read every shipped script the way the browser will. A
  broken line got past every other rule while building this version — the package
  was well formed and the documents all matched, and the extension would simply
  have refused to load.

## 1.4.3 — 4 September 2026

- **Meesho now sorts itself out.** You no longer paste anything. The code Meesho
  puts in your orders page address belongs to your own account, and it is simply
  read from the address bar the first time you are on your Meesho panel and
  remembered. Rounds then go straight to your orders page.
- Until that has happened a Meesho round lands on the Meesho home page — and
  opening that is usually what teaches it, so the next round is right. The settings
  page says which of the two you are in.
- The address boxes are still there as an override, but you should not need them.
  Nothing about your account is sent anywhere; the code is kept in this browser
  only, and is used for nothing but building the address a round opens.

## 1.4.2 — 4 September 2026

- **A round now opens your orders page directly** instead of the portal's front
  door and clicking its way in. One less thing to get wrong, and it is what a
  person does when they have the page bookmarked.
- **You can set your own orders page address for each portal**, on the settings
  page. **Meesho has to be filled in:** its orders address contains a code
  belonging to your own account, so there is no address that works for everybody —
  open your orders page and copy what is in the address bar. Flipkart and Amazon
  have working built-in addresses and can be left empty.
- An address is only kept if it is a secure address on that portal's own site.
  Anything else is dropped rather than saved, so a round can never be sent off to
  another website by a typo or a link pasted from somewhere else.
- The click lists are shorter to match, because the first tab is now already open
  when the round starts: Flipkart is To Pack then back to To Accept, Meesho is On
  Hold, Pending, Ready to Ship, and Amazon is Pending then Unshipped.

## 1.4.1 — 4 September 2026

Fixes to portal check-ins, from the first real round on live portals.

- **One page load, one attempt.** These portals redirect on the way in — to a
  sign-in page, to a marketplace picker — and every redirect was starting the
  round again from nothing in the same tab. On Amazon that looked like the page
  reloading over and over. Permission to act is now handed out once per tab.
- **A portal that needs signing in is left alone, and says so.** Instead of being
  closed, its tab stays open with a line across the bottom asking you to sign in,
  and the round carries straight on to the next portal. The next round skips that
  portal while its tab is still open, so sign-in tabs cannot stack up all day —
  close the tab once you have signed in and it resumes.
- **Longer wait for the first thing on the page** — 30 seconds rather than 12.
  These are big portals and a cold start is not quick; the round was giving up
  before Flipkart had finished starting.
- **The log now names the page the round was actually looking at** when a step
  fails, so a wrong tab name can be told apart from a portal showing something
  else entirely.
- A round now stops the moment a page turns into a sign-in page, rather than
  waiting out the full timeout on a page that will never show an order tab.

## 1.4.0 — 4 September 2026

- **New tool: portal check-ins.** Flipkart, Meesho and Amazon all take note of how
  often a seller is on the portal looking at their orders. This does that round for
  you: every so often it opens each portal behind whatever you are doing, clicks
  through the order tabs the way you would, and closes the tab again.
  - Flipkart: To Accept → To Pack → back to To Accept.
  - Meesho: Orders → On Hold → Pending → Ready to Ship.
  - Amazon: Manage Orders → Pending → Unshipped.
- **It is off until you switch it on**, and everything about it is yours to set: the
  gap between rounds (a random one each time, 20 to 60 minutes to begin with), the
  hours it may run in (9 AM to 9 PM to begin with), and which portals are included.
- **A settings page.** Right-click the extension's icon → Options. It holds the
  check-in settings, a "do one round now" button so you can watch it work instead of
  waiting, and a list of what the last rounds actually clicked.
- Written down plainly in the manual and on the settings page: the platforms count
  these visits because they are trying to measure *you*, so having the extension do
  the looking is a decision worth taking knowingly.
- New `alarms` permission — the only kind of timer that survives the extension being
  put to sleep, which browsers do within about half a minute of it doing nothing.
- The release rules now also check the settings page: any page the extension owns,
  and every script it loads, must exist and must be in the package. Before this,
  only the popup was checked, so a settings page could have shipped missing.

## 1.3.0 — 30 August 2026

- **Stop a recording from the keyboard.** On the VMS packing screen, press a key
  instead of reaching for the mouse and finding the Stop button between every
  parcel. **Enter** by default; change it to any other key from the extension's
  popup if your barcode scanner sends Enter of its own accord.
- It only acts while a recording is actually running, and ignores the key for the
  first moment of one, so a stray keystroke cannot cut a parcel short.
- Added the measured time saving to the README and the manual, from our own VMS
  scan timestamps rather than an estimate: 40 seconds a parcel before, 31 after,
  across 698 parcels.

## 1.2.0 — 30 August 2026

- **The extension now tells you when a new version is out.** A ZIP install cannot
  update itself, so once a day it checks and shows a line in the popup and on the
  Flipkart panel, with a download link. Nothing installs itself.
- This is the first time the extension has ever contacted a server. It reads one
  small public file on kartaan.com and sends nothing about you.
- Shipping labels are now filed into **Downloads → Kartaan Click Labels** instead
  of loose in your Downloads folder.
- Added [MANUAL.md](MANUAL.md), a plain-English guide to every tool.

## 1.1.0 — 29 August 2026

- **Added the Flipkart Active Orders tools.** A panel that works down the order
  list one at a time, for the days when Flipkart's bulk actions do not go through:
  Mark RTD, Print Labels, and Accept orders. You can scan your SKUs first and pick
  only the ones you want. It never starts on its own.
- Fixed the packaging leaving the icons out of the ZIP, which affected every
  build before this one.

## 1.0.0 — 29 August 2026

- First release.
- **The VMS packing screen clears its own AWB box.** Stop the recording and the
  box empties itself and takes the cursor, so the next parcel scans straight in.
