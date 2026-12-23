# Edge Add-ons submission — what to paste where

Everything below is ready to copy into Partner Center. Nothing here needs changing
unless you want to reword it.

## Before you start

1. Register (free) at <https://partner.microsoft.com/dashboard/registration/> using
   your Microsoft account, and choose the **Microsoft Edge** program.
   There is no fee for Edge — unlike Chrome, which charges $5.
2. Build the upload file: `node tools/make-zip.js`, which produces
   `kartaan-dispatch-1.8.20.zip` with `manifest.json` at the top level.

## Listing fields

**Name**
Kartaan Dispatch

**Short description** (under 132 characters)
Accepts orders, prints labels and marks orders ready to dispatch on seller sites. The VMS packing box clears itself.

**Description**
Kartaan Dispatch removes small, repetitive clicks from the tools that seller and warehouse teams use all day. It is free, from Kartaan.

We are sellers ourselves. Every tool in here was built to solve a problem we ran into in our own warehouse, and then shared publicly so anyone else caught by the same thing can use it.

VMS packing screen — the AWB box clears itself:

On the SynLabs VMS operator screen, scanning an AWB starts the recording on its own. But stopping it leaves the old number sitting in the box. So between every two parcels you have to click Stop, wipe out the old AWB by hand, and click the box again before the scanner will type into it.

This extension does those last two steps for you. Click Stop, and the box empties itself and takes the cursor — the next parcel scans straight in. Over a shift, that is hundreds of clicks you no longer make.

Flipkart Active Orders — one order at a time, without you sitting there:

Flipkart's bulk actions on Active Orders normally work fine. But now and again they do not go through, and until they do, every order has to be handled with its own individual click. When you have a hundred of them, that is an hour of clicking.

Kartaan Dispatch puts a small panel on the Active Orders page that works through the list for you — marking orders ready to dispatch, printing shipping labels, or accepting new orders, depending on which tab you are on. You can scan your SKUs first and tick only the ones you want to work through. It never starts on its own: you press Start, you set how many to stop after, and you can press Stop at any time.

Printing labels saves each one into a Kartaan Dispatch Labels folder inside your normal Downloads folder.

Portal check-ins — off until you switch them on:

Flipkart, Meesho and Amazon all take note of how often a seller is actually on the portal looking at their orders. If you would rather not stop what you are doing to open three portals every half hour, Kartaan Dispatch can do that round for you: it opens each one behind whatever you are working on, clicks through the order tabs, and leaves the tab open — one per portal, already signed in, so the next round has no login to get past.

You set the hours it may do this in, how far apart the rounds are, and which portals are included. It is off out of the box, it reads no order or customer details, and nothing from those pages ever leaves your computer.

Accepting orders — off until you switch it on, and still off until you name the SKUs:

Orders arrive all day and each one has to be accepted before it can be packed. Kartaan Dispatch can do that for you on Flipkart and Meesho — but only within limits you set, because accepting an order is a promise to dispatch it by a date. You tick which of your own SKUs it may accept, you set how far ahead it may go (only what is due today, or today and tomorrow, or up to 30 days out), and you can put a daily number against any SKU so it never takes on more of something than you have — 0 for none of it today, blank for no limit. There is a daily ceiling for the whole portal as well. On Flipkart a single row can cover several orders at once, and every limit is counted in orders rather than presses, so those limits mean what they say. The only thing it presses to accept an order is Accept — it also opens rows, groups and pages in order to read them — and if it cannot read when an order is due, it leaves that order alone.

It is off out of the box, and switching it on is not enough on its own: until you have ticked at least one SKU, it accepts nothing at all.

Privacy: Kartaan receives nothing about you or your buyers. No tracking, no analytics. What it remembers stays in your own browser. If you keep an order record and press Allow, your printed orders are written to your own Google Sheet. It makes one network request itself: once a day it reads a small public file in its own public GitHub repository to see whether a newer version is out, so it can tell you. Nothing about you is sent in it.

More free tools are on the way. Learn more at kartaan.com

**Category**
Productivity

**Privacy policy URL**
⚠️ NEEDS A PUBLIC HOME. The repository is private, so the GitHub link 404s for the
reviewer and the submission will be rejected. Publish the text of PRIVACY.md at a
public URL first — `https://kartaan.com/privacy` is the obvious one — and put that
URL here.

**Website**
https://kartaan.com

**Support / contact**
https://kartaan.com — the contact details live there.
(Do NOT put a personal email address in this field. If Edge insists on an email
rather than a page, use a business address on the kartaan.com domain.)

