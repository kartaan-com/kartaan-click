# Kartaan Dispatch — how it works

A guide for anyone using it, whether or not you know anything about browser
extensions. Every tool in the extension is explained here. If a tool is not in
this guide, that is a mistake — the repository refuses a change that adds one
without it.

- [What this is](#what-this-is)
- [Installing it](#installing-it)
- [Tool 1 — the VMS packing screen clears its own AWB box](#tool-1--the-vms-packing-screen-clears-its-own-awb-box)
- [Tool 2 — Flipkart orders, one click at a time](#tool-2--flipkart-orders-one-click-at-a-time)
- [Tool 3 — portal check-ins](#tool-3--portal-check-ins)
- [Getting updates](#getting-updates)
- [What it does with your information](#what-it-does-with-your-information)
- [When something goes wrong](#when-something-goes-wrong)

---

## What this is

Kartaan Dispatch is a free browser extension that removes repeated clicking from the
websites seller and warehouse teams use all day.

It has no account and it syncs nothing. Two of its four tools sit quietly and do
nothing at all until you are on the page they work on. The other two — portal
check-ins, and accepting orders — run on a timer, and both are switched off until
you turn them on yourself.

It currently does four things. All four are described below. The fourth one,
accepting orders, is the only one that commits you to anything, so it is worth
reading its section in full before switching it on.

---

## Installing it

1. Download the ZIP and unzip it somewhere you will not delete by accident —
   a permanent folder, not your Downloads.
2. Open `chrome://extensions` (or `edge://extensions` in Edge).
3. Turn on **Developer mode**. It is a switch at the top-right in Chrome, and at
   the bottom-left in Edge.
4. Click **Load unpacked**, and choose the folder you unzipped — the one with
   `manifest.json` directly inside it.

That is it. Reload any tab you already had open before it will work there.

> **Keep that folder.** The extension runs from those files, so deleting or moving
> the folder uninstalls it. It is also the folder you overwrite when an update
> comes out, which is what keeps your settings.

---

## Tool 1 — the VMS packing screen clears its own AWB box

**Where:** the SynLabs VMS operator screen (any `synlabs.io` address).

### Why it exists

We pack our own orders on this screen. Scanning an AWB starts the recording on its
own — but when you stop the recording, the old number is still sitting in the box.
So between every two parcels you have to:

1. Click **Stop**
2. Wipe the old number out by hand
3. Click the box again, because the scanner only types into the box you last
   clicked

### What it does instead

You click **Stop**. The box empties itself and takes the cursor. The next parcel
scans straight in.

Over a shift that is hundreds of clicks you no longer make.

### Pop-ups in the way

Portals put things in front of you — a "what's new" card, a rate-us box, a cookie
strip. One of those sitting over the order tabs is enough to stop a round, so it
closes them first, and again if one appears while it is waiting.

Not every pop-up announces itself as one — Meesho's are often plain boxes floated
over the page — so anything *behaving* like one counts too: lifted off the page,
stacked above it, and **box-shaped**. That last part matters. A strip across the
top of the page and a menu down the side are also lifted off the page, and without
a shape test they were being treated as pop-ups to be closed. A pop-up has to be
at least a fifth of the width *and* an eighth of the height of the window; a
header and a side menu each fail one of those, and a real pop-up passes both.

It also copes with a close button that is only a picture — a cross drawn as an
icon, with no text and no name behind it, which is what Meesho's promotion box
uses. Failing everything else, a small clickable thing tucked into the pop-up's
top-right corner is taken as the way out, because inside a pop-up that is usually
what it is.

**That corner rule is the least certain thing in here, so it is fenced in.** The
thing pressed must have no words of its own, must not sit inside a button that
does, must not be inside a link to another page — an advert or a cross-sell tile
would be — and must not be named in the page as a menu, a gear, a bell or any of
the other things that live in a corner. Working-it-out clicks like that one are
also rationed: three for the whole visit, not three every time it looks.

Everything else it presses, it presses because the page said so: a close control
the page labelled as one, a bare cross, or one of a short list of words that can
only mean "go away" — Got it, Close, Dismiss, No thanks, Not now, Skip. It will
not press Cancel, Continue, Done, OK, Yes, No, Confirm, Submit, Save, Delete, or
anything beginning with Accept. **OK is on that list on purpose:** on a notice it
means "go away", but on a question — *Cancel this order? Cancel / OK* — it is the
answer, and this cannot tell the two apart. A box with nothing but an OK on it is
left alone and Escape is tried instead. If a box is plainly there but has no way
out that can be found, it presses Escape, which closes most of them and on a page
with nothing open does nothing at all. It will not press Escape while you are
typing in a box.

Whatever it closed is listed with the round on the panel's Check-ins tab, so it is never
doing this out of sight.

### What it will not do

- It never clicks anything for you, including Stop. You are still in control of
  the recording.
- It never touches the recording itself.
- It waits until the page has finished with the number before clearing it, so the
  AWB is always read before it disappears.

There is nothing to set up for the clearing. It just works on that screen.

### Stopping a recording without the mouse

Between every parcel you had to move the mouse to the Stop button and click it.
You can press a key instead.

**Enter, by default.** Your hand is already there after a scan.

It is deliberately careful about when it listens:

- It does nothing at all unless a recording is actually running.
- It ignores the key for the first moment of a recording, so a stray keystroke
  cannot cut a parcel short before it has been filmed.
- Holding the key down does nothing. Neither does the key with Ctrl, Alt or
  Shift held.

**To change the key:** click the Kartaan Dispatch icon in your browser's toolbar,
find *Stop recording with a key*, click **Change**, and press the key you want.
Escape cancels. Refresh the VMS tab afterwards.

**When you should change it:** if your barcode scanner sends Enter of its own
accord after each barcode. Some do. If yours does, Enter would try to stop the
recording the moment a scan starts it — pick a function key such as **F4**
instead, which no scanner sends.

Avoid plain letters and numbers: the scanner types those into the page, so one
could stop a recording by accident. The panel warns you if you pick one.

### What it saved us

Every parcel scanned into the VMS is timestamped, so we could measure this rather
than guess at it. Across the twelve working days before we started using it, the
median parcel took **40 seconds**. Over the first two days with it, **31 seconds**
— 9 seconds quicker on every parcel, and faster than any of those twelve earlier
days.

Over 500 parcels that is roughly an hour and a quarter of scanning you get back.

It is two days and 58 parcels against twelve days before them, so treat it as what
we actually saw rather than a laboratory result.

---

## Tool 2 — Flipkart orders, one click at a time

**Where:** `seller.flipkart.com`, on the **Active Orders** page only. Every other
Flipkart page is left completely alone.

### Why it exists

Flipkart's bulk actions on Active Orders normally work fine. But now and again
they do not go through, and until they do you are left handling every order with
its own individual click. With a hundred orders waiting, that is an hour of
clicking and nothing else.

We sell on Flipkart ourselves and hit this often enough to stop doing it by hand.
This is the tool we built for it, shared publicly so anyone caught by the same
thing can use it when they need to.

### What you see

A small dark panel appears at the bottom-left of the Active Orders page. Drag it
by its blue title bar to move it, and click the **–** in the corner to fold it
away. It remembers where you left it.

The panel does a different job depending on which tab you are on, and it works
this out by itself:

| The tab you are on | What the panel does |
|---|---|
| To Pack → **Pending RTD** | Clicks **Mark RTD** on each order |
| To Pack → **Pending Label** | Clicks **Print Labels** on each order |
| **To Accept** | Clicks **Accept** on each order |

### The buttons

**Scan SKUs** *(on the labels and accept tabs)*
Walks through every page and every section of the tab and counts what is waiting,
then lists each SKU with its number of orders and a tick box. Tick the ones you
want to work through and leave the rest. **Tick nothing and it does all of them.**

This is worth doing first — it also tells you the list is being read correctly
before anything gets clicked.

**Stop after \_\_\_ orders**
How many orders to handle before stopping on its own. Start small the first time.

**Start**
Begins. Nothing happens until you press this — the extension never starts a run by
itself, ever.

**Stop**
Stops after the order it is currently on, so it never abandons one halfway.

**Probe**
Looks at the page and reports what it can see, without clicking anything at all.
Use it whenever you are unsure, and always before a first run on a new tab. It
tells you how many orders it found. **If it says 0, do not press Start** — send
that line to Kartaan instead, because it means Flipkart has changed something.

**The log**
The black box at the bottom, showing what it is doing, one line per order. This is
the thing to copy if you ever need to report a problem.

### How it behaves while running

It is deliberately unhurried. It waits a random couple of seconds between orders,
takes a longer break every ten or so, and occasionally pauses for longer — it
works down the list the way a person does, not in a burst.

If the page freezes or Flipkart reloads it, the run picks up where it left off
rather than starting over or losing count. If your Flipkart session expires it
stops and tells you to log in again.

It stops on its own when the tab is empty, when it hits your limit, or when
several clicks in a row change nothing — that last one means something is wrong,
and it would rather stop than keep clicking.

### Printing labels — one browser setting worth changing

Browsers are normally set to ask you where to save every file. While that is on,
your browser will ask you for **every single label**, and the run waits for you
each time.

To make it hands-free:

- **Chrome** — Settings → Downloads → turn off *"Ask where to save each file
  before downloading"*
- **Edge** — Settings → Downloads → turn off *"Ask me what to do with each
  download"*

Labels then save on their own into **Downloads → Kartaan Dispatch Labels**.

The panel reminds you of this on the labels tab, and again if a label ever stalls
waiting for you. The extension cannot see or change that setting itself, and it
cannot save files anywhere outside your Downloads folder — browsers do not allow
either.

If you would rather leave the setting alone, that is fine. The run simply pauses
at each label until you save it, and never clicks ahead in the meantime.

---

## Meesho labels from the panel

Press the Dispatch icon. The panel has five tabs: Today, Printing, Accepting,
Check-ins and Tools. On **Printing**, type each platform's cutoff, the time orders must be
ready by, then press **Save**.
(Empty the box and save to remove it.) Add print times, or press **Print now**.

Before a Meesho or Flipkart print, Dispatch first accepts the waiting orders on that platform, by the same rules as **Accepting**

on its own** (switch, portal tick, ticked SKUs). If that is off, it only prints what is already accepted.

Keep a Meesho seller tab open and signed in. Dispatch moves it to Ready to Ship,
ticks every order due by your cutoff whose label is not downloaded, presses **Label**
above the list and then the box's **Label** button, so all labels come in one file. The list is
scrolled to its end first, and a box of labels already waiting on the page is taken before anything is ticked (then press
**Print now** once more for newer orders). Meesho's file can hold more or fewer labels than were ticked: Dispatch reads it,
leaves out what was printed before, asks twice more for a label that did not come and names what is still missing. A label
Dispatch made but never printed is taken again; one you made yourself is left. If you download a label file yourself while
some of Dispatch's labels have no Yes, it asks whether you printed them (**Yes, printed** or **No**). Dispatch keeps its own
list of order numbers and names the ones that left Ready to Ship (shipped or cancelled), or that Accept was pressed on and
never arrived. The files also stay in your
Downloads folder. The cropped labels open ready to print, and Dispatch asks whether
you got them; only **yes** marks them printed. If the page looks different from
what Dispatch knows, it stops and says what differs. A timed print waits until you
have left the computer alone for three minutes.

Flipkart works the same way from a Flipkart seller tab. Dispatch moves it to To Pack → Pending Label and ticks all orders of each "Dispatch by" group due by your cutoff and presses **Print Labels** once for the group (Flipkart then moves them to Pending RTD by itself). If the Label Cropper fails at that point, Dispatch keeps the labels for 2 days and prints them with the next print. The cropped labels print, and only when you answer **Yes** to "did you get them?" does Dispatch press **Mark RTD** on exactly those orders (a No presses nothing, and Dispatch does not print them again: print the ready file yourself). The ready file is also saved in Downloads → Kartaan Dispatch Labels, with the date and time in its name. **Test: print one order** takes one order through all of it first.

**Missed the pop-up?** A print that waits for your answer is also at the top of the panel's Printing tab, with the platform, the time, the number of labels, **Yes, got them** and **No**. It does the same as the pop-up, it stays until you answer, even the next day, and it is gone once you did. No on Meesho prints the same labels again at the next print, so press it only if they did not come out. If you answer Yes more than an hour later and Pending RTD no longer shows all the orders of that print, Dispatch presses nothing and asks you to press **Mark RTD** yourself. An open question never holds back the next print: at the next print time Dispatch prints anyway, and one pop-up asks about both prints ("did you get all 20?"). **Yes, got them all** answers both; **No, open the panel** opens the panel, where each print has its own Yes and No.

---

## Tool 3 — portal check-ins

**This one is switched off when you install it. Nothing happens until you turn it
on yourself.**

### Why it exists

Flipkart, Meesho and Amazon all keep an eye on how often a seller is actually on
the portal looking at their orders. They treat it as a sign that somebody is
minding the shop — that new orders will be seen and accepted quickly rather than
sitting there.

Doing that by hand means stopping whatever you are doing, opening three portals,
clicking through the order tabs, and closing them again — every half hour, all
day. That is a job in itself.

### What it does instead

Every so often it opens each portal you have chosen **behind whatever you are
working on**, clicks through the order tabs the way you would, and leaves the tab
open. You are not interrupted and nothing takes your screen.

**Nothing is ever closed**, and that is on purpose — a tab left open on your
orders page is already signed in, so the next round has no front door and no login
to get past. One tab per portal, and no more than that.

**It waits while you are using the computer.** A timed round only goes once nobody
has touched the computer for 3 minutes (a locked screen counts as left alone). If
you are busy it opens nothing and checks again every minute, then goes as soon as
you step away; the log says `waited N min — computer in use`. If you are busy right
up to the next round's time, the waiting one is dropped and the log says `skipped —
computer in use all along`. **Do one round now** never waits.

**A print goes first.** No round starts while a print runs, waits for you to leave the
computer, or is due within 10 minutes, not even **Do one round now**: it runs after the print. The Status card says which waits.

The round on each portal is:

| Portal | It opens | Then clicks |
|---|---|---|
| Flipkart | Active Orders → To Accept | To Pack → back to To Accept |
| Meesho | Orders | On Hold → Pending → Ready to Ship |
| Amazon | Manage Orders | Pending → Unshipped |

Those are the seller portals themselves — `seller.flipkart.com`,
`supplier.meesho.com` and `sellercentral.amazon.in`. It opens no other site, and it
uses your existing login on each; there is nowhere to enter a password and it never
asks for one.

### Setting it up

Press the Dispatch icon and open the **Check-ins** tab of the panel. Everything is
there:

| Setting | What it means | Starts as |
|---|---|---|
| Switch check-ins on | Nothing at all happens until this is ticked | Off |
| Check in every … to … minutes | A different, random gap each time, somewhere between the two numbers. Never the same beat over and over | 20 to 60 minutes |
| Only between … and … | Your working hours. Nothing runs outside them | 9 AM to 9 PM |
| Which portals | Tick the ones you sell on | All three |
| Your orders page on each portal | An override, rarely needed. See below | Empty — worked out for you |

Press **Save**. The tab then tells you when the next round is due.

#### The orders page address — you should not need to touch this

A round opens your orders page directly rather than the portal's front door.
Flipkart's and Amazon's addresses are the same for every seller, so those are
built in.

Meesho's is not. Its orders address looks something like
`supplier.meesho.com/panel/v3/new/fulfillment/xxxxx/orders/pending`, and that
`xxxxx` is a code belonging to your own account — there is no address that works
for everybody.

**You do not have to find it.** The code is in the address bar every time you are
on your own Meesho panel, so it is read from there the first time you are and
remembered. Nothing is asked for and nothing is sent anywhere — it stays in this
browser and is used for nothing but building the address a round opens. The
Check-ins tab tells you whether it has been picked up yet.

Until it has, a Meesho round lands on the Meesho home page instead, and opening
that is usually what teaches it — so the round after that goes to the right place.

The three address boxes are an override for the rare case where a round is landing
somewhere wrong. Anything that is not a secure address on that portal's own site is
dropped rather than saved, so a mistyped or wrongly pasted link can never send a
round off to another website.

**Do one round now** runs a round immediately so you can watch it work rather than
waiting to find out. Beside it, **What the rounds did** lists what each round
actually clicked.

### The record — 15 days of runs

Both lists — **What the rounds did** (Check-ins tab) and **What it accepted for
you** (Accepting tab) — keep **15 days**, and both are tables that start with Date
(written once per day, so a day reads as one block), Time and Portal. The accepted
table goes on with SKU, Due and Result.

**What the rounds did**

| Column | What it holds |
|---|---|
| What it did | The order tabs it clicked through, in order |
| How it went | Anything worth knowing — "in your own tab", or what stopped it |

Anything that needs your attention — a portal wanting a sign-in, a page that never
answered, a word it could not find — is **shaded**, so you can find the bad days
without reading every line of a fortnight.

Older than 15 days is thrown away by itself. **Clear this list** empties it now.
Nothing here is sent anywhere; it is written in your own browser and only you can
read it.

### What it will not do

- **It will press the portal's own Log in button once**, because browsers usually
  have the sign-in saved and that one press walks straight through. It never types
  a password, never fills a box, and never touches your saved passwords. If the
  portal wants something typed, that is yours to do.
- **If it cannot get in, the portal is paused, not dropped.** The tab is left open
  with a line across the bottom asking you to sign in, and the round carries on to
  the next portal. **Sign in in that tab and it picks up by itself** — it finishes
  that portal's round there and then, and the next round treats it normally again.
  Sign-in tabs do not pile up, because the next round borrows the same tab rather
  than opening another one.
- **It does not work when your browser is closed.** It is a browser extension, not
  a service running somewhere — if the browser is shut, no rounds happen.
- **It does not read your orders.** It reads tab names to find them, and nothing
  else. No order details, no customer information, nothing about your account.
- **It does not accept, cancel, or change anything on your orders.** It clicks the
  order tabs, and it closes pop-ups that are in the way. Closing a pop-up is the
  one place where it is working something out rather than being told, so the rules
  above are what keep that narrow — and everything it closed is written down
  against the round, so you can see it.
- **It never touches the tab you are looking at.** This is worth being exact
  about, because it does sometimes act in a tab *you* opened. Before it clicks
  anything it asks the extension whether this tab is part of a round, and there
  are only three answers that are yes:
  - a tab the extension opened for the round;
  - a **background** tab of yours already on that portal, which the round borrows
    rather than opening a fourth Meesho tab — and puts back on the page it was on
    when it is done;
  - a tab that was left open asking you to sign in, once you have.

  If you are actually looking at that portal, the round skips it entirely. On
  every other tab the answer is no, and it does nothing for the life of that page.

### One thing to think about before you switch it on

The platforms count how often you open your orders because they are trying to
measure **you** — whether there is somebody paying attention to this shop. If the
extension does that looking for you, the number stops being about you.

Nothing here fakes data, breaks into anything, or hides what it is. It opens your
own portal, with your own login, and clicks your own tabs — the same pages you
would have opened yourself.

One part of it is worth being plain about rather than leaving you to find: the gap
between rounds is random, and so is the pause between clicks. That is deliberate.
Three clicks in the same instant, at the same minute of every hour, does not look
like somebody at a screen — and this is written to resemble somebody at a screen.
Say it out loud and it is clear enough what it is, which is the point of saying it.

A platform looking closely could take the view that an automatic round is not the
same as a seller checking in. It is your shop and your call; this is written down
so you make it knowing where it stands. The same warning is on the Check-ins tab.

### It uses a tab you already have open

Before opening anything, a round looks to see whether that portal is already open
in a tab of yours. If it is, it uses that one — a tab you already have is already
signed in, which a brand new one may not be, and it is one fewer tab on your
screen.

- **Nothing is ever closed.** Your tab is put back on the page it was on, and a tab
  the extension opened is left on your orders page — so the next round finds it
  already open and already signed in, and there is no login to get past again. One
  tab per portal, and no more than that.
- **If you are looking at that portal right now, the round skips it.** Working in a
  page you are reading would take it out from under you — and there is nothing to
  prove anyway, since being on it is the very thing a check-in stands in for.
- The list of rounds says which ones used your own tab.

### Three page loads, then it stops

Portals redirect on the way in — to a sign-in page, to a marketplace picker, from
a front door into the real panel — and every one of those starts the round's work
over. So a round is allowed three goes in a tab and no more. One was not enough:
Meesho's front door redirects on the way in, which used up the only go and left
the round waiting for an answer that never came. Anything still bouncing after
three is a loop, and gets nothing.

A round does also reload a tab on purpose in one case: when the address it wants
is the one the tab is already showing. Without that the browser does nothing at
all, and the round sits waiting on a page that never loaded.

### If a round stops early

The list on the Check-ins tab will say something like:

```
stopped: could not find "Ready to Ship" on the page
            page: Orders · Meesho Supplier  —  supplier.meesho.com/panel/orders
```

That means the tab is called something else now — portals rename things. The
second line names the page it was actually looking at, which is what tells you
whether the word is wrong or whether the portal put a different page in front of
it. The words it looks for are a short list in the extension, and correcting them
is a small change. Report what it said and it gets fixed.

---

## Tool 4 — accepting orders on its own

**Where it works:** `seller.flipkart.com` and `supplier.meesho.com`.
**Out of the box:** off, and it stays doing nothing even once it is switched on
until you have named the SKUs you are happy for it to take on.

### Read this part first

Every other tool in here presses buttons that only rearrange your own screen. This
one is different. **Accepting an order is a promise to dispatch it by a date, and
that promise is yours.** If it is missed, the penalty lands on your account, not on
this extension.

So this tool is built the opposite way round to everything else: it assumes the
answer is no. It will not accept an order unless it has been told yes about that
particular SKU, the order is due soon enough, and you have not already had your
fill of that SKU for the day. And if there is anything it cannot read — most of
all the date an order is due — it leaves that order alone and writes down why.
It never guesses in the direction of accepting.

### Why it exists

Orders arrive all day. Each one sits waiting to be accepted, and the clock on the
dispatch deadline is already running while it waits. Accepting them is a few
hundred identical clicks that have to happen at some point anyway — but not all of
them should be accepted the moment they land. An order due next week does not need
taking on today, and a SKU that is nearly out of stock should not keep being
accepted just because the orders keep coming.

That is the whole idea: accept the ones you would have accepted anyway, and leave
the rest for you to look at.

### The three switches, and all three have to be on

1. **Switch it on.** Dispatch panel → *Accepting* tab → tick
   **Let it accept orders for me**, then Save.
2. **Switch on the portal** — Flipkart, Meesho, or both, in the same place.
3. **Tick your SKUs**, on each portal's own orders page. This one is not on the
   panel, because the list of SKUs is on the orders page.

If any one of those three is missing, nothing is accepted. The list on the
Check-ins tab (**What the rounds did**) says which one it was.

### Ticking your SKUs, and setting a daily limit

Go to the orders page and find the Kartaan Dispatch panel:

- **Flipkart** — Orders → Active Orders → **To Accept**. The panel is bottom-left.
- **Meesho** — Orders → **Pending**. The panel is bottom-left.

Then:

1. Press **Scan SKUs**. It lists every SKU waiting on that tab, with how many
   orders each has.
2. **Tick** the ones you are happy for it to accept without asking you.
3. Beside any SKU, type a **number** — the most of that SKU you are willing to take
   on in one day. **0 means none of it today.** Leave it blank and there is no limit
   on that SKU beyond the daily ceiling for the whole portal. The count starts again
   each day.

   Orders you accept yourself, by hand, are not counted here. These numbers bound
   what happens while you are not watching.
4. Press **Save ticks**.

**One thing worth knowing about that list.** The same ticks are used two ways, and
they mean opposite things when nothing is ticked:

| | Nothing ticked means |
|---|---|
| **Start**, pressed by you on the Flipkart panel | work through **all** of them — you are sat there watching |
| **Accepting on its own** | accept **nothing** — a list nobody has filled in is not permission |

The panel says this on screen too. If you have ticked SKUs for a by-hand run in the
past, those same ticks are what accepting-on-its-own will use, so it is worth
looking at the list once before switching it on.

### One press on Flipkart can be many orders

This is the most surprising thing about the Flipkart side, so it is worth saying
plainly. A row on the To Accept tab is a **group of orders**, not one order — its
button reads **"Accept All 12 Order(s)"**, and one press takes all twelve.

All the counting here is in **orders**, never presses. If a SKU has a daily limit of
5 and the next row would take 12, that row is left alone entirely — it does not take
5 of them, because Flipkart's row is all-or-nothing. Before pressing, it checks the
number on the button still matches the number it counted; if they differ, it presses
nothing and says so.

Meesho is the simple case: one row is one order.

### Choosing how far ahead it goes

On the panel, Accepting tab:

- **Accept orders due within \_\_ day(s).** `0` means only what is due today. `1`
  means today and tomorrow. Anything due further out is left alone. If today is the
  4th and an order is due on the 9th, a setting of 1 leaves it — there is no reason
  to take on next week's deadline this afternoon.
- **Also accept orders already past their date.** These are the urgent ones, so
  this starts switched on. Turn it off if you would rather look at late orders
  yourself.
- **Never accept more than \_\_ orders in one go**, and **no more than \_\_ per portal
  per day.** The daily one is the one that matters: a round happens every 20 to 60
  minutes, so a per-run ceiling on its own would still allow several hundred a day.
  The daily number counts every order accepted on that portal since the morning,
  including SKUs you left without a limit of their own, and it starts again each day.

### Where the date comes from, on each portal

The two portals show it in completely different places, and this matters if a date
ever gets read wrongly:

- **Flipkart** groups the To Accept tab under headings — *"Dispatch by 12 PM,
  Tomorrow (48)"*, *"Breached Orders (11)"*. The date is on the **heading**, not on
  the rows.
  **So on Flipkart it is all or nothing for the whole tab.** If every heading on the
  tab is due soon enough for you, it works through them. If even one heading is too
  far out, it accepts **nothing at all** and tells you which heading stopped it —
  because the page gives no reliable way to be sure which group is on screen at the
  moment of a click, and guessing would mean taking on next week's deadline. When
  that happens, either widen "due within" or clear that group by hand.
  **If a Flipkart tab has no headings at all, nothing on it is accepted** — with no
  heading there is no date, and without a date it will not press anything.
- **Meesho** puts a **Dispatch Date/SLA** column on every row — *"05 Sept"*, often
  with *"Breaching Soon"* beside it. So it is decided one order at a time. That
  column is found by its heading name, never by counting across; if Meesho renames
  it, the run stops and says so rather than reading the wrong column.

### When it runs

At the end of each portal check-in round — so it follows the same timer, the same
working hours, and the same random gaps as Tool 3. There is no "accept now" button
anywhere, on purpose: one way in is easier to keep safe than two.

**Which means it needs check-ins switched on.** Accepting happens at the end of a
round, so with check-ins off there is no round and nothing is ever accepted. The
Accepting tab tells you if you save with one on and the other off.

It skips a portal when:

- you are looking at that portal yourself — you are handling it, so it stays out of
  the way;
- a run on that portal is already going;
- a by-hand run from the Flipkart panel is going.

### What it will not do

- **It will not accept a SKU you have not ticked** (unless you deliberately untick
  *Only the SKUs I have ticked*, which the Accepting tab warns you about).
- **It will not accept an order whose date it cannot read.** No exceptions.
- **It will not press anything on Amazon.** Amazon is not in this tool at all.
- **It will not press Cancel, or anything else on the row.** The only thing it
  presses to accept an order is Accept. It does also open a row, switch to another
  page of the list, or open a collapsed group — it has to, to see what is there —
  but nothing it opens commits you to anything.
- **It will not press a button in a box that was already open** when it clicked. On
  both portals it notes which boxes were on screen before it pressed anything, and
  will only answer one that appeared afterwards.
- **It will not press a button that reads the same as the one it just pressed.** A
  confirmation has to say Confirm, Yes, Yes-accept or Proceed. "Accept" is
  deliberately not on that list: every order row's button says Accept too, so a rule
  that accepted it could not tell a confirmation from the next order. On Meesho,
  anything else it does not recognise means it presses nothing, writes the box's
  exact words into its log, and stops so you can look.
- **It will not keep going in a tab you are reading.** It works in its own
  background tab, it will not start while you have that portal in front of you, and
  if you switch to the tab it is working in it stops there and then. It picks the
  work up at the next round, once you have moved on.

### Seeing what it did

The Accepting tab has a list, **What it accepted for you** — every order it
accepted over the last 15 days, newest first, with the SKU and when it was due.
That is the list to check after a day out. Anything that did not go through is
marked in amber. The portal panels also keep their own running log of the same thing, in
more detail, while their tab is open.

### If you want to stop it

Untick **Let it accept orders for me** on the Accepting tab and press Save. A run
already going checks that setting before every order, so it stops after the one it
is on. You can also press **Stop** on either panel — the Flipkart one and the Meesho
one both have it — or close the tab it is working in.


---

## Tool 5 — Copy product details

Open a product page on Amazon.in, Meesho or Flipkart, right-click it and choose
**Kartaan Dispatch: Copy product details**. A Chrome notice says "Copied, now paste it into your chat"; paste into ChatGPT,
Gemini or Claude. The block starts with `=== KARTAAN DISPATCH PRODUCT DETAILS v1 ===` and has
one `field: value` line each for the title, price, MRP, rating, seller, category, description,
bullets, specifications and image links (Amazon). On Meesho and Flipkart the block also carries `page_text`, the text that product page shows (price, MRP, highlights, seller), because their pages do not give clean fields; Amazon pages give separate lines for each. It works only on the shop's own product pages, not on seller portals. It reads only the page in front of you, only when
you choose it. If the page is a robot check or shows no product, it says so and
copies nothing. It uses the `activeTab`, `scripting`, `contextMenus` and `clipboardWrite` permissions.

## Tool 6 — Use Dispatch from your AI

Off until you turn it on. On the panel, Tools tab, the card **Use Dispatch from your AI** has one button, **Let my AI run Dispatch**. Pressing it makes the browser ask for one permission (to talk to the Kartaan Bridge on this computer); say yes and the card changes to **On — Kartaan Bridge found**. **Stop** turns it off again. It stays on when Dispatch reloads or Chrome is restarted.

**What you need.** The Kartaan Bridge installed on this same computer, and an AI app of your choice on this same computer that works with MCP (today the Dispatch setup adds itself to Claude). An AI in a browser tab cannot reach it. Once the Bridge is installed, close Chrome fully and open it again. If your AI app was open during the install, restart it. If you installed the AI app after the Bridge and it does not show the Kartaan tools, double-click the Bridge program once more, then restart the AI app.

**What your AI can do.** Read Dispatch's status (version, each platform's cutoff and print times, next print, whether check-ins are on, what is waiting), what the last print runs did, and what the last check-in rounds did. Set one platform's cutoff. Read the last stop of each platform's print. Print one platform's labels, the same as **Print now**: you still say whether the labels came out. Read which prints wait for that answer, and hand on your Yes or No (as soon as the Kartaan Bridge on your computer offers it). Do one check-in round now: if **Let it accept orders for me** is on, that round also accepts orders under your own Accepting settings, so ask your AI to tell you before it does that.

**Safeguards.**
- A print or a check-in round waits until the computer has been left alone for 3 minutes; a Yes you hand on presses Mark RTD at once, as on the pop-up. A print or a round your AI asked for while you are working starts after you stop.
- It stays on until you press **Stop**, also through a Dispatch update, a Chrome restart and a Kartaan Bridge update. If the Bridge closes or restarts, Dispatch connects again by itself within a minute; the card says what is wrong meanwhile.
- Each Chrome profile on the computer connects on its own.
- Only you can see whether the labels came out, so your AI app should answer that question only with what you told it. A Yes marks the orders printed and, on Flipkart, presses Mark RTD; the list of last runs says which answers came from your AI app. Your AI app cannot change any setting except a cutoff.

If the Bridge is missing or too old, the card says so and shows where to get it.

## Getting updates

Because this is installed from a ZIP rather than from a browser's store, it does
not update itself. Browsers only do that for extensions installed from their own
store, and there is no way around it on Windows.

So instead it tells you. Once a day it checks whether a newer version exists, and
when there is one a line appears in the Dispatch panel — click the extension's
icon to open it — and on the Flipkart panel, with a download link.

**To take an update:** unzip the new version **over your existing folder**, then
go to `chrome://extensions` and press the reload arrow on Kartaan Dispatch. Keeping
the same folder is what keeps your settings and your panel position.

Nothing installs itself and nothing is forced on you.

---

## What it does with your information

Nothing leaves your computer, with two exceptions, described below.

- No account, no login, no analytics, no tracking.
- What it remembers — how far a run has got, which SKUs you ticked, where you
  dragged the panel — is stored by your own browser, on your own machine.
- It reads the pages named above only to find the buttons to press and to list
  your SKUs. That information is used on the page it came from and nowhere else.
- It asks the browser for three things: `storage`, to remember the items above
  between page loads; `downloads`, used only to file a shipping label into your
  Downloads folder in the seconds after you press Print Labels — files you
  download yourself are never touched, renamed, moved, or read; and `alarms`,
  which holds the time the next portal check-in is due and nothing else; and
  `notifications`, which tells you when a print starts, stops or needs your answer, on your own computer only; and
  `idle`, which only answers whether the computer was used in the last 3 minutes; and
  `activeTab` with `scripting`, used only when you choose Copy product details, to read the
  one product page you are looking at; and `contextMenus`, which puts that one line on the
  right-click menu of those shop pages; `identity`, which gets the Google pass for your
  order record after you press Allow; and `clipboardWrite`, which only lets it put the
  copied product details on your clipboard.

**Your order record:** if you keep one in the Label Cropper and press **Allow** on the Printing
tab, your printed orders, with the buyer's name and address from the label, are written to your
own Google Sheet. Nothing goes to Kartaan. Orders that still have to be written wait in your
browser for at most 7 days.

**The update check:** once a day it reads a small public file on
`raw.githubusercontent.com` — in this extension's own public repository, the same
place the download comes from — to find out the newest version number, so it can
tell you. Nothing about you is sent; it is the same kind of request as opening a
web page.

The full detail is in [PRIVACY.md](PRIVACY.md).

---

## When something goes wrong

**The panel is not there on Flipkart**
Check you are on Active Orders, and press **F5**. If you have just installed or
updated the extension, a tab that was already open is still running the old copy
and needs refreshing.

**The panel's buttons do nothing at all**
Same cause, same fix: press **F5**. This happens after the extension is reloaded —
the copy running in an already-open tab is orphaned. The panel usually says so.
Note that going to the same address again is *not* enough; it has to be a refresh.

**Probe says 0 orders found**
Stop, and do not press Start. It means Flipkart has changed the page and the
extension no longer recognises the buttons. Send the Probe line to Kartaan.

**A label is stuck and the run is waiting**
Your browser is asking you where to save it — there will be a save box on screen.
Save it and the run continues. To stop being asked every time, change the setting
described under [printing labels](#printing-labels--one-browser-setting-worth-changing).

**It stopped and said the session expired**
Your Flipkart login timed out. Log in again and press Start; it carries on from
where it stopped.

**It stopped saying clicks are not doing anything**
It clicked several orders in a row with no effect, so it stopped rather than
continue blindly. Press Probe and send the log to Kartaan.

---

Questions, or a repetitive click you would like killed next:
[kartaan.com](https://kartaan.com)