**Search terms**
vms, packing, awb, warehouse, barcode scanner, flipkart, meesho, amazon, seller tools

## Questions the review asks

**Does your extension use remote code?**
No. All code is in the package.

**Why do you need the permissions you request?**

*storage* — the Flipkart tool works through a long list of orders one at a time and
has to survive the page reloading mid-run. `storage` holds how far the run has got,
which SKUs the user ticked and any daily number they set against each, how many of
each SKU have been accepted today, the list of orders that were accepted, where the
panel was dragged to, and the panel's log. It also holds, for at most 7 days, printed orders
(with the buyer's name and address) that still have to be written to the user's own order
sheet. None of it is sent to the publisher.

*downloads* — the Print Labels tool exists to get shipping label files onto the
user's disk. `downloads` is used to file each label into a "Kartaan Dispatch Labels"
folder inside the user's own Downloads folder and to report whether it saved
successfully. It is armed by the extension only in the seconds after the user
presses Print Labels, and is completely inert at all other times: downloads the
user starts themselves are never touched, renamed, moved, or cancelled. The one exception:
for a finished download, the file name and originating site are checked, so that a
Meesho label file the user downloaded by hand is not printed a second time; the
file is not opened.

*notifications* — shows the cutoff reminder you set in the panel, one small
notice at the time you chose. It reads no page, and the times stay on your computer.

*alarms* — the portal check-in feature has to know when the next round is due. A
browser alarm is the only timer that survives a Manifest V3 service worker being
suspended, which happens within about 30 seconds of idle. It stores one scheduled
time and is used for nothing else.

*nativeMessaging* (optional, asked only when the user turns on "Let my AI run Dispatch") — lets the extension talk to the Kartaan Bridge, a program the user installs on the same computer, so the user's own AI app can read Dispatch's status and ask it to set a cutoff, print labels or do a check-in round. Off by default; the user can press Stop at any time; it stays on until the user presses Stop. While the permission is given, the extension stays connected to the Bridge so it can ask the Bridge's queue before a print or a check-in, whether the switch is on or off. Nothing is sent to Kartaan.

*idle* — before a timed check-in round, the extension asks whether the computer
has been used in the last 3 minutes, and waits if it has, so a round never opens
while the seller is working. Only the browser's "active / idle / locked" answer is
read; nothing is stored or sent.

*contextMenus* — one right-click menu line, "Kartaan Dispatch: Copy product details", shown
only on Amazon.in, Meesho and Flipkart shop pages. It reads nothing by itself.

*identity* — asks Chrome for a Google access token with one scope, `drive.file`, after the user presses Allow. The token is handed to the
user's own Label Cropper tab (kartaan.com/label-cropper), which writes the printed orders to the user's own order sheet with it. The
extension never stores the token and reads nothing else from the Google account.

*clipboardWrite* — puts those product details on the clipboard when the user chooses that line.
It only writes; the clipboard is never read.

*activeTab* and *scripting* — that "Copy product details" line. When the user
chooses it, the browser lets the extension read the one tab in front of them, for that
press only, and a small reader collects the product's public details (title, price,
description, specifications, rating, image links; on Meesho and Flipkart, the text that product page shows) and puts them on the clipboard.
Nothing is stored or sent. It works only on the shop pages of Amazon.in, Meesho and Flipkart (not their seller portals) and
does not get past a robot check.

The three seller portals are also listed under `host_permissions`, for one reason:
before a check-in round opens a new tab it asks the browser whether that portal is
already open in a tab of the user's own, and uses that instead. Answering that
question needs permission for those hosts. It is used for nothing else — no other
site is queried, and tabs on any other site are never looked at.

*Host permissions and content script matches* — `https://*.synlabs.io/*` and
`https://seller.flipkart.com/*` are required for the content scripts to run on
those pages. `https://supplier.meesho.com/*` is required for the portal check-in
script and for the order-accepting script, which runs only on the user's own
Pending orders tab and reads only the order number, the SKU code and the dispatch-by
date from each row. `https://storage.googleapis.com/*` is required for the label download: Meesho serves a seller's label PDF from its own Google storage link, and the extension reads that one file back (without cookies, only the label Chrome is saving at that moment) to hand it to the Label Cropper tab; nothing is sent anywhere else. `https://sellercentral.amazon.in/*` is required for the portal check-in
content script alone — nothing on Amazon is ever clicked beyond its order tabs. That script does nothing at
all unless the user has switched check-ins on AND the background worker confirms
this tab is part of a round — which it does for a tab the extension opened, for a
background tab the user already had open on that portal (borrowed for the round and
put back on the page it was on afterwards), and for a tab left open asking the user
to sign in. It never acts in the tab the user is looking at: if they are on that
portal at the time, the round skips that portal. It clicks the site's own order
tabs, closes pop-ups that are in its way, and reads nothing else. One further use,
named for completeness: on a Meesho panel page it reads the seller's own account
code out of the address bar, so a round can find their orders page without asking
them to paste it. That code stays in the browser. `https://raw.githubusercontent.com/*`
is used once a day to read a single small public file holding the current version
number — it sits in this extension's own public repository, the same place the
download comes from — so users on a manual install can be told when a new version
exists. Nothing is sent in that request and no other site is accessed.

**Is any user data collected?**
Not by the publisher: there is no analytics, no tracking and no publisher account or server.
Declare on the store's data form: personally identifiable information (buyers' names and
addresses on the labels) and authentication information (a Google access token). Both are
handled only to write the user's own orders to the user's own Google Sheet, after the user
presses Allow; the token is never stored. The use of information received from Google APIs
adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.
The extension itself makes one network request — a once-a-day read of
`https://raw.githubusercontent.com/kartaan-com/kartaan-click/main/version.json`,
a small public file in the extension's own repository containing
the latest version number. It is a plain GET with no parameters, no identifiers
and no request body. Nothing about the user or their browsing is in it.

**Testing instructions for the reviewer**
Both tools sit behind logins the reviewer will not have — a SynLabs VMS operator
account and a Flipkart seller account — so the behaviour is best confirmed from the
source, which is small:

- `content/vms-awb.js` — about 90 lines. Reads and clears the text box with id
  `awbInput` on the VMS screen. No `fetch`, no `XMLHttpRequest`.
- `content/fk-orders.js` — the Flipkart panel. It only ever presses buttons that are
  already on the page, and only after the user presses Start. No `fetch`, no
  `XMLHttpRequest`.
- `background.js` — three jobs: saving a shipping label, the once-a-day version
  check, and the scheduling half of the portal check-ins. Every download path in it
  returns immediately unless the panel armed it within the last 60 seconds. (The Meesho print
  run also notices a finished `Sub_Order_Labels` download, by name and site only.)
- `content/checkin.js` — the portal check-in. It asks the background worker on
  every page load whether this tab is part of a round, and on almost every tab the
  answer is no and it does nothing for the life of the page. The answer is yes for
  three tabs and no others: one the extension opened for the round; a **background**
  tab the user already had open on that portal, which the round borrows rather than
  opening another and puts back on the page it was on afterwards; and a tab left
  open asking the user to sign in, once they have. If the user is actually looking
  at that portal, the round skips the portal entirely. So it is accurate to say it
  never acts in the tab in front of the user — not that it never acts in a tab the
  user opened. When the answer is yes it clicks a short, fixed list of the site's
  own tab names, and closes pop-ups that are in the way under the rules set out in
  MANUAL.md. No `fetch`, no `XMLHttpRequest`, and it reads no order data.
- `panel*.js` — the Dispatch panel. Shows and saves the settings for printing, accepting and check-ins, and the result of that version check.
- `toolbar.js` — the toolbar icon opens the panel; the right-click Copy product details line.

Searching the package finds two `fetch(` calls, and only one of them leaves the
machine:
- `background.js` — the version check described above. The only remote request in
  the extension.
- `content/fk-orders.js` — reads a `blob:` address, which is a file the Flipkart
  page has already built in local memory. Nothing leaves the machine. This one is
  a temporary diagnostic behind `const BLOB_TEST`, removed before submission.

There is no `XMLHttpRequest` anywhere. The only URLs in the package are
`seller.flipkart.com`, `supplier.meesho.com`, `sellercentral.amazon.in` — the three
seller portals the user already works on, opened only for a check-in round — and
`storage.googleapis.com` for Meesho's own label file (read back once per label, after the user presses Print), and
`raw.githubusercontent.com` for the version file, which is read once a day, and
`*.synlabs.io` for the VMS tool described above, and `kartaan.com/label-cropper/`, the
publisher's label page, which the extension opens in a tab for each print: the labels are
cropped inside that page in the user's own browser, and it writes the order record. One more
address appears in the package but is never requested by the extension: `github.com`, which is
the download address carried in the version file, the link to the manual on the panel, and
referenced in the included README. It is opened only if the user clicks it.

## Screenshots

Edge asks for at least one, 1280x800 or 640x480. Use a shot of the VMS packing
screen with the Dispatch panel open, and one of the Flipkart Active Orders panel.
Blur any real AWB numbers, order IDs and customer details first.
