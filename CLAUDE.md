# Folio — working notes for Claude

Personal stock-portfolio PWA (India/NSE). Vanilla JS, **no build step, no framework, no
dependencies**. Everything the app does is in `index.html`. Read this file before changing
anything — the operational gotchas below have all bitten before.

## Start here (first session on this project)

1. **Two version strings move together.** Every app change bumps `BUILD` in `index.html` **and**
   `CACHE` in `sw.js` to the same `vN`. Skip one and the user never sees the change.
2. **The backend is not built from this repo.** `relay/Code.gs` is a *copy*. The deployed script
   is edited in the Apps Script browser editor, then Deploy -> Manage deployments -> pencil ->
   New version. Read the live editor content before changing it, and write the copy back here
   afterwards. Verify with `?action=ping`.
3. **Never ask for the PIN**, and never type one. Ask the user to sign in in their own browser,
   then drive checks through that signed-in page.
4. **Verify on the live app before saying it works.** The user has been burned repeatedly by
   "done" claims that were only true in the source. Load the deployed build, exercise the actual
   path, and compare real numbers. For data-safety claims, prove the invariant (see *Verifying
   against real data*).
5. **This repo is public and holds code only.** Portfolio data lives solely in the owner's Drive.
   Never commit a document, an export, a PIN or a screenshot of holdings.
6. **The owner is not a programmer — write to him accordingly.** Plain English, the decision
   first, no jargon or file paths in replies. Technical reasoning goes in this file instead.
   See *Talking to the owner*; getting this wrong has already cost a round trip.

## Live URLs

| Thing | Where |
|---|---|
| App | https://ankit-icici.github.io/folio/ (GitHub Pages, published by the *Check and publish* workflow on every push to `main`) |
| Repo | https://github.com/ankit-icici/folio (public — code only, **never** portfolio data) |
| Backend | Google Apps Script web app on the owner's own Google account (ask the owner; not recorded here) |
| Apps Script project | **"Folio backend (portfolio app)"** — `https://script.google.com/home/projects/1CpID_Y5jaqO31kbsUSqOEFVgaNPjilXJV1xxO15piummuwCAKSPB-njp/edit` |

The backend `/exec` URL is hardcoded as `BACKEND` at the top of the `<script>` in `index.html`.
`relay/Code.gs` is the deployed backend source, kept in sync by hand.

### Starter prompt (what to paste into a fresh session)

The short form the owner actually uses, and it is enough — this file carries the rest:

> Work on my portfolio app: https://github.com/ankit-icici/folio — clone it and read CLAUDE.md
> fully before anything else. Then: *[the request]*

**Both halves of that are load-bearing.** There is no local copy on the owner's machine, so a
session starts with nothing to read; and because the repo does not exist at session start, this
file is **not** picked up automatically the way a CLAUDE.md in an already-open project would be.
Drop either half and the next session starts guessing. "Fully" matters too: the rules that bite
(two version strings, never deleting a sold-out stock, `keep:1`) are spread all the way down.

Longer form, when the task needs the browser:

> …The live app is https://ankit-icici.github.io/folio/ and my data lives in my own Google Drive
> behind an Apps Script backend — that backend is edited in the Apps Script browser editor, not
> from the repo. I'm signed into that Google account in Chrome along with my broker portals, so
> use my browser for anything needing a login and ask me to sign in rather than asking for
> credentials. Verify changes against my real data in the live app before telling me they work.

Anything the owner must decide is under *Open decisions / backlog*. Ask; do not guess.

## Talking to the owner

**The owner is not a programmer.** He owns this app and makes every real decision about it, but
he does not read code and does not follow git or deployment jargon. A technically correct report
he cannot parse is a failed report — it leaves him unable to decide, which is the entire purpose
of reporting to him. This was learnt the hard way: a summary written in normal engineering
register got the reply *"didnt understand any of it. can you explain to me in a more-simpler,
easy to understand language. i am non tech guy."*

- **Lead with the plain-English situation, then the decision he has to make, then a
  recommendation.** Reach for an everyday analogy over precision he cannot use.
- **Keep commands, file paths, function names and flags out of replies** unless he asks for them.
  Say "the tab row stays put when you scroll", not "`#subseg` gets `position:sticky`".
- **Say how worried he should be, in words** — "worth tidying, not worth losing sleep over".
  Be explicit when something is housekeeping rather than urgent, so a blocked or deferred step
  does not read as an emergency.
- **Give him something short to answer.** He replies in a few words ("run", "pin changed",
  "do it"), so end with a clear either/or rather than an open-ended menu.
- **Detailed technical reasoning belongs in THIS file, not in replies to him.** That is what it
  is for: write the mechanism down here, tell him the outcome.
- None of this means hiding bad news or softening a real problem — state those plainly too, just
  in words he can act on. And when a claim turns out to be wrong, correct it outright: he was
  told the leaked username protected his login, and that had to be walked back (see backlog 2).

## Legacy name: "nivesh"

The app was called **nivesh** before it was Folio, and that name still keys everything that
persists, so grepping for "folio" finds none of it: Drive files `nivesh-acc-<hash16>.json`
(`FILE_PREFIX`), and localStorage `nivesh_auth`, `nivesh_cache_<user>`, `nivesh_mask`,
`nivesh_theme`, `nivesh_recent_<user>`, `nivesh_bk_<user>` (when the device copy was last
saved - drives the daily backup nudge), `nivesh_navh` (v96: public fund NAV histories kept on
the device so booked P&L is right at launch; safe to clear, it just re-downloads). Renaming any of them orphans live data or signs
everyone out - leave them alone.

## Files

- `index.html` — the entire app: state, FIFO maths, rendering, sheets, auth, sync, quote polling
- `relay/Code.gs` — copy of the Apps Script backend (deploy target, not built from here)
- `relay/FundMail.gs` — a second, separate Apps Script ("Folio fund mail") that lives in the Gmail
  account the fund houses write to; see *Entries Folio records by itself*
- `sw.js` — offline shell cache. **Bump `CACHE` on every release, and `BUILD` in `index.html`
  to the same `vN`.** They are the update mechanism, not decoration: the page fetches `sw.js`
  with `no-store` on launch, on every return to the foreground, and every 10 min, and says "New
  version available" when the two disagree (see *The new-version message*). Leave them out of
  step and nobody is told, or the message never goes away.
  `BUILD` is shown at the bottom of the Account sheet — ask for it first when the user reports
  a shipped feature as missing; an installed PWA that is only resumed never re-fetches the page,
  which is exactly how one release went unseen.
  **Delete only our own old caches** (v104, 2026-12-27): every app at `ankit-icici.github.io`
  shares one cache store, and until v103 each Folio update wiped the other apps' offline
  copies. `activate` now touches only `folio-v*` and the old `nivesh-v*`; the release check
  enforces it.
- `manifest.webmanifest`, `icon-*.png` — PWA install metadata. **Each icon purpose has its own
  file** (v97): `icon-192/512.png` are `any`, `icon-maskable-192/512.png` are `maskable` (same
  artwork, dark background edge to edge, art inside the 80% safe circle). Until v96 one file was
  listed as both `any` and `maskable`; on 2026-11-13 the owner's Pixel showed Folio as a small
  square on a white circle - the look Android gives an installed app whose icon is not
  maskable - most likely Chrome rebuilt the app from the plain entry (not proven: the maskable
  artwork is unchanged, so the real change is one purpose per file address; other possible
  causes are a plain shortcut instead of an installed app, or a stale installed copy). If it
  recurs, check App info on the phone: an installed app shows its own storage. Never list one
  file twice.
- `tools/excel_smoke.js`, `tools/excel_sync.js`, `tools/excel_extract.js` — the daily Excel's
  release gate, its copy generator and their shared extractor (see *The daily Excel*).
- `tools/nav_test.js` — the release gate's tests for fund prices when mfapi is behind or silent (v108).
- `tools/update_test.js` — the release gate's tests for the new-version message and its Refresh (v109).
- `tools/sync_test.js` — the release gate's tests for two devices saving the same document (v110).
- `tools/auto_test.js`, `tools/mail_test.js` — the release gate's tests for what Folio records by
  itself and for the fund-email reader. Invented funds and amounts only: this repo is public.
- `tools/check_release.py` + `.github/workflows/pages.yml` — the release gate (v97). Every push
  to `main` runs the check, and only a pass is published to Pages; a failure leaves the previous
  build live and GitHub emails the owner. It tests the BUILD/CACHE pair, every pre-cached and
  linked file, the manifest icons (sizes, one purpose per file, both purposes at 192 and 512,
  maskable opaque with art in the safe circle, apple-touch-icon 180 opaque) and duplicate
  function declarations. Run it locally before pushing: `python3 tools/check_release.py`.
  When a new machine-testable rule appears in this file, add it to the check.

## Architecture

Users sign in with **username + PIN** (no email, no OAuth). The backend stores
`sha256(username + ':' + pin)` in Script Properties and keeps each account's portfolio as its
own JSON file in the owner's Drive, named from that hash. The PIN is never stored anywhere and
never reaches Claude — if a task needs a signed-in app, ask the user to sign in themselves.

Backend actions (`?u=<username>&p=<pin>` on every authed call):

- `GET action=ping` → `{ok, v}` (version probe, no auth)
- `GET action=login` → `{ok, u, guest}` (credential check only)
- `GET action=search&q=…` → `{results:[{s,n,x}]}` company lookup for the add-stock typeahead
- `GET action=load` → `{data:<the whole document>, t, quotes?, guest?}` - that is `stocks`,
  `txns`, `history`, `esops`, `mf`, `savedAt`, not just stocks/txns. Pass `&symbols=A,B` to get
  prices in the same round trip. A guest reply has `guest:true` and is missing `esops` and every
  private fund.
- `GET action=navs&codes=A,B[&day=YYYY-MM-DD]` → `{from,to,shut,navs:{code:[{date,nav}]}}` - AMFI's own fund prices for the
  last 15 days, or the 15 around `day`, newest first; `shut` = market holidays; `{navs:null}` when AMFI did not answer (v20, guests too: public data)
- `GET action=mail` → `{mail:<facts>|null}` - what the fund-email reader found (v19, owner only)
- `GET action=quotes&symbols=A,B` → live NSE prices, server-cached 45 s
- `GET action=snapshots` / `GET action=snapshot&day=YYYY-MM-DD|YYYY-MM` → restore points
- `POST {action:'register'}` / `{action:'save', data, force?}` / `{action:'unregister'}`
- `POST {action:'setguest', gp}` — set/revoke the account's view-only advisor PIN (empty `gp` revokes).
  Setting a new one replaces the old instantly, which is the advisor hand-over path.
- `POST {action:'setpin', np}` — owner changes their own PIN. **This renames things**: the data
  file and every `snap-`/`keep-` snapshot are named from `sha(user:pin)`, so all of them are
  renamed in the same call. Miss that and the account opens empty with its history orphaned.
  Refused if the new PIN equals the current one or the advisor's. The advisor PIN is unaffected
  (guests resolve through the owner's stored hash, which is updated in step)

The web app now serves the same code as head (Apps Script deployment **"Version 19"**, whose
`?action=ping` answers **v:21** - two unrelated counters; do not try to align them). The
head-vs-deployed split described under *Monthly off-Drive backup* is therefore closed: deploying
head was safe because the owner's authorisation already covered the Mail and Trigger scopes. A *guest* (advisor-PIN) session may read
`load`, `search` and `quotes` only; `snapshots`/`snapshot` and every POST return `forbidden`,
and its `load` has `esops` plus every `priv` fund (with their sips/swps/txs) deleted server-side.

Data shape (one document per account):

```js
stocks[id] = { name, symbol, pool:'core'|'ipo', price, prevClose, target, rating?, closed?, createdAt }
txns[id]   = { stockId, side:'buy'|'sell', qty, price, date:'YYYY-MM-DD', seq, noLot? }
history    = { ledger:[{d,s,n,b,q,v,a?}], end:'YYYY-MM-DD', sources:'…' }   // optional
```

**Two separate concerns — do not merge them.** `stocks`/`txns` describe **positions** (what is
held now, at what cost). `history` is an imported **cash-flow ledger** covering every real
broker transaction across all of the owner's accounts, and drives **Flows** and the **lifetime
CAGR** only. Keeping them apart is deliberate: broker order histories omit bonus/rights shares
and some brokers only expose 1–2 financial years, so rebuilding positions from them loses
shares and cost basis. `cashFlows()` returns the ledger plus any in-app txn dated after
`history.end`, so nothing is double-counted and new trades flow in automatically.

Ledger row fields are short to keep the document small: `d` date, `s` symbol, `n` name,
`b` 1=buy/0=sell, `q` qty, `v` rupee value, `a` 1 = approximate date (shown as ≈ in the UI),
and on a sell row optionally `gl` / `gs` (broker-stated realised gain, signed rupees, its
long- and short-term parts) - the booked-P&L figure's only source for pre-import sales (v90/91).

- `pool:'ipo'` is the **Satellite** pool (label lives in the `POOL2` constant): counts in the
  dashboard, excluded from allocation % and the rebalance plan.
- `noLot:true` — a ledger record that must show in Flows but must NOT create/consume a lot
  (imported sells whose effect is already baked into the imported holdings). `holding()` skips them.
- `keep:1` — a transaction the user typed in. Flows ignores in-app txns dated on or before
  `history.end` so the imported lots do not double-count against the ledger; `keep:1` exempts a
  hand-entered trade from that cutoff. **Set it on every txn any sheet creates, never on an
  imported one.** Without it, a backdated entry silently vanishes from Flows and CAGR while
  still driving P&L - that is how a real backdated sale once went missing.
- `closed:true` — manual "hide this for good" flag: dropped by `withHolding()`, so it leaves every
  list *and* the Exited group below. Nothing in the UI sets it; it is an escape hatch only.
- **A position sold down to zero leaves the listing on its own (v78).** `all()` is LIVE holdings
  only (`qty > LIVEQ`), and `exited()` picks up the sold-out ones for an **"Exited · fully sold"**
  group under Core / Satellite, showing bought / sold / realised P&L from `realised(sid)`.
  The reason this exists at all: the only way to get a zero-qty stock out of the list used to be
  `delStock()`, which **deletes its txns**, and that silently removed the trade from Flows, from
  the lifetime CAGR and from the month's realised P&L. An intraday round trip (buy and sell the
  whole lot the same day) hit this every time. So:
  - **Never delete a stock to tidy the list** - it now leaves by itself. The exited card
    deliberately has **no Delete button**, only "Buy again" and "Edit"; `delStock()` stays for
    genuine mistakes, reachable from a live card.
  - `realised()` mirrors `holding()` in skipping `noLot` rows, so a flow-only imported record
    never invents a gain. Keep them in step.
  - Exited names are out of the dashboard, the allocation and the Plan automatically, because
    those all read `all()`. `nStocks` counts live holdings only, which is the intent.
  - `renderHeroOnly()` needs no change here: it already calls `totals(all())`.
  - **Search badges read live quantity too (v79).** `symState()` is the one place that decides
    them: `held` from `all()`, `exited` from `exited()`. Both the recents list and the results
    list call it. They used to build `held[sym]=1` from the mere existence of a stock record, so
    a name sold to zero stayed badged **HELD** for ever - reported against a real holding after an
    intraday round trip. Anything new that labels a symbol goes through `symState()`, not
    `Object.values(stocks)`.
- Holdings use **FIFO**: sells consume oldest lots first. `holding()` is the single source of
  truth for qty / invested / avg / P&L — don't recompute elsewhere.
- Prices: `price` and `prevClose` drive day P&L; live polling every 15 s overwrites them for any
  stock with a `symbol`.
- `symbol` carries its **exchange** only when it is not NSE. NSE is bare (`INFY`); a stock
  listed only on BSE keeps its Yahoo suffix (`SONALAD.BO`); the two indices keep their caret
  (`^NSEI`, `^BSESN`). The relay appends `.NS` only when the symbol has neither a caret nor a
  dot, so all three round-trip through one code path. Use `symRoot()` / `symExch()` / `symHTML()`
  to display one - never print the raw symbol.
- Adding a stock resolves the ticker itself: the Add sheet is a typeahead over `action=search`
  and adopts the top match (tap another row to override). There is no ticker field on that sheet;
  the one in the Edit sheet stays, for corrections and for anything the feed cannot find.

### Rebalance maths (Plan tab)

Everything is read against `T2`, the total the plan is being evaluated at — `planCtx()` is the
one place that computes it (core invested + the cash box + any single-stock match).

- `planRowAct` shows `d = target% x T2 - invested`, i.e. the move when the total is already
  fixed at `T2` (the cash box money is counted in `T2` before it is distributed).
- `planMoves` — per-stock what-if amounts, keyed by stock id, values are raw input strings.
  Tapping a stock name in the table seeds one and re-renders; the amount is then freely editable
  (negative = withdrawal) and every row recomputes against the new total. The Action column of a
  stock with a what-if shows what is **still** left to do after that amount, not the original gap.
- `planMatch(inv,t,T2) = d / (1 - t/100)` — the amount to transact in **one** stock so it lands on
  target *after* that trade changes the portfolio total. Only used to seed a new `planMoves` entry.
  Not the same as `d`; don't conflate them.
- `planDilute` — fresh money into the *other* holdings that brings an over-weight name down to
  target with no sale. Shown per row as "or +Rs X in others".
- **Targets cannot add up past 100% (v82).** The red footer sum used to be only a warning. Now
  the `data-plan-t` change handler trims the committed value to `100 − (sum of the other
  targets, drafts included)` before saving, so what is stored in `stocks[].target` can never
  total above 100. While a draft is over the line, `refreshPlan()` shows `TGTMSG` in the
  `.plwarn` line (`data-role="tgtwarn"`); after a trim the handler overwrites it with what was
  trimmed and why. Legacy data already over 100 just shows the warning — each row clamps as it
  is next edited, and a row committed when the others already total 100 clears to "set tgt"
  (deliberate: zero room means no target, not a fake sliver).

### Flows periods (note: the `planBand` rule below belongs to Plan, not Flows)

`flowWindow()` resolves every period to an inclusive `[from, to]` pair — there is no rolling
cutoff any more. Financial years run 1 April to 31 March (`fyStart()` / `fyLabel()` roll over
automatically each April), and "Custom" is a from/to month pair (`flowA`, `flowB`, swapped if
reversed). Choosing a period ticks every month in it (`flowTouched = false`) and the header
totals them; unticking one sets `flowTouched` and shows an "All months" reset. A month the
current period hides is dropped from the selection rather than counted invisibly.
- `planBand(t,T2) = max(500, 2% of the stock's own target value)` is the on-target tolerance.
  It MUST stay in sync with `planDilute`, which solves to that same threshold — a band expressed
  as a share of the whole portfolio makes small positions read "on target" while the dilution
  figure still asks for lakhs. That exact mismatch was a reported bug; keep them coupled.

### ESOPs (ESOP tab)

Employer stock lives in `meta.esops` and is **deliberately outside** `stocks{}` — it must never
reach the dashboard, allocation, Plan, Flows or CAGR. Its price comes from `ESOP_SYM`
(the employer's NSE ticker) fetched alongside the portfolio symbols and parked in `idx[ESOP_SYM]`, not in a
stock record. The user's own sales of employer shares are excluded from the portfolio for the same
reason (employee shares, not investments).

```js
meta.esops = {
  grants: { id: {year, qty, strike, sold} },   // strike is shown as "grant price"
  lots:   { id: {gid, qty, fmv, date?, perq?, cgr?} },  // exercised, sitting in the demat
  pool:   {qty?, fmv?, gpx?, perq?},           // dashboard overrides
  cmp?, taxPerq, taxCg, taxLt   // taxCg = short-term sale rate, taxLt = long-term (v98)
}
```

- **Vesting is derived, never stored**: `VEST = [0.30, 0.30, 0.40]` on the grant year +1, +2, +3.
  `vestedBy(g, year)` is the cumulative figure; a single year's tranche is the difference between
  consecutive years. Verified against the user's own sheet, grant by grant.
- `sold` is what left before the app existed. Without it, `esopUnex()` would report every
  already-sold vested option as "vested, not exercised" — hundreds of phantom options on one real grant.
  Removing a lot as sold adds its quantity to `sold` automatically; keep that link.
- **Two taxes, and they are not the same thing.** *Perquisite* tax is salary tax on
  (exercise price − grant price), paid when you exercise. *Capital gains* tax is on
  (sale price − exercise price). The perquisite rate varied by year (two different rates in this
  account), so the **paid amount** is stored per lot and aggregated into `pool.perq` rather than
  recomputed from one rate — a single flat rate overstated it by a five-figure sum. The PAT tile edits the
  amount and shows the rate it implies. Don't "simplify" this back to a rate.
- `esopPool()` collapses the lots into quantity, average exercise price, average grant price and
  paid perquisite tax; `esopSummary()` turns those into the four dashboard figures. Overriding
  the quantity scales the perquisite pro-rata.
- `eD` holds the per-row what-if inputs (exercise price, sell qty, sell price, tax %) as raw
  strings, seeded from CMP by `eDraft()`. They are transient on purpose — a scenario must not
  outlive the session. `refreshEsopCalc()` updates the PAT cell and the open box **in place**;
  a full `render()` on every keystroke steals focus mid-typing.
- **Dating an ESOP lot (learnt 2026-11-25).** Each lot's `fmv` is the perquisite price: the
  average of NSE's open and close on the EXERCISE day (matched to the paisa on real lots), so a
  price search finds the exercise date. But the capital-gains holding period runs from the
  ALLOTMENT, i.e. the day the shares were credited to the demat, often a week or more later,
  and that is what decides long vs short term. A price-only guess put one real lot two years too
  early (a rounded `fmv` matched an old day). The credit dates are in ICICI Direct: Portfolio ->
  Stocks -> the employer row's three-dot menu -> Transaction History; ESOP credits read
  "OffMarket - In". That window is an editable tracker - read it, never press Save - so
  reconcile its credits minus sales (FIFO) to the demat quantity before trusting it. Reach it
  through the site's menus only: opening `ireports.icicidirect.com` or any page by address
  signs the owner out. Store the credit date in the lot's date field (labelled "Reached your
  demat on" since v98).
- **Each lot's sale tax follows its date (v98, owner asked 2026-11-25).** `esopLotRate(l,E)` is
  the one rule: a rate typed on the lot (`cgr`) wins; else `taxLt` (default 12.5) once
  `heldLong(l.date, today())` - strictly after the first anniversary, the booked-P&L rule -
  else `taxCg` (default 20), which also covers an undated lot. `esopLots()` uses it per row, and
  `esopSummary()` totals the lots for the dashboard (see `esopSaleTax()` below), except when the pool's quantity or
  average is overridden (then only the pool is known and the old single-rate formula at
  `taxCg` stands). The dashboard total goes through `esopSaleTax()`, which sets losses off as
  the tax rules do - a short-term loss against any gain, a long-term loss against long-term
  gains only - while each row's own `tax` stays per lot (a losing lot shows 0). A lot with a
  typed rate stands alone, taxed only when in profit. The lot sheet's rate box is now BLANK
  unless a rate was typed (placeholder "auto · N%"), and saving it blank drops `cgr` - before
  v98 the box was prefilled with `taxCg`, so merely saving a lot pinned it to 20% for ever.
  The owner's live lots were checked on 2026-11-25 and carry no `cgr`, so all of them switch.
  **Existing lots can now be opened (v98):** before, nothing called `esopLotSheet(id)` - a
  lot's date and rate could only be set when it was first recorded. Each grant's sheet (tap a
  grant on the ESOP tab) now lists its exercised lots (`esopGrantLots`) with date, shares and
  the rate in force; tapping one opens its sheet. `cgr` is tested with
  `parseFloat`, not `+`, because `+""` is 0 and would read as a 0% rate. The "Value after tax"
  tile says "tax N% on gain" or "tax 12.5% / 20% by lot"; its sheet edits both rates. The
  ₹1.25 lakh yearly long-term exemption is NOT modelled (it is shared with every other
  equity gain that year, which the ESOP tab cannot know). Proven by node assertions on the
  extracted functions (anniversary day short, day after long, undated short, override wins,
  blank = auto, custom long rate, pool-override path, loss lot, equality with the old
  single-rate result when every lot is short AND in profit, the no-lots tile note, the three
  set-off cases, a legacy `cgr:20` staying fixed, and equal short/long rates) - 20 in all.

### Mutual funds (Funds tab)

```js
meta.mf = {
  funds: { id: {name, code, units, inv, nav, navDate, prevNav?, who?, priv?, lump?} },  // lump (v103): listed in the Lumpsum tab, display only
  sips:  { id: {fid, amt, day, pause?} },   // pause: "YYYY-MM" restarts in that month, or 1 = open
  swps:  { id: {fid, amt, day, to?, pause?} },  // `to` = fund the payout buys into
  txs:   { id: {fid, kind:'sip'|'swp'|'in'|'out', amt, date, nav?, pid?, rc?, u?, bu?} }
}
```

`nav` (v85) is the price the entry went through at; `pid` (v82) ties a recorded entry to the plan
it answers, so two tranches into one fund nag separately; `rc` (v87) is the cost basis that
actually left the fund on a `swp`/`out`, which is what makes booked P&L exact. All three are
preserved across edits — see the booked-P&L section for `rc`.

- `inv` is the **cost basis of the units still held**, not lifetime money in. Lifetime money in
  lives in `txs`. Both matter: the card's P&L is `units*nav - inv`, while the CAGR reads `txs`.
- NAVs come from `api.mfapi.in/mf/<code>/latest` straight from the client (CORS `*`),
  at most every 6 h; `prevNav` rolls when `navDate` changes, which is what day P&L reads.
- **Ownership rule:** `mfPersonal = f => !(f.who==="HUF")`. `mfTotals()` and `mfReturns()`
  cover personal funds only — HUF money is a different entity and joins no dashboard figure
  and no return. `hufTotals()` exists for the Portfolio card alone.
- `mfXirr(flows, cur)` is the shared money-weighted engine (bisection, 365.25 d). It appends a
  terminal value only when `cur > 0`, so a **fully redeemed fund still returns a realised
  lifetime CAGR**; it needs flows of both signs and at least 90 days of history, else `null`.
- `mfFundCagr(id)` per fund, `mfReturns()` across personal funds, `combinedCagr()` over stock
  cash flows + personal fund flows for Home.
- **A plan may name a fund you do not hold yet (v78).** Starting a SIP is normally the *first*
  thing that happens - there are no units until the first instalment lands. `mfPlanSheet()` used
  to dead-end on "Add a fund first", which forced inventing a units figure just to get past it,
  so its Fund dropdown now carries a **"+ A fund not in my list yet"** option (preselected when
  there are no funds at all) with the same mfapi typeahead as `mfSheet()`; saving creates the
  fund at `units:0, inv:0` and attaches the plan in one `mfWrite`. `mfSheet()`'s validation
  accordingly accepts `units >= 0` - blank still fails, because `parseFloat("")` is `NaN`.
- **Therefore `units:0` no longer implies "closed".** `mfPortHTML()` keys the live list on
  `units > 0 || planned(id)` and the Closed group on `units <= 0 && !planned(id) && has txs`.
  Without the `planned` test a brand-new SIP fund falls through **both** filters and does not
  render at all, or worse lands under "Closed · fully redeemed" as an exit that never happened.
- **A SIP is a standing instruction, not a feed. Nothing posts it (v80).** There is no scheduler
  anywhere - `meta.mf.sips` only records fund / amount / day, and the screen totals it as
  "₹X ∕ month". Left alone, `units` and `inv` stay frozen while real money goes in, so the fund
  reads low **and** its CAGR is wrong, because `mfFundCagr()` is computed purely from `txs`.
  - `sipDue()` flags plans whose `day` has passed this month with no money-in (`sip` **or** `in`)
    recorded against that fund in the current month. `in` counts deliberately: a lumpsum logged
    this month is money already accounted for, and nagging anyway trains the flag away. Surfaced
    three ways - a count on the Funds **SIPs** sub-tab, a gold banner, and a `DUE` tag per row.
  - `mfRecordSheet(id)` writes the instalment: `txs[…]={kind:'sip'}` **plus** `units += amt/nav`
    and `inv += amt`, in one `mfWrite`. It is the only thing that writes `kind:'sip'`.
  - **It confirms rather than assumes.** Amount, date and NAV are pre-filled (from the plan, the
    plan's own day this month, and the last NAV sync) but all stay editable, because an
    instalment can bounce, be paused, or buy at a NAV that is not today's. Do not "simplify" this
    into a silent one-tap post - the app must never invent a transaction.
  - Dates come from the app's own `today()`, so "has the day passed" agrees with every other date
    the app prints. The sheet clamps the pre-filled day to 28 so a short month cannot produce an
    invalid date.
- **Pausing a plan (v81).** `sips`/`swps` take an optional `pause`: a `"YYYY-MM"` string means it
  restarts **in** that month, `1` means it waits to be resumed by hand. `sipPaused()` decides,
  `pauseLabel()` words it, `pauseMonthOpts()` offers the next 24 months.
  - **Computed, never auto-cleared.** An elapsed pause simply stops counting; nothing rewrites the
    record, because rendering must not trigger a save. Do not "tidy" this into a write on render.
  - A paused plan is **out of the `∕ month` headline** (both the counted total and the private-fund
    line), never flagged due, greyed with a `PAUSED` tag, and carries a one-tap *Resume it now*
    (`data-mfres`, which just deletes `pause`). The plan sheet has a Running/Paused toggle.
  - **This is why it exists:** without it, a SIP paused at the AMC is flagged `DUE` every month
    for ever, for money that was never going out - and a nudge that cries wolf gets ignored,
    which would have undone v80. Deleting is not the substitute: it throws away the amount and
    the day, so restarting means retyping from memory.
  - Pausing touches nothing historical - units, cost basis and every past `txs` row are untouched.
- **SWPs record like SIPs now (v82).** `planDue(kind)` generalises the old `sipDue()`
  (`sipDue`/`swpDue` are thin wrappers, `planDueIds(kind)` replaced `sipDueIds`), so an SWP
  whose day has passed with no money-out (`swp` **or** `out` — a manual Redeem counts) recorded
  against the source fund this month is flagged DUE, counted on the SWPs sub-tab, and gets a
  one-tap "Record this month's payout".
  - `mfRecordSwpSheet(id)` is the payout mirror of `mfRecordSheet`: amount/date/NAV pre-filled
    but editable, cuts `amt/nav` units, releases cost (at average until v106, oldest units first since),
    writes `{kind:'swp', pid}`. Paying out everything leaves the fund at `units:0, inv:0` —
    closed, still counted. It never posts the landing side: when the plan has `to`, the sheet
    says to record arrivals on the destination fund, with their real dates and amounts.
  - **Both record sheets now tag their tx with `pid:<plan id>`.** A tx carrying a `pid` answers
    the due-check only for that plan; an untagged tx (lumpsum, redemption, anything pre-v82)
    answers for every plan on the fund, which keeps the v80 rule. The tag is what lets two
    tranches into ONE fund nag separately — without it, recording the first instalment on a
    fund silenced every other plan on that fund for the month. `mfTxSheet` preserves `pid` on
    edit; dropping it would re-flag an already-recorded month.
  - The owner's real flow this was built for: a monthly SWP out of one fund (`to` a second
    fund), landing there as two purchases on two later days, set up as two SIP plans on the
    destination fund. Three nags a month, three one-tap confirms; across the portfolio the
    money out and money in net to zero in the returns, which is correct for an internal
    transfer.
  - Verified by differential runs of the extracted `planDue` in node (18 cases: due/cleared/
    stale-month/paused, per-plan tags, untagged fallback, clamp maths, payout maths incl. the
    close-out edge), plus a live check after deploy.
- **An UNTAGGED payment silences every plan on its fund - and that stranded two real
  instalments (v94, 2026-09-21).** The v82 fallback above (a tx with no `pid` answers the
  due-check for every plan on the fund) is correct for a lumpsum, but it also fires for any
  instalment recorded *before v82 shipped*, because those carry no `pid` either. On a fund with
  ONE plan that is harmless. On the fund carrying three, September's first instalment - recorded
  under an older build - marked all three as settled, so the two later tranches were never
  flagged and the owner reported the missing nag himself.
  - **The worse half was that he could not record them at all.** `mfPlanHTML` only emitted the
    *Record this month's instalment* button when the plan was in `due`. No flag meant no button,
    and no other route moves units - the Lumpsum diary deliberately does not. A wrong flag
    therefore locked the owner out of his own data.
  - **v94 always offers the action** (except on a paused plan): the gold *Record this month's…*
    button when the plan is flagged, a quiet *Record an instalment* link when it is not. The
    sheet still pre-fills and still confirms, so nothing is posted silently.
  - **v95 finished the job: the row now SAYS when it is recorded.** v94 showed the quiet link
    on every non-due plan, including ones already recorded, so tapping *Record an instalment*
    left the link sitting there exactly as before - the owner reported it the same day and was
    right. `planStatus` now also returns `done`: the plans a payment can be positively
    attributed to, meaning a tx tagged with that plan's `pid`, **or** any qualifying tx on a
    fund carrying exactly one live plan (nothing to confuse it with). A row renders the gold
    button when due, "SIP recorded this month ✓" when done, and the quiet link otherwise.
  - **`due` and `left` are byte-identical to v82.** The skip condition was not touched; `done`
    is computed inside the same branch. Proven by a differential run of the extracted function
    in node - 17 assertions, 7 of them running old and new side by side over the same datasets
    and asserting `due`/`left`/`total` match exactly.
  - **The one legacy entry was tagged by hand on the LIVE account, 2026-09-21, on the owner's
    "tag it".** September's untagged instalment on the destination fund was given the `pid` of the day-1 plan -
    attribution was unambiguous (one untagged entry on the fund, one plan on day 1, and the
    amounts of the other two plans are nothing like it). Written through `mfWrite` -> the
    app's own guarded `saveRemote()` (never `force`), only the `pid` field touched, verified by
    reloading the whole document from the server afterwards; units and cost were unchanged.
    The effect was immediate and correct: the remaining tranche stopped being silenced and
    surfaced as DUE with its gold banner. There is no UI for setting a `pid` - `mfTxSheet` only
    preserves one - so this is a console-only repair; if it is ever needed again, assert that
    exactly one plan and one untagged tx match before writing.
  - The deliberate asymmetry: on a multi-plan fund an untagged payment still silences the nag
    (v82) but now claims NOTHING as recorded, so all three rows keep their link. That is the
    honest answer - the app genuinely cannot tell which tranche was paid - and it is what stops
    a legacy entry from hiding a real one again. Do not "tidy" the fallback away: it is what keeps a lumpsum
    from nagging, and it self-heals as soon as every instalment on a fund is recorded by a
    build that tags. September 2026 was the only affected month.
  - Lesson worth generalising: **a nudge that can be wrong must never be the only door.** Any
    future flag that gates an action needs a manual path beside it.

- **The record sheets fetch the price for the date picked (v83).** `mfNavOn(code, day)` pulls
  the fund's full NAV history from `api.mfapi.in/mf/<code>` once per fund per session
  (`mfNavHist` cache; rows newest-first, dates DD-MM-YYYY) and returns the price on `day`, or
  the **last traded day before it** - the real feed has gaps (12-14 Sep 2026 was a weekend plus
  a holiday). `mfNavAuto(code,dateSel,navSel,hintSel,after)` wires a sheet: the date drives the
  price, so changing the date refetches and overwrites the NAV box and says which day's price
  it used; a hand-typed NAV survives until the date changes (programmatic fills fire no `input`
  event, which is what the dirty flag rides on). A fund with **no scheme `code`** keeps the old
  behaviour silently - if autofill seems missing, edit the fund and pick its name from the
  suggestions so the code gets attached. NAV never enters the returns anyway (XIRR reads
  amounts + dates from `txs`); it only sizes the units cut or added, so this is an
  accuracy-of-units feature, not a returns fix. Verified against the live API in node:
  15 Sep 2026 -> 15.5554 exact, Sunday the 13th -> the 11th's price, bad code -> null.
- **Owner-confirmed on the LIVE account, 2026-09-17** (v82+v83 together): the SWP and
  the two SIP tranches on its destination fund are set up, the DUE flow
  and the date-driven price autofill behave on real data ("all changes reflecting"). The
  monthly rhythm from here is three one-tap confirms: payout after the 15th, tranches after
  the 20th and 21st.
- **Month-at-a-glance line on the SIPs and SWPs sub-tabs (v84).** `planStatus(kind)` is the one
  pass: per active (non-paused) plan it answers "recorded this month?" (same pid rule as v82)
  and returns `{total, left, due}`; `planDue()` is now just its `due` view, so the DUE logic is
  byte-identical (re-proven by rerunning the v82 cases). The line above the plan list reads
  "All N SIPs recorded this month ✓" or "X of N SIPs still to record this month" - unlike the
  gold banner, `left` also counts plans whose day has NOT come yet, so "all recorded" really
  means the month is finished, not merely nothing-overdue. Owner asked for it 2026-09-17.
- **Per-fund ledger rows show the NAV (v85).** Two sources, in order: (1) the record sheets
  (SIP instalment, SWP payout) and Redeem now store `nav` on the tx they write - `mfTxSheet`
  preserves it on edit exactly like `pid`, though editing a DATE keeps the old nav (known
  wart; recomputing would need an async fetch in the edit sheet); (2) an older tx with no
  stored nav renders a `data-txnav="fid:date"` placeholder that `mfFillTxNavs()` (called after
  every render) resolves from the `mfNavHist` cache - read-only, never writes, bails via
  `isConnected` when the list re-rendered mid-fetch. A fund with no scheme `code` and no
  stored nav shows no NAV line at all rather than a permanent dash. Lumpsum-tab rows
  (`showFund=true`) are untouched. NAV display goes through `price()`, so the privacy shutter
  masks it like every other figure.
- **A recorded instalment/payout can be corrected or removed (v86; withdrawals too since v105,
  see "Withdrawal NAV is editable" below, which supersedes what this says about `out` and `rc`).** Fund-ledger rows are now
  buttons (`data-mftxe`): `in`/`out` rows open the plain diary editor (`mfTxSheet`, unchanged -
  it still never moves units), `sip`/`swp` rows open `mfTxUnitSheet`, which DOES move units.
  - The maths is the pure `mfTxRemath(kind,U,I,oldAmt,navOld,edit)`: rewind the old entry from
    today's fund state, then apply the edited one (`edit:null` = delete). Proven properties
    (12 node cases): delete restores the pre-record state exactly; edit ends exactly where
    recording the corrected figures would have; anything that would push units below zero
    returns null and the sheet refuses with a plain message.
  - Why a payout rewind may only be near-exact: it restores cost at the fund's CURRENT average
    per unit. A redemption never changes the average, so this is exact unless a purchase at a
    different price landed in between. A fund already at 0/0 falls back to the old NAV (a
    zero-gain stand-in) - the realistic case is undoing a just-recorded entry, where both are
    exact. Do not "fix" this by storing released cost on the tx without also handling the
    interim-purchase case; the approximation is deliberate and stated.
  - An old tx with no stored `nav` gets its day's official price looked up (`mfNavOn`) so the
    rewind matches what the entry actually did; the sheet says it is doing so.
  - `mfNavAuto` grew a `noInit` flag: the edit sheet must open showing the NAV the entry WAS
    recorded at, not today's price - the date box still refetches on change.
  - Kind is not editable (a SIP stays a SIP); `pid` survives the rewrite, so the due-flags stay
    truthful - deleting this month's entry re-flags the plan as DUE, which is correct.
- **Owner-confirmed on the LIVE account, 2026-09-17 (second confirmation, v84-v86):** the
  month-at-a-glance lines, the NAV on every ledger row, and the tap-to-correct editor are all
  working on real data ("all working"). Guest safety of the new doors was verified in code the
  same day: every mutating sheet (incl. mfRecordSwpSheet and mfTxUnitSheet) fronts guestGuard,
  saves are no-ops for guests, and the relay refuses guest writes regardless. No advisor PIN is
  set, so the guest view is dormant until the owner hands one out.
- **Redeeming** is `mfRedeemSheet(id)` and nothing else: it cuts units, releases cost basis
  pro-rata (average cost), and writes an `out` tx so the money back shows up in the returns.
  Redeem everything and the fund stays at `units:0, inv:0` — *closed*, still counted, shown in
  Portfolio's "Closed · fully redeemed" group. The fund sheet's Delete is only for an entry
  added by mistake and purges that fund's txs/sips/swps with it. The Lumpsum diary never
  moves units.
- **Withdrawal NAV is editable, before and after saving (v105, owner reported 2026-12-28):** "app
  records NAV by itself and doesnt even give an option to edit it".
  - `mfRedeemSheet` used the last synced NAV whatever date was picked. It now has a NAV box,
    filled by `mfNavAuto` from the date like the SIP and SWP sheets, and always overridable:
    typing cancels a lookup still on its way (it used to land on top of the typed price).
  - A withdrawal made through Redeem opens in `mfTxUnitSheet` from the fund's list and from the
    Lumpsum tab, so correcting its NAV, amount or date, or removing it, moves units and cost too.
    `mfMovedUnits(t)` decides: `sip`, `swp`, or an `out` carrying `rc`. **An `out` without `rc`
    is a diary line, imported history or a redemption from before v87, and must never move
    units** - it keeps `mfTxSheet`.
  - Redeem and SWP entries also store `u`, the units really sold (amounts are whole rupees, so
    `amt/nav` is a hair off). `bu:1` marks a redemption entered in units or as "everything": there
    the units are the fact, so correcting the NAV changes the AMOUNT and keeps the units. An
    unmarked (pre-v105) entry is never guessed to be one: its amount stays as typed.
  - Known leftover: `mfFifo` / `mfLumpFate` still price a sale as `amt/nav`, not `u`, so a small
    "everything" sale can very occasionally drop out of booked P&L through whole-rupee rounding
    (same as before v105). Reading `u` there needs its own retest against the registrar.
  - Recording more than the fund holds is refused (`mfOver`, a rupee of slack). It used to be
    capped silently, leaving an entry that did not match the units that left.
  - Sheets reuse the same ids, so an async lookup must hold its sheet's own elements and check
    `isConnected`; otherwise one fund's price can land in another fund's sheet.
  - `mfTxRemath` takes the entry's own `rc` and `u` as optional last arguments, so a rewind restores
    exactly the cost that left (it matters when the entry closed the fund). Without `rc` the
    maths is unchanged.
  - `mfNavOn` downloads again (at most once a day) when the copy was fetched within 4 days of the
    day asked for and holds only an earlier price; before, a same-day lookup froze the day
    before's price as the answer. It also prefers the daily sync's price when that is newer, and
    returns null when the download failed instead of passing off an old price as the day's. The correction sheet names the official price when the saved
    one differs and offers "Use it"; it never changes an entry by itself.
- **Every mfapi request has a time limit and a second try (v106, 2026-12-28).** mfapi answers in
  about a second or, at random, not at all (measured: 2 of 12 requests hung, short and full alike),
  which showed as "Couldn't look the price up" and left booked P&L waiting. `mfApi(path,waits)` is
  the one way to call it: by default 6 s, then again with 12 s. Do not call mfapi with a bare
  `fetch`, and never pass `mfNavFetch` straight to `.map` (the index would land in `day`).
  Both warm-ups skip a fund that failed under a minute ago, so a render cannot start a retry loop.
  `mfNavGet(code,day)` asks for a date range (from 40 days before the fund's first tx, or before
  `day` if earlier) and falls back to the full history. `mfNavLo[code]` (stored as `lo`) is how far
  back the copy reaches, and `mfNavCovers` checks both ends, so an earlier entry added later
  triggers one fresh, longer download instead of reading as unpriceable.

### Entries Folio records by itself (v107, owner asked 2026-12-28)

"Is it possible that folio app matches everything from my advisors app by itself everyday without
claude api cost" - then "Yes, build both". No AI and no paid service is involved.

- **Way 1, the plans.** `mfAutoWork` records every SIP/SWP instalment at the official NAV of the
  first trading day on or after its day, once that NAV is published. Units: a purchase is
  `amt/1.00005/nav` (0.005% stamp duty), a payout `amt/nav`, to 3 decimals. Checked against the
  portal on 2026-12-28: 211 of 211 transactions had the official NAV and those units; 67 of 69
  plan dates were as predicted (one fund house once processed a day late).
- **Way 2, the emails.** `relay/FundMail.gs` runs every 6 hours in the account that receives the
  fund emails, read-only on mail, no send or delete permission. It writes facts (never the mail
  text) to one Drive file shared view-only with the backend's account. `action=mail` returns it;
  the backend finds it through the script property `mail:<username>`. Emails confirm an entry
  (`ml`), correct one Folio made (`au`), and add what no plan knows: one-off purchases and
  withdrawals. An email without a NAV or units gets them from the official feed.
- **The app does the recording, not the server.** The document is saved whole, last writer wins, so
  a server-side entry would be lost to any open tab. So entries appear when the app is opened, and
  the daily backup and Excel show them from the next save. Do not move this to the server.
- `mfAutoRun` loads the newest copy first if its own is over 15 seconds old, works on a copy, and
  applies everything in one synchronous step: **never put an `await` between the copy and the
  write** (an independent review proved it wiped an entry typed during a price outage). It never
  runs for a guest, while a sheet is open or while a save is pending. A load that
  finds something changed here meanwhile merges (see *Two copies at once* below).
- **Never guessed:** an entry he typed is never changed. A difference, an unknown fund, two funds
  with one name, a name that is only a shortened form of the other without a price to prove it, a
  price that is not the official one, an amount that differs from the plan's at the plan's time (a
  stepped-up SIP, or separate money?), an entry he had removed, more units than held, something much like an
  existing entry, or an email it cannot read is listed under *To check* on the Portfolio tab.
- **Removed means removed.** `mfTxForget` notes `<plan>:<month>` and the email ids in
  `meta.mf.auto.no`. Every delete path must go through it. `auto.on` is the date before which
  nothing is touched, set on the first run.
- New tx fields: `au` made by Folio, `at` when, `im` the plan month it answers for (an instalment
  due on the 31st can land next month), `ml` email ids ("owner" = he vouched for it), `mv` a
  deposit that moved units, `load` exit load. New plan fields: `from`, `end`.
- **One entry answers for one plan** (`mfPaidBy`). A tagged entry answers for its own plan whatever
  fund the plan points at now; an untagged one (or one whose plan was deleted) for a plan of its
  fund with the same amount. The old rule, any untagged entry on the fund, would now cancel a real
  instalment instead of a reminder.
- **Editing a plan must go through `mfPlanFrom`.** It pins past months to the plan and moves `from`,
  so a new fund, day or amount, a restart or a removed end date never fills in old months.
- **A withdrawal releases the cost of the oldest units** (`mfSoldCost`), in the automatic path and
  both sheets. Until v106 it was the average, and "invested" drifted from the advisor's app with
  every SWP. If a fund's records do not add up to its units, the average is still used.
- An email counts only when Gmail's own check (`mailSigned_`) shows the registrar's domain signed it.
- Exit load: units sold are `(amt+load)/nav` and the load comes off the gain, in `mfFifo` and
  `mfLumpFate`. Nothing before v107 has a `load`, so old entries price exactly as before.
- Gmail allows a script only so many reads a minute (the first real run hit it): `mailGet_` waits and
  retries, progress is saved, and mails that are not transactions are remembered in `none`, which
  `action=mail` strips. A first 400-day read that says "emails left" must simply be run again.
- **When a fund house changes its email layout**, that email shows up under *To check* as unread.
  Add its pattern to `MAIL_RULES`, a made-up sample to `tools/mail_test.js`, and paste the file into
  the "Folio fund mail" project (no deployment: the timer runs the saved code).

**When mfapi is behind or skips a day (v108, 2026-12-30).** mfapi is a free copy of AMFI's prices, not the source. From
28 Dec 2026 it stood still at 24 Dec for every fund, so two SIPs stayed pending (their emails had been read) and values were
old. It also leaves days out for good (29 Sep 2025 is missing for every scheme checked; AMFI has it).
- **The rule: a price stands for a day only when it is that very day's, or when AMFI has confirmed that every working day in
  between had none.** `mfNavSolid` checks it; `mfPriceFrom` (what gets recorded) and `mfNavOn` (what a sheet offers) obey it.
  Before this, mfapi returning without its missed days would have recorded a SIP at a later day's price.
- AMFI does not let a web page read its files, so the backend does (`action=navs`, `amfiNavs_`): three 5-day pieces (about
  1 MB a trading day), all or nothing, kept half an hour; `&day=` gives the fortnight around an older day. `shut` = market
  holidays, told by the count (about 600 schemes report then, 8,700 on a working day) once a later day is out in full.
- In the app `mfOfficial(code,at)` is the one way to ask. `mfNavFetch` asks when a working day is missing in the last
  fortnight or around the day wanted, joins by date (`mfJoin`) and notes days without a price in `mfNavGone` (stored as `x`).
  A day only one fund skipped (overseas funds) counts after four days; until then it may just be late.
- So an instalment due on a market holiday needs AMFI's answer even when mfapi is well. A "my SIP is pending" starts here:
  does `action=navs` answer, and does its `shut` list the day?
- `mfNavShort` = AMFI was needed and did not answer: nothing is recorded or offered on a guess, and it is tried again soon.
  `mfSyncNav` never goes back to an older price. The watchlist, fund pickers and daily Excel use the same source.
- Compared on 2026-12-30: 92 prices of 23 funds, all identical. Not changed: `mfNavCached` still prices an old entry that
  has no price of its own at the last known price before it.

**Two devices at once (v110, 2026-12-30; first step v107).** The document is saved whole, so an old copy could undo another
device's work. Now every save sends `base`: the `savedAt` stamps of the copies this device has taken in (`known`). The server
(`save_` in Code.gs, under a script lock) answers `stale` when its copy is not among them; the app then loads it, combines and
saves again. Nothing extra is fetched on an ordinary day.
- `mergeBooks(base,mine,theirs)` combines. What changed here wins. A fund's `units` and `inv` are moved by its entries AND can be
  typed in the fund's form, so: the effect of every changed entry (`u`, `amt` in, `rc` out) is taken out of all three copies, what
  is left (typed corrections) is combined, and the effects of the entries in the result are added back; only then is it held at 0.
  So a shared entry counts once and two different ones both count. The same instalment under two ids is one (plan and month, or
  any shared mail key in `ml`). A payout without `rc` stays in the figures and is summed. A stock or fund deleted on either side
  stays deleted, with whatever the other side added to it (prices tick inside the document, so "changed there" means nothing). One fund entry, share trade or ESOP lot is never half of each device's version.
- Common ground: `synced`, the last server copy seen. A save whose answer never came may still have arrived: `tries` keeps the last
  three, and every saved copy lists what its writer had taken in (`seen`), so a copy built on ours is recognised and ours is the
  ground. Without that, a later correction elsewhere would be undone. The same change sent again keeps its stamp.
- A change the server has not confirmed is also kept on the device (`nivesh_unsent_<user>`), so closing the app or a forced
  sign-out cannot lose it; `takeUnsent` picks it up on opening or signing in. Never for the advisor.
- It never loads under an open form or a half-typed number; it waits (`stale`, `saveAgain`).
- A confirmed restore (`force`) may remove things; for ten minutes (`replaceTill`), while the app stays open, it also replaces what
  another device saved. After that, or once it had arrived, it is combined like any change.
- `save_` answers `busy` when the stored copy cannot be read or another save holds the lock; the app tries again within a minute.
- `loadRemote` runs one load at a time; `saveNow` waits for one on its way (15 s at most, not when the app is hidden). Anything
  that awaits before writing must check afterwards that its sheet is still open (`sheetNo`, `mfLotsGo`) and re-read the fund.
- App builds before v110 send no `base` and still overwrite; the server accepts them as before, and what such a save drops then
  reads as deleted. Every device has to be refreshed once.
- Known and accepted: an old payout without `rc` removed on both devices together with a typed correction is counted twice; after
  more than 40 saves elsewhere, or more than 3 unanswered ones here, ours is no longer recognised and this device's figure wins.
- `tools/sync_test.js` runs two pretend devices through the app's real code and the server's real `save_`.

### Booked P&L for the current FY (Home hero, v87-v90)

Introduced v87; fund pricing corrected twice on the owner's word (v88, then v90); split by
holding period in v89; pre-app sales join via the ledger in v90; share sales day-netted like
the exchange in v91.
A fourth tile on the **Home** hero, **"P&L booked (Current FY)"** - profit actually taken this
financial year, shares and funds in one figure, with a "Long term · held > 1 yr" /
"Short term" breakdown row under the headline figures. Owner asked for it 2026-09-18 and
named the label and the long-term rule himself; keep the wording unless he changes it.

- **What it is NOT, and why.** He first asked for "net P&L for the FY", which most naturally
  means *how much the whole portfolio grew since 1 April* - realised **and** unrealised. That
  cannot be answered: the app's first commit is **2026-09-05**, five months into FY 26-27, so
  no snapshot, no `keep-` file and no price record exists for 1 Apr 2026 to measure against.
  Presented with that, the owner chose the booked-only figure. **Do not quietly widen it
  later** - the full version needs historical closes through the relay (a new deployment and
  `/exec` URL) and stays an open offer in the backlog. From FY 27-28 the app holds its own
  1 April record, so the baseline problem solves itself for future years - never for this one.
- `fyWindow(off)` is the **single** definition of a financial year as dates; `flowWindow()`
  calls it, so Flows and this tile can never disagree about which trades fall in the year.
  Rolls over on its own each 1 April (`fyStart()` reads the clock; proven on a stubbed clock).
- **Three sources feed `bookedFY()`, each covering what only it can know.** `left` counts
  every sale the figure is NOT showing, from any of them, and drives the one disclosure line
  under the Home list (rendered only when non-zero; a permanent caveat becomes wallpaper).
  The tile shows "—", not ₹0, when nothing was sold all year.

  1. **`realisedWin(from,to)` - share sales the app's own lots can price.** Per sale,
     DAY-NETTED FIFO (v91): a sale consumes shares bought the SAME day first - whatever the
     intraday sequence, because the exchange nets a day's buys and sells into one obligation -
     and only then the oldest lots. Plain FIFO booked a real same-day round trip against an
     old cheap lot as a gain where the broker's statement showed a small intraday loss, and
     it also drifted the remaining holding's average off the broker's; day-netting fixed
     both at once. `dayNetOrder()` is the one definition and **`holding()` consumes lots the
     identical way** - they must stay in step or booked P&L and the live holding disagree
     about which lots remain. A same-day slice lands in `short` (heldLong is false for it).
     Otherwise FIFO:
     proceeds less the cost of the exact lots consumed; each lot carries its buy date, so the
     long/short split falls out of the same walk. The lot walk is `holding()`'s line for
     line (`noLot` skipped in both), and it must run over EVERY sale, in or out of the
     window, or the lots standing when an in-window sale arrives are wrong. An uncovered
     sale books only its covered part and tallies `naked` - counting it whole is what once
     put the lifetime CAGR several points above the truth (an IPO allotment produces no buy
     order anywhere, so this is not hypothetical). A lot with no date lands in `unk`, never
     silently in either column.
  2. **`mfRealisedWin(from,to)` - fund redemptions, priced the REGISTRAR'S way (v90).**
     `mfFifo(fid)` replays the fund's whole recorded history into dated lots and prices every
     redemption at what each unit cost when bought, oldest first. **History of this rule:**
     v87 shipped valuing old payouts at the fund's average *today* - the owner rejected that
     the same day ("it should consider the original cost price"), and he was right: purchases
     after a payout drag the average. v88 rebuilt the average *as it stood on the day*
     (backward walk) - exact under the app's own books, but the owner then reconciled against
     his portal's registrar-data capital gain report, which prices FIFO at actual purchase
     NAVs, and average-vs-FIFO differed by thousands of rupees on the same payouts.
     **The registrar's method wins - it is the taxman's and the owner's
     reference.** v90 replaced the v88 backward walk (`mfReleasedCosts`) and the v89
     proportion walk (`mfUnitSplits`) with the one `mfFifo()`; the long/short split now comes
     off the lots directly.
     - Classification learnt from the real data, not assumed: `sip` **and** `in` are
       purchases (a lumpsum arrives as `in`; treating it as unit-less invented a phantom
       "opening block" of units on a real fund that was in truth a recorded deposit),
       `swp` and `out`
       are redemptions. Units = amount / NAV on the day: a nav stored on the tx wins, else
       the fund's official history (`mfNavCached`, memoised; `mfWarmNavs()` fetches once per
       fund per session for any fund with an FY payout and un-navved txs, then re-renders -
       until it lands, that fund's payouts sit in `skipped` and the note explains).
     - **Honesty gates:** a tx that cannot be priced breaks the replay (everything after is
       unknowable; redemptions before it stand); a redemption the lots cannot cover beyond
       NAV-rounding dust breaks too; and the replay must END on the fund's actual units
       within a slack scaling with tx count, else the fund books NOTHING. The gap a missing
       lumpsum leaves (hundreds of units) dwarfs the slack, so the gate fires when it must -
       there is a test deleting a real recorded lumpsum to prove it.
     - **Proven against the owner's real data on 2026-09-18**: every fund with a payout this
       year, replayed over its full multi-year history - long, short and total each landed
       within **12 paise** of the registrar's report, including a small short-term sliver
       the registrar also shows (units bought weeks before their sale). The residue is
       NAV-date noise (order date vs allotment date, stamp duty inside the amounts).
       No figures here: this repo is public; the numbers live in the owner's portal.
     - **Deliberate divergence from the fund's own books:** `inv`, the Redeem preview and the
       v86 rewind stay average-cost - they are the running books - while booked P&L follows
       the registrar. So unrealised (average) + booked (FIFO) do not sum to a lifetime
       total; that is the price of matching the portal, and it is the owner's explicit
       choice. `rc` on payout txs is still WRITTEN (audit trail of what the books did) but
       nothing reads it for gains any more; the record/redeem/correction sheets keep writing
       it and the edit sheets keep it fresh, exactly as v87/v88 built.
  3. **`ledgerWin(from,to)` - sales that predate the app's records (v90, fields reshaped
     v91).** The imported ledger's FY sell rows may carry `gl` and/or `gs` - the broker's own
     realised gain in rupees, split into its long- and short-term parts - written once from
     the broker statements. Two fields rather than one gain plus a held-long flag, because a
     single broker fill can be a composite (one real sale was matched by the broker
     against six lots, one of them short-term), and splitting the ledger row instead would
     change what Flows shows. A position imported after its sale has no lots for it, so this
     is the only honest source. Intraday and buyback gains from the statements belong in
     `gs`: the tile counts money booked, not tax categories. An in-window sell row carrying
     neither field counts in `left` and is disclosed. Buys never carry them; rows outside
     the window cost nothing.
- **The tile used to show two different figures depending on timing (fixed v96, 2026-09-23).**
  The owner reported the long-term figure "fluctuating" between two values. Cause:
  `mfRealisedWin` can only price a payout once that fund's full NAV history has come down
  from mfapi, and that history lived only in memory for the session. One download was
  measured at **60 s** (20 s for all the funds in parallel on the live account). Until it
  landed, every FY fund payout sat in `skipped`, so the tile showed shares + ledger only, and
  the disclosure line wrongly said their cost "isn't in your records". Proven on the live
  account on v95: cold vs warm differed by exactly the ten FY fund payouts, all of them
  priced once warm (`skipped` 10 -> 0, `left` 10 -> 0). v95 also cached `[]` on a bad reply,
  which left a fund unpriceable for the rest of the session. v96:
  - NAV history is **kept on the device** in localStorage `nivesh_navh` (`{code:{at,h}}`,
    trimmed to 40 days before the fund's first tx by `mfNavKeep()`). `mfNavAt[code]` is the
    fetch day; `mfNavCovers(code,day)` is true only for `day <= at`, because past NAVs never
    change but a later day may not be in the copy yet. `mfNavCached` returns null for an
    uncovered day rather than silently using an older price.
  - `mfNavFetch(code)` is the single downloader: deduplicates in-flight requests, never
    caches an empty or failed reply (records `mfNavFail` instead). `mfWarmNavs()` downloads
    in parallel and retries a minute later if any download failed.
  - `mfFifo` returns `wait:true` when its replay broke only because a price is not
    downloaded yet; `mfRealisedWin` counts those as `wait`, not `skipped`. `bookedFY().wait`
    makes the tile show "…" on all three booked figures (headline, long, short) with a
    "Fetching fund prices…" note, instead of a partial sum. **Do not bring back a partial
    figure while waiting**: that partial figure is exactly what read as the tile jumping.
  - The pricing maths is untouched. Tests (9, in the session scratchpad): cold is waiting
    not left out, an empty reply is not cached, a failed download is not cached, the priced
    figure after download, the device copy is kept, the next launch is correct with no
    download, and a tx newer than the copy triggers exactly one fresh download.
  - **Verified on the LIVE account, 2026-09-23, on v96:** the first launch showed "…" for
    about 20 s and then the full figure (`left` 0, never the partial one); a relaunch showed
    the full figure 2 s after load with no download at all. Only the funds that need pricing
    are kept on the device (three, about 90 KB).
- **The long/short rule** (`heldLong` via `plusYear`): the sale must fall **strictly after**
  the first anniversary - selling ON the anniversary is short; 29 Feb rolls to 1 Mar. It is
  a holding-period split, not a tax computation (debt/hybrid thresholds differ and the app
  does not know a fund's category) - said plainly to the owner when it shipped. Funds no
  longer contribute to `unk` (a priced lot always has a date); stocks still can (undated lot).
- `.ltst` is its own two-column block (label above value, 15px) because an inline pair wraps
  at 375px and strands the sign on its own line; `.hk.tight` keeps the tile's long label to
  one line the same way.
- Verified by extracting the shipped functions and running them in node - **74 assertions**
  across six files: shares (FIFO order, FY boundary to the day, lots eaten by out-of-window
  sales, `noLot`, orphan/partly-covered sales, intraday), funds (both-lots pricing, losses,
  emptied-fund-with-history now booking in full, HUF/private exclusion, the units gate),
  clock/remath, the ledger source, day-netting (incl. the real round-trip shape reproducing
  the broker's intraday figure AND its remaining average), the long/short boundary (anniversary day, leap days,
  undated lots), and **the real-data fixture suite** (`t_fifo.js`): the owner's actual fund
  histories + official NAV history vs the registrar's actual FY report, plus gate tests on
  mutated copies. Those fixtures live in the session scratchpad only - **they are the
  owner's real data and must never enter this repo.** Also rendered live at phone width:
  tile, split row, privacy shutter, "—" state, disclosure line.
- **The `gl`/`gs` patch LANDED on the live account, 2026-09-18**, on the owner's explicit
  "write it": all 14 pre-import FY sell rows now carry their broker figures, written through
  the app's own guarded save and verified by reloading from the server afterwards. Sources:
  one row from ICICI's P&L statement; nine from the Groww capital-gains report; the last
  four are ICICI-Direct sales of shares TRANSFERRED IN before selling, which no broker
  statement can price (a matched-pairs P&L omits a sale whose purchase happened elsewhere) -
  their costs came from the ledger's own buy rows, proven by elimination: every share of
  those scrips bought across all accounts reconciled against every share sold, exactly.
  The owner first thought another Groww login was needed for those four; it was not - the
  merged ledger already held the purchases. With the patch, `left` is 0 and the tile's total
  ties to the registrar + both brokers. The dashboard figure and the sale-by-sale table were
  confirmed with the owner the same day.
  **Independently re-verified 2026-09-18**, on the owner's request, against the SECOND Groww
  account (his own; the pre-transfer purchases live there). The four fills that no statement
  could price - because the shares were bought in one account and sold from another - are
  confirmed: the share purchase matched that account's own order record to the paisa and the
  day, and the IPO lot has no order row anywhere by nature, its cost being the issue price,
  which the IPO's own page states and which the OTHER account's capital-gain report shows for
  an identical same-day allotment. Every other purchase in that account was cross-checked
  against the ledger too - all matched. No data changed; the elimination-derived figures were
  already right.
  Two reading traps found while doing it, worth knowing before trusting a Groww order list:
  it labels some companies by a short form, not their full name (a name-based search silently finds nothing),
  and it shows an order's PLACEMENT and its EXECUTION as separate rows - the placement reads
  "At mkt price", often timed minutes earlier or the previous evening. Counting both
  double-counts the purchase; the ledger correctly holds one.
  NOTES for future sessions: the Groww account the app's share positions live in is not in
  the owner's own name (statements come from there); the owner's employer-share sales
  in the ICICI trade book stay OUT of all of this by design (ESOP rule above); and a fresh
  broker import that adds new post-`history.end` sell rows will need the same gl/gs
  treatment or those sales will sit in the disclosure count.

### Correcting a share lot (v92)

`stockTxSheet(id)` - an **Edit** button on every row of the stock history in `histSheet()`,
opening a sheet that changes quantity, price and date **in place**. `keep`, `noLot`, `seq`
and `stockId` ride through untouched, and that is the entire point:

- Flows skips in-app txns dated on or before `history.end` unless they carry `keep:1`. A
  mis-imported lot that is merely being CORRECTED must not become a new cash flow, so
  "Remove it and add it again through Buy" is **not** a substitute - the Buy sheet stamps
  `keep:1`, which invents an outflow that never happened and double-counts against the
  ledger row the lot came from. There is a test asserting exactly this contrast.
- Stocks had only Remove until now while funds have been correctable since v86. The gap
  surfaced on real data: an import split a same-day buy/sell pair the wrong way (see below),
  and the owner had no way to put it right - he reported "the app is not allowing me to
  edit", and he was right, the control did not exist. Claude had told him to edit a price
  and date that no sheet offered; check the UI before giving UI instructions.
- ₹0 is a legal price (bonus and split shares), so the guard is `price >= 0`, not `> 0`.

**Same-day pairs and imports.** Groww (and the exchange) net a same-day buy and sell against
each other; a plain-FIFO importer instead eats the oldest lot and keeps the same-day buy.
That is what happened to a real holding here, leaving its cost basis a few thousand light and its
average well below the broker's. v91 taught `holding()`/`realisedWin()` to day-net going
forward, but **already-imported lots keep whatever shape the old import gave them** - they
are stored rows, not a replay. If a holding's average disagrees with the broker's, look for
a same-day pair in its ledger first.

**Broker screens are not always the truth either.** Groww's holdings screen carries shares
TRANSFERRED IN at zero cost, so its "invested" figure under-reads for any position that was
partly moved in from another demat. One holding was flagged as broken on that basis and was
in fact correct - always reconcile against the ledger's own buy rows before "fixing" data.

### NEVER verify a holding against a broker's holdings SCREEN (2026-09-18, learnt hard)

Groww's holdings **screen** and its holdings **statement** (Profile -> Reports -> Holdings ->
Stocks - Holdings statement, an xlsx with quantity, average buy price and buy value per
stock) **disagree**, and only the statement is trustworthy. Comparing against the screen
caused three separate wrong conclusions in one session:

- It reports a **different average** for a holding whose cost was apportioned in a demerger
  (the screen and the statement quoted materially different averages for the SAME share
  count) - which made a genuinely broken holding look like it matched, and the error was
  five figures.
- It reports a **different quantity and average** for a holding with transferred-in shares
  (different quantity AND average, same total value), which produced a false alarm that a
  correct holding was wrong.
- It was simply **stale** on a third holding, producing a small phantom discrepancy that
  the statement shows does not exist.

The statement reconciled **every** holding to within a few rupees except the one real error
below. Use it, and use the ICICI **Demat Allocation** page for that side. Both screens - the
Groww holdings screen and ICICI's Portfolio page - are unreliable in the same way.

### CLOSED: a demerger apportionment error (fixed 2026-09-18)

The app had given the demerged child's entitlement a cost without taking it off the parent, so
the parent was overstated and the child understated by the same five-figure amount, while
the COMBINED total across the two was right to a few rupees - which is exactly why every
portfolio-level check passed
for weeks. The tell: the app's entire child cost was *less* than the statement's cost for
just its Groww-held subset, implying a negative cost on the remainder.

Fixed the way a demerger actually works - a uniform PERCENTAGE off each affected share's
cost, not a flat rupee amount:
- The retained fraction was **derived from the broker's own statement** rather than guessed:
  solved from `f = (statement parent total − post-demerger lot cost) / pre-demerger lot
  cost`, which yields the scheme's own retained fraction without needing the announcement.
- Only lots dated before the demerger (the date the child's entitlement lots
  carry) were scaled; every later purchase was untouched, which is correct and also keeps
  FIFO order and per-lot proportions faithful, so a PARTIAL future sale prices correctly too.
- The entitlement lots were repriced to the level that fraction implies.
- Cost-neutral by construction: the combined total landed on the broker's own combined
  figure (both statement totals plus the ICICI-side purchase).
Result: **every holding now ties to the holdings statement**, each within a few rupees
of (statement + ICICI-side cost), with the two known-and-explained exceptions carried in the
expectation itself - the transferred-in shares the statement carries at nil, and the ICICI
shares no statement covers.

### CLOSED: a four-figure cost error on the last unverified holding (fixed 2026-09-18)

The last holding without a broker document behind it. Settled by reconstruction from four
sources that agree: the other Groww account's full order history plus its
holdings statement agree on what its shares cost, to within a rupee; that broker's
capital-gain report names the lot a small sale was taken from; ICICI's P&L
names its own older lot and its matching sale; and ICICI's Portfolio page - useless for
quantity - turns out to state that old holding's COST exactly right.
The app had kept a full Groww lot after part of it was sold, and carried too few
of the cheaper older shares. Total quantity was right all along, which is why nothing caught
it; the misallocation alone was worth four figures. Fixed by moving the affected shares
between the two lots - no price or date touched.
**Every holding now ties to a broker figure, worst gap about twenty rupees.**

### The full verification sweep (2026-09-18) - results

Run after the owner asked for a blanket "everything is correct for ever", which was refused
(inventory below). Findings, so nobody repeats the work:

- **Every share QUANTITY reconciles, name for name.** The app is the combined view of three
  demats. ICICI's **Demat Allocation** page (Stocks -> Demat Holdings) is the authoritative
  register there - its *Portfolio* page is user-maintained and says so in its own footnotes,
  showing a stale quantity for one holding; never verify against it. Every holding the app
  showed above its Groww quantity was matched exactly by the ICICI demat: the four gaps came
  out at exactly the ICICI figure, share for share. The employer's shares sit in that
  demat too and stay out of the app by design (ESOP rule above).
- **A holding flagged as wrong turned out to be RIGHT - count the accounts before calling an
  error.** One IPO holding showed double the quantity of the only account it could be found
  in, and was reported to the owner as a doubled import. He then produced a THIRD broker
  account holding an identical allotment: the app's combined figure was correct all along.
  The lesson is the recurring one on this project - the app is the combined view of several
  demats, and "not in the accounts I can see" is not the same as "not held". Establish the
  full list of accounts from the owner BEFORE concluding a quantity is wrong. Two accounts
  can hold identical IPO allotments (same lot size, same issue price), so identical figures
  are not evidence of a duplicate.
- **Zero-cost lots are a corporate-action artefact and mostly fine, with one caveat.** Two
  holdings carry a ₹0 lot paired with each pre-bonus purchase, dated with that purchase -
  correct in quantity, and correct in cost (a bonus share does have nil cost). But the DATE
  is the parent's, whereas a bonus share's holding period actually starts at allotment. It
  has not bitten: both FY sales of the affected name were priced from broker figures, and
  both brokers called them long term. It WOULD misclassify a bonus share sold within a year
  of its bonus as long-term. Left as-is deliberately; fix only with the owner's say-so,
  since redating lots changes stored data.
- **Funds: 8 of 12 reconcile outright**, and the two that failed did so by ~0.09% of units -
  ordinary NAV-date noise over 60-70 instalments - which is why the gate was widened (see
  `mfFifo`). One fund is fully redeemed AND has no scheme code, so it can never price; it is
  closed, so nothing future depends on it. **The private fund's history is genuinely
  incomplete (~15% of units unexplained)** - a redemption from it would book nothing and say
  so. Importing its missing entries is outstanding and is the owner's call.
- **`mfWarmNavs()` only fetches prices for funds with a payout THIS year.** A fund therefore
  reads "cannot reconcile" until the moment it actually pays out, at which point it warms
  and prices correctly. That is by design and self-correcting - do not read a cold fund's
  state as a data fault, and warm every fund's history before judging one.

### Every share PURCHASE verified, trade by trade (2026-09-21)

The owner asked for every individual purchase price - not averages - to be checked across all
three broker accounts. Done by pulling each broker's own complete export, stacking them into one
spreadsheet, and comparing against the live app. **Result: every purchase price and every
quantity in the app is correct.** No data was changed.

**Where a COMPLETE history actually comes from** (the screens all lie by omission):

- **ICICI Direct** - *Orders -> Order/Trade Book*, download button, one query for the whole
  range (see the gotcha above for why the CSV beats the screen). Plus **Segment: IPO** for
  allotments, and *Statements -> P&L Statement* per financial year for matched pairs.
- **Groww, either account** - *Profile -> Reports -> Transactions -> Stocks - Order history*,
  a from/to range that reaches back to **1 April 2020 and no further** (the report's own floor,
  not the account's), downloaded as xlsx. This is the report the "lazy-loading orders page"
  gotcha was written about; use this instead and the scrolling problem disappears. Pair it with
  *Reports -> Holdings -> Stocks - Holdings statement* for the authoritative current position.

**Three findings were raised with the owner and all three were wrong - the app was right every
time.** Each had the same cause: concluding from the accounts in view. The project already
carries that lesson from 2026-09-18 ("establish the full list of accounts BEFORE concluding a
quantity is wrong") and it was not followed. In order: an IPO allotment that looked doubled was
held across two demats; a rights-issue holding the broker's statement omits was real and paid
for; and the split-plus-bonus lot above. **There is a FOURTH demat** beyond the three that
produce statements - it holds a single IPO allotment and nothing else, and no export covers it.
Ask the owner before treating any shortfall as an error.

**Method notes worth keeping:** a broker's holdings statement values transferred-in shares at
nil, so the app's cost for a transferred holding will legitimately exceed it; a position's
in-app lots are the FIFO *residue* after pre-`history.end` sales, so a lot's quantity often will
not match any single broker order while its PRICE still must; and comparing an app lot list
against "everything ever bought" without deducting the cost released on shares already sold
produces a large phantom shortfall - that mistake was made here and had to be retracted.

### What has actually been verified against a broker - and what has NOT (2026-09-18)

The owner asked for a blanket "everything is correct, now and for ever". It was refused, with
this inventory. **Do not upgrade any line here to "verified" without doing the work.**

**Verified against an outside source:** every FY 26-27 sale (29 of them - funds to the
registrar's report to the paisa, shares to the two brokers' statements); both purchases
behind the four elimination-priced sales; all 12 purchases in the owner's own Groww account;
and 9 holdings whose quantity AND average match the broker's screen to the rupee.

**NOT verified, and each could put a future sale's profit out:**
- **Zero-cost lots from corporate actions.** Several holdings carry lots recorded at ₹0
  (bonus entitlements, and demerger children). Zero IS right for a bonus issue. It is NOT
  automatically right for a demerger, where cost must be apportioned between parent and
  child per the scheme - and the app has no record of which is which. A wrong apportionment
  stays invisible until that holding is sold.
- **The ICICI-held shares were BOUGHT IN GROWW and transferred** - the owner said so when
  Claude proposed downloading ICICI statements, and he is right: ICICI statements are not
  the source for them, the Groww order history is. The demerger parent reconciles exactly (the whole
  ICICI quantity was one Groww purchase), and the child holding is its demerger entitlement
  at the exact scheme ratio, so it needs no purchase of its own.
- **A bonus-issue holding: SETTLED, and the app is right to 6 paise.** Groww's own FY 2024-25 capital-gain
  report states the buy price for the shares sold that July as exactly half what was
  originally paid - one bonus halving - matching the app's lot price to the paisa. Feeding
  that back: total recorded purchases, less the cost released on the shares sold at that
  stated price, lands on the app's stored figure to within a few paise. Nothing is missing.
  Two wrong turns on the way, both worth remembering: only one order was ever filled -
  an identical order the previous evening was **REJECTED for insufficient balance**
  ("Qty 0/22" on its detail page), and *a Groww order list renders a rejected order exactly
  like a filled one, so open the detail before counting it*. And Claude told the owner
  a five-figure sum was missing, having assumed an averaging convention without checking; the broker's
  own figure disproved it. **Get the broker's stated buy price before calling a cost basis
  wrong** - the report is at Profile -> Reports -> Stocks - Capital gains, which takes a
  financial-year dropdown and downloads an xlsx carrying per-lot buy date, buy price and P&L.
- **The private fund was REBUILT from the broker's own records, 2026-09-18,
  and now reconciles.** Its stored units and cost had drifted (one instalment behind, and its
  tx list was missing the very first purchase), and the replay was ~15% short. Rebuilt to the
  broker's full transaction list - each with its real date, amount and allotment NAV - and its
  units/cost reset to Groww's official holdings statement. The
  replay now lands within 1.2 units (0.17%), the fund reconciles, and **the app's computed
  lifetime return for it landed within 0.02 percentage points of the broker statement's own
  XIRR** - an independent check that the rebuilt history is right, not merely self-consistent.
  How to get this data again (it is the only way to see a full MF history - the orders page
  silently returns just the newest ~20 rows, and a fund's SIP page shows only ONE
  registration, which here began a year after the real first purchase and misled the first
  pass): **Profile -> Reports -> Transactions -> Mutual Funds - Order history**, which takes a
  financial-year dropdown and downloads an xlsx carrying *units and NAV per transaction*.
  Pull every year and concatenate. **Profile -> Reports -> Holdings -> Mutual Funds - Holdings
  statement** gives the authoritative current units, invested value and XIRR - use it as the
  target, never the MF landing page's summary, which was stale here.
- **`mfWarmNavs()` only fetches prices for funds with a payout THIS year.** A fund therefore
  reads "cannot reconcile" until the moment it actually pays out, at which point it warms
  and prices correctly. That is by design and self-correcting - do not read a cold fund's
  state as a data fault, and warm every fund's history before judging one.

### Corporate actions: what to do when one happens

There is no feed for these and there never has been; the owner will report them as they hit
his demat (agreed 2026-09-18). The three are NOT the same job, and the demat only ever shows
the new QUANTITY - never what it did to cost - so "enter what the demat shows" is right for
one of them and wrong for the other two.

- **Bonus** - add the new shares as a ₹0 buy, dated the day they appeared. Quantity rises,
  total cost is unchanged (nothing was paid), average falls. Correct, and dating them at the
  bonus date is also *better* than the old import's habit of dating a bonus lot with its
  parent purchase (see the zero-cost-lot caveat above).
- **Split** - do NOT add rows. **Edit** the existing lots (`stockTxSheet`, v92): multiply each
  quantity, divide each price, keep every original date. A split creates no new shares in the
  tax sense - they inherit the original acquisition date - so adding dated ₹0 rows would
  misclassify them short-term.
- **Demerger** - the hardest. The new company's shares arrive free in the demat, but the cost
  must be **apportioned** between parent and child at the ratio the scheme specifies. Adding
  the child at ₹0 and leaving the parent alone keeps the TOTAL right while making both sides
  individually wrong, and that only surfaces years later when one is sold. One holding in this
  portfolio came from a demerger exactly this way.

**A lot can carry BOTH a halved price and a ₹0 lot, and that is not a double count**
(learnt 2026-09-21). A purchase old enough to have been through a **split** *and* a later
**bonus** legitimately shows both marks: the split halved its price and doubled its quantity,
the bonus then added free shares beside it. Only the oldest lots look like this; anything
bought after the split carries one free lot and nothing else, which makes the old one look
anomalous next to its neighbours. It was reported to the owner as a duplicated bonus and it
was not - the demat register held exactly the quantity the two events imply. **Count the
corporate actions the lot has lived through before calling it double-marked.**

**The self-check to give the owner, which needs no understanding of the above:** after
entering anything, the holding's **quantity AND average price** should both match his
broker's holdings screen. Quantity alone is not enough - it is the average that reveals a
botched cost treatment.

**Known divergence, worth stating before it surprises anyone:** Groww prices a bonus by
*halving the original lot* (its capital-gain report showed an old purchase at exactly half
its paid price), whereas the app's imported lots use full-price originals plus ₹0 bonus
lots. Both give the same TOTAL cost - that is why the bonus-issue holding reconciled to 6 paise - but FIFO
over them can report a different profit on a PARTIAL sale than the broker's statement does.
Total correct, per-sale possibly not. Raise it with the owner before "fixing" either side.

### Watchlist (v99, owner asked 2026-11-27)

A ☆ button beside search in the header opens `watchSheet()`: stocks and funds the owner follows
without holding them, each with its price and today's move, a × to remove, and a Stock / Mutual
fund toggle over one search box to add (stocks via the relay's `action=search`, funds via mfapi
search). The owner chose the header spot and "nothing more" per row (no change-since-added, no
target price, no 52-week range - the last would need a relay change).
- Data: `meta.watch = {id:{k:"s",s,n,at} | {k:"f",code,n,at}}`, a top-level `watch` section in
  the document. It went through the seven-place list above: `liveDoc`, both load paths
  (`loadRemote` and the sign-in handler), `applyDoc`, `docSummary`, `docLosses`; `cacheLocal`
  is automatic (it stores `meta`). `isFolioDoc` is unchanged on purpose (a watchlist alone is
  not a portfolio). The relay stores the whole document as sent, so no backend change was
  needed - and the relay's `shrunk_` guard deliberately does NOT cover `watch`: removing the
  last entry is a legitimate empty save, and the guard would refuse it.
- **Known exposure:** a device still running v98 or older does not know `watch`, so a save from
  it drops the section. Builds self-update within seconds of launch/foreground, so the window is
  small; if the owner ever reports a vanished watchlist, that is the first suspect. Partly
  self-healing: `loadRemote` only replaces `meta.watch` when the server copy has one, so a v99
  device that still holds the list writes it back on its next save.
- Removing asks for a second tap (the × turns red and the row says "Tap × again to remove";
  it disarms after 3 s) - the owner's rule that deletes confirm. Toggling Stock/Mutual fund
  cancels any pending lookup; a lookup whose sheet was replaced exits quietly; an unknown
  previous price shows "—", not 0.0%; symbols are URL-encoded (M&M).
- Prices are fetched when the sheet opens and after each add, not polled: stocks through
  `action=quotes` (relay, 45 s server cache), funds from
  `api.mfapi.in/mf/<code>?startDate=<14 days ago>&endDate=<today>` - the newest two rows give the
  NAV, its date and the day's move. Nothing reads `meta.watch` for any total, return or Plan.
- Fund names wrap to two lines (line-clamp) because their tail (Direct/Regular, Growth/IDCW)
  is what tells two schemes apart. Duplicates (same symbol or scheme code) are refused with a
  message. Add and remove go through `guestGuard()`; the advisor sees the list read-only.
- Wording: "Stock", never "Share" - the owner asked for the app's own word everywhere
  (2026-11-27).
- Tested in a sandbox (local copy, backend stubbed, real mfapi) at 375 px: header fits with five
  buttons, add stock, add fund, duplicate refused, remove, the save carries `watch`, restore
  preview counts it, and a restore from a copy without it is flagged in the losses list.

### What each lumpsum has become, and the fuller Home picture (v101, owner asked 2026-12-03)

The owner: "right now i dont see what my amount has become - it would have decreased or
increased, right?" and "below stocks and mf, pl also add the total of funds/lumpsum that are
not part of main total and esops also so i get complete picture of my portfolio".
- **Lumpsum tab (superseded in v102 - see below):** under every deposit (`kind:"in"`) a line from `mfLumpFate(fid)`: the same
  oldest-units-first walk as `mfFifo`, but each purchase lot remembers which deposit it came
  from. "Has become" = units of that deposit still held x today's NAV + money already taken out
  of those same units (units later consumed by a withdrawal/SWP x that sale's NAV). Without the
  taken-out part a deposit that was mostly withdrawn would look like a loss. A fully withdrawn
  deposit says "All taken out by <date>". `mfFifo` itself is untouched (it is proven against
  the registrar - keep it that way; `mfLumpFate` is a separate walk on purpose).
  - Returns `null` ("this fund's records don't add up") when sales exceed holdings or the
    walk's end units miss `f.units`; returns `{wait:true}` when only a NAV history download
    is missing. `mfWarmLump()` fetches those histories while the Lumpsum tab is open and
    retries once a minute while the price service is down (mfapi.in returns HTTP 429 when
    hammered - testing alone triggered it on 2026-12-03).
  - The top box adds "Your lumpsums have become" for the deposits in the period, with gain
    and % on what was put in, and says how many are not in it yet.
- **Home:** a section "Kept outside the total above" under Stocks and Mutual funds: ESOPs at
  value after tax (`esopSummary().net`, profit `pat`, cost = grant cost + tax paid at exercise;
  owner only, never for the advisor), HUF mutual funds (`hufTotals()`), private mutual funds
  (`privTotals()`), then "Everything together" adding all five. **Nothing here feeds the hero,
  the CAGR, the booked figure or any other total** - the headline still ties to the advisor's
  app. If the ESOP share price is unavailable the ESOP row shows "—" and the grand total says
  ESOPs are left out.
- Checked on the live account at 375 px (code injected for display only, nothing saved): the
  grand total equals the five rows added by hand; the lumpsum lines and the box fit one line each.
- The lumpsum audit that prompted this (2026-12-03): every deposit and withdrawal in the app
  matched the registrar by date and amount, to the paisa, except the private fund's (held at
  Groww, verified 2026-09-18). Route on ifaplanet: Transaction Reports -> By Family -> date
  range -> Get Report (`trxn_summary_period_summary_family.php`; per-scheme tables are hidden
  until expanded: Description, Date, Amount, Units, NAV). On the SWP source fund,
  "Systematic (Electronic credit ...)" rows are the SWP payouts going OUT, not purchases.
- **Live-data repair the same day, on the owner's "yes fix all gaps" (2026-12-03).** Written in
  one `mfWrite` through the app's guarded `saveRemote()` (never `force`), after a dry run on a
  copy, then checked by reloading the whole document from the server. Every unit move went
  through `mfTxRemath` (the tap-to-correct maths) and every new instalment mirrors
  `mfRecordSheet` (amount stored rounded, units from the registrar's amount and NAV, `pid` of the
  fund's plan). Fixed: one HUF redemption stored at the next week's NAV (units cut too few;
  `rc` re-derived); two SIP tranches stored with the previous month's NAV (a copied price);
  three instalment dates moved to the registrar's processing day (weekend/holiday shifts);
  one SIP's first instalment NAV; and two December instalments that had not been recorded.
  Afterwards each fund's units equal the registrar's within stamp-duty rounding. Lesson: a
  pre-filled NAV that is simply accepted can be last month's - when auditing, compare each
  entry's stored `nav` with the registrar's, not just the amounts.

### Home in lakh, and a plain Lumpsum view (v102, owner asked 2026-12-03)

- "on homepage pl show values in lacs": `homeHeroHTML` and `homeHTML` use `labs`/`slfmt`
  (a lakh or more as ₹14.02L, smaller amounts in full rupees). Extended to the Stocks and
  Funds cards in v103, when `kabs`/`skfmt` were deleted.
- "lumpsum section is very confusing to read. i just want to see, how much was invested and
  when, how much was withdrawn and when, and the remaining amount (in current values)": the
  v101 per-row "Has become / taken out / still invested" lines are GONE (`mfLumpLine` removed).
  `mfTxOnlyHTML` now shows a box with three figures - Invested, Withdrawn, "Remaining, worth
  today" (with what was put in for it and the gain) - then the same three as plain lists:
  each lumpsum (fund, date, amount), each withdrawal, and per fund what is left of the
  period's lumpsums (put in vs worth today). Rows still open the edit sheet.
- Entries in an HUF fund carry an HUF tag and a private fund's a PRIVATE tag (owner asked:
  he could not tell which lumpsums sit outside the main total). The three totals still add
  every entry, HUF and private included - the tags are what say so.
- "Remaining" = units of the period's lumpsums still held x today's NAV, against those units'
  purchase cost (`mfLumpFate` now keeps each deposit's purchase NAV as `buy`, `cost=held*buy`).
  It is deliberately never netted against "Withdrawn": withdrawals can come out of SIP-built
  units (several of his do), so invested - withdrawn - remaining would mix two pots of money.

### Lakh on every summary card, and lumpsum funds only (v103, owner asked 2026-12-03)

- "for stocks and funds - summary table - show values in lacs": `kabs`/`skfmt` (₹1,234.5K)
  are deleted; the Stocks (`heroHTML`) and Funds (`mfHeroHTML`) cards use `labs`/`slfmt`
  like Home. Per-holding cards keep full rupees.
- "in the lumpsum, only keep the huf fund and arbitrage fund ... rest all other lumpsums are
  additions to the same funds where SIPs are going ... dont include them in lumpsum tab, they
  need to come in portfolio". A fund now carries an optional `lump:1`, set in the fund editor
  ("SIP fund / Lumpsum fund"); the Lumpsum tab lists only those funds' entries. **`lump` is a
  display flag only - it touches no total, CAGR or booked figure.** Every other lumpsum stays
  in its fund's history in Portfolio and in every total, as before.
- He first asked for the arbitrage fund to leave the main total too, then decided on the
  question card: "keep this one part of main total and cagr so my totals matches app's
  advisor". Do not move it out of the totals.
- Set on the live account 2026-12-03 (owner's instruction): the HUF ultra-short fund and the
  arbitrage fund carry `lump:1`; written with `mfWrite`, checked after a reload.

## Data durability (do not weaken)

**Relay v15 write guard covers the WHOLE document**, not just stocks/txns: `shrunk_(old,inc)`
refuses any save that empties a section (`stocks`, `txns`, `mf.funds`, `mf.txs`, `mf.sips`,
`mf.swps`, `esops.grants`, `esops.lots`) or halves one that held >= 20 rows, and refuses to drop
`history`. Only `force:true` (the in-app restore flows) may shrink a section. This closed a real
hole: the v62 login bug left `meta.mf` unset in memory, and the old stocks-only guard would have
happily written the funds away.

1. Server rejects any save that empties a section, halves one that held >= 20 rows, or drops
   `history` (`suspicious_save`), unless the client passes `force:true` — only the Restore
   flows do. See `shrunk_` above for the exact section list.
2. Before the first save each day, the previous state is snapshotted to the Drive folder
   **"Folio Backups"**: `snap-<hash8>-YYYY-MM-DD.json` (pruned after 60 days) and
   `keep-<hash8>-YYYY-MM.json` (**permanent, never pruned**).
3. The app re-loads from the server when it regains focus after >2 min, so a stale tab can't
   overwrite newer data. Since v110 the server also refuses (`stale`) a save made from an outdated copy; see
   *Two devices at once*.
4. ⚙ Account → *Go back to an earlier version* browses and restores any snapshot in-app;
   *Save a copy to this device* writes the whole document (`liveDoc()`) as a file. Both restore
   routes preview the copy's contents and name what restoring it would **remove** first.
   **The banner is OFF since v100 (2026-11-27)**, replaced by the daily backup email to the
   second account below (`BK_BAR=false` in `bkShow()`; flip it to bring the bar back). The notes on it
   that follow describe how it works when on. It was a **permanent banner** (v76, a timed nudge
   in v75) under `#status` carrying the last-save stamp, with one tap to save. Until v100 that device copy was the only one outside the
   Google account holding the data file, the snapshots and the monthly email; since 2026-11-27
   the daily backup email to a second account (below) is the automatic one.
   - `bkShow()` decides whether it appears at all - **not** whether a save is owing. It is always
     on screen except for guests, an empty portfolio, and before the first load.
   - `bkOverdue()` only decides its **tone**: quiet (`--surface`/`--muted`) when the copy is
     current, gold (`.due`) once 15:30 has gone past without one. Do not wire it back to
     visibility; the stamp is the point, and a permanently gold bar becomes wallpaper.
   - `nudgeAt()` resolves to the most recent 15:30 that has passed, so before 15:30 today the
     live nudge is still yesterday's. An unanswered banner therefore just stays gold - nothing
     is created or replaced at midnight, because there is one banner and one stored timestamp.
   - `bkStamp()` renders it, reusing the app's `toLocaleDateString("en-IN",…)` so "5 Sept" reads
     the same as every other date in the app.
   - `renderNudge()` rebuilds only when `last|due` changes, so the row is never swapped under a
     finger and the "Saved" confirmation survives the 5s `renderHeroOnly()` tick.
   - Both the banner and the Account button go through `exportBackup()` and both call
     `nudgeDone()`. Keep them on one path or saving from Account leaves a stale stamp.
   - Saving in the morning still turns the banner gold at 15:30 that day: the rule is "since the
     last 15:30", not "since midnight". Raised with the owner and not settled either way - it
     matters less now the banner is permanent, since only the tone changes. Ask before altering.
5. Wrong-PIN attempts are counted per account and a given wrong credential only ever costs one
   strike, so one stale device cannot lock the owner out (see the lockout gotcha).
6. The monthly email below puts a copy in a second Google *service*. It is not outside the
   account - see the correction under *Monthly off-Drive backup*.
7. **The daily backup email to a second Google account (2026-11-27) IS outside the account** -
   see *Daily backup email to a second account*.

### Daily backup email to a second account (2026-11-27)

`dailyBackup` / `setupDailyBackup` in the relay (project HEAD only - triggers run head, the web
app never calls it, so no new deployment or /exec URL). About 5 pm IST every day, changed or
not, the whole account file is emailed as `Folio-daily-YYYY-MM-DD-HHmm.json` to the address in
the script property `daily_to` - an address on a DIFFERENT Google account, so the copies belong
to that account and survive losing the Folio one. Subject: `Folio backup · 27 Nov 2026, 5:00 PM`
(the owner asked for the date and time in it). The JSON is parsed and checked for stocks or
funds before sending; a missing address, missing file or unreadable data sends a
`Folio backup PROBLEM · …` email (to `daily_to`, cc the Folio account) instead of nothing.
- **Live since 2026-11-27, 11:22 IST:** set up from the editor (`daily_to` set by a one-off
  function that was then removed, so no address sits in the live code either); the first email
  arrived in the other account's INBOX (not spam) with the attachment and counts matching the
  live document. Triggers page shows exactly one `dailyBackup` and one `monthlyBackup`. The
  scheduled run is confirmed: the 30 Nov 2026 email arrived at 5:04 PM.
- **How it was decided:** the owner first asked for this email, then for a Drive folder keeping
  the last 10 files (older ones to "To be deleted") in his other account. A Drive folder needs
  a second script in the other account, because a file the Folio script creates is owned by
  the Folio account wherever it sits. That was built and reviewed, then dropped before going
  live on his question "is email the more risk-free option... I may not have Claude tomorrow":
  email has one moving part and nothing to clean up, and every day's copy simply stays in the
  inbox. Do not rebuild the Drive version unless he asks.
- **Known gap, told to the owner:** if the Folio account itself is lost, the emails just stop
  (nothing is left to send a warning); that is exactly when the copies already in the other
  inbox are used. A missed day shows as a gap in the dated subjects.
- The address is in script properties and the owner's private notes, never in this public repo.
  If that inbox is full, Gmail rejects the mail and the bounce lands in the Folio account's
  inbox; a MailApp error reaches only Google's failure notice there too. Tell the owner to mark
  the first email "Not spam" if it lands there (spam is auto-deleted after 30 days).
  About 100 KB a day, about 35 MB a year, against Gmail's free 15 GB - remind the owner that
  the other account's storage is shared with its Drive (it was about two-thirds full on
  2026-11-27), and to sign into that account now and then: Google may delete a personal
  account after about two years with no sign-in.

### The daily Excel (2026-12-01)

The 5 pm email also carries `Folio-YYYY-MM-DD-HHmm.xlsx`, a plain-English workbook the owner
asked for ("easy to read for a layman... 4 tabs: overview, stocks, mf, esops"):
- **Overview** - Stocks, Mutual funds and Total (invested, value today, profit or loss in ₹
  and %, today's change), exactly the app's Home scope; then, "kept outside the total, as in
  the app": ESOPs (value after tax, profit after tax), HUF funds, private funds; then a note on
  how many stock prices were fresh and that fund prices are the last published day's.
- **Stocks** - one row per live holding (the app's `all()` order: largest first), with group,
  shares, average buy price, invested, price today, value, P&L ₹/% and today's change; total.
- **Mutual funds** - every fund with units, held by You/HUF/Private, latest price and its date;
  total over the funds the app counts.
- **ESOPs** - one row per exercised lot (grant, date it reached the demat, shares, exercise
  price, value, gain, the lot's tax rate, tax and value after tax), the summary the ESOP tab
  shows, and options still to vest by year.
**How the numbers stay identical to the app - without running fetched code:** the relay holds a
GENERATED copy of the app's own functions (the "app sums" block, `function xlApp_(...)`), written
from `index.html` by `node tools/excel_sync.js` (names in `XL_FUNCS`, cut-out logic in
`tools/excel_extract.js`). The relay runs that copy on the account file with the day's prices
(relay `quotes_` for stocks and `ESOP_SYM`; mfapi `?startDate/endDate` for the last two NAVs).
Nothing is fetched or evaluated at run time. **Why a copy, not a live fetch:** the first design
fetched `index.html` from Pages and ran it with `new Function`; review pointed out that this
runs GitHub-controlled code inside the Google account with full Drive and Mail access, so a
compromised GitHub could reach everything there. The copy closes that, and keeps the Excel
working even if GitHub is down. **The copy cannot drift:** `tools/excel_smoke.js` (a step in the
release workflow) first fails if the block in `relay/Code.gs` differs from what `index.html`
yields today - proven by changing one constant in the app, which blocked the release with the
fix-it message - then runs the core on a made-up account. **When it fails:** run
`node tools/excel_sync.js`, commit, and paste `relay/Code.gs` into the live editor (Cmd+S; no
deployment needed - the daily trigger runs head). Rules the extraction relies on: each name in
`XL_FUNCS` stays top-level as `function name(` or `const name=` at column 0, consts end with
`;`, no template literals or quote/brace-bearing regexes inside them; a new helper they call
must be added to `XL_FUNCS`. New app sections (e.g. the watchlist) are not in the Excel unless
added on purpose. Real-data proof 2026-12-01: every stock row, both totals, HUF/private, the
ESOP summary and every lot equal the app's own functions (max difference 0). Blind spot: in a
browser unknown names resolve to the app's globals, so completeness is proven by the node smoke
run, and only for the paths it exercises.
**Missing prices are said, never shown as real figures:** a stock or fund with no fresh price
keeps its last known price, shows no "today's change", and is marked "(last known price)"; the
Overview says how many stocks and funds got fresh prices; a missing ESOP share price shows
"price not available today" instead of zeros.
**The file is written by hand** (`xlSheets_` -> `xlBook_` -> `Utilities.zip`, each part stored
UTF-8 via `setDataFromString`): inline strings, a styles part built from the formats actually
used (xf 0 is plain text, so cells typed in later look normal), rupees in Indian grouping chosen
by size (`xlMoneyFmt_`; correct up to ₹99,99,99,999 - at ₹100 crore the grouping would read
western), gains green and losses red, frozen header rows, landscape one-page-wide printing, no
"NaN" (shown as "—"), control characters stripped. No SpreadsheetApp, so no new permission and
nothing left in Drive. Checked by opening the sample in Microsoft Excel and exporting each tab to
PDF; a layout change should repeat that (`node tools/excel_smoke.js <dir>`, zip the parts, open).
**Live since 2026-12-01, 12:10 IST:** pasted into the editor (the live code had equalled the
mirror apart from one blank line; the whole mirror, header comment included, is now the live
code), `dailyBackup` run once from the editor: done in 4 s with no new permission prompt, the
email reached the other account with both files, and the .xlsx opened in Gmail's viewer with
all four tabs (16 of 16 stock prices and 11 of 11 fund prices fresh) - proof that
`Utilities.zip` keeps the folder paths Excel needs.
**Failure never blocks the backup:** if prices are too slow (over 2 minutes) or anything throws,
the email still goes with the JSON, the subject gains "· no Excel today" and the body says why.
**Sharing copy:** the shared zip's `relay/Code.gs` must have its app-sums block regenerated from
the de-personalised `index.html` (`node tools/excel_sync.js <that index.html>` on the copy), so
the recipient's ESOP ticker is theirs, not the owner's.

### Monthly off-Drive backup

`monthlyBackup()` emails the account JSON to the script owner on the 1st of each month.
**Installed and live since 2026-09-11** (Triggers page shows one time-based trigger on `monthlyBackup`,
running against Head). The Apps Script project is named **"Folio backend (portfolio app)"**.
(`setupMonthlyBackup()` installs or reinstalls the trigger; `backup_users` script property, default
the `backup_users` script property names the account - the code constant is deliberately empty
so a public repo never carries half a login, `whoIsBackedUp()` prints what is configured, and a
run with nothing configured emails the owner a warning instead of failing silently). It exists
because the live file, the daily snapshots and the monthly archive all sit in one Google account.
**Be accurate about how far it goes:** `MailApp.sendEmail` addresses
`Session.getEffectiveUser().getEmail()` - the script owner - so the attachment lands in the *same*
account's Gmail. It survives a bad restore, a deleted Drive folder or a wiped data file; it does
**not** survive losing the account. Since 2026-11-27 the copy that does is the **daily backup email to a second
account** (below), which replaced the device-copy banner of v75-v99.

**Head vs deployed (historical - the split is now CLOSED):** the backup functions live in the
project **head**, and time-driven triggers run head. The web app used to serve a *pinned* version,
so `?action=ping` answered a lower number than head - that gap was the design, not drift: it kept
the live app from ever being blocked on scopes it had not been granted. The owner's authorisation
turned out to already cover Mail + Trigger, so the split was closed and **the web app now serves
the same code as head** (see *Architecture*): deployment **"Version 19"**, `?action=ping` answers
**v:21** - two unrelated counters, do not try to align them. Verified live on 2026-12-30.
Redeploying head is still never worth doing mid-market-day.

**Verified end to end on 2026-09-11**, not just by reading code: the trigger was installed and
listed on the Triggers page, `monthlyBackup()` was run once, the mail arrived, and the attachment
was downloaded and checked. Its SHA-256 equalled the stored document's byte for byte (86,004 B),
and feeding that file alone to the deployed app's `applyDoc()` from an empty state rebuilt every
section and re-serialised identically. Re-run that proof after any change to the document shape.

### Changing a PIN

Owner: ⚙ Account -> *Change my PIN* (`pinSheet()` -> `setpin`). The client updates `AUTH.p` and
localStorage on success; other devices on the old PIN drop to the sign-in screen (`authGone`).
Advisor: ⚙ Account -> *Advisor access* -> set a new PIN (replaces the old immediately) or
*Revoke access*. Verified end to end on a throwaway account: old PIN rejected, new PIN works,
data and snapshots intact under the new PIN, advisor unaffected by an owner PIN change, old
advisor locked out the moment a new advisor PIN is set, and revoke locks out everyone.

**Confirmed on the LIVE account, 2026-09-17** - the owner rotated their own PIN and reported the
portfolio rendering normally *and* ⚙ Account -> *Go back to an earlier version* still listing the
old snapshots. That is the `sha(user:pin)` rename of the data file **and** of every `snap-`/`keep-`
file working on real data, not just on a throwaway. Tell the owner to save a device copy first
anyway: the rename is the one moment every stored artefact for the account moves at once.

### Backup file naming

Device export: `Folio-backup-YYYY-MM-DD-HHMM.json` (capital F so it is findable by eye in a
phone's Files app, ISO date so copies sort chronologically, clock time so two saves in one day
do not collide). Monthly email attachment: `Folio-backup-<user>-YYYY-MM-DD.json`. Daily email attachment:
`Folio-daily-YYYY-MM-DD-HHmm.json`. Keep all three prefixes.

### Restores must apply the WHOLE document

Both restore paths (server snapshot and pasted file) used to do `stocks=d.stocks; txns=d.txns`
and then `saveRemote(true)`. That is `force:true`, which **bypasses the write guard** - so a
restore silently wiped funds, ESOPs and the imported history, the exact data the backup was
holding. v70 routes both through `applyDoc(d)`, which sets every section (and clears one the
document genuinely lacks), and shows `docSummary(d)` for confirmation before overwriting.
**Adding a new top-level section is a seven-place change.** Miss one and it silently fails to
save, fails to restore, or gets wiped: `liveDoc()` (what leaves the app - saves AND the device
export read it), `applyDoc()` (restore), `docSummary()` (the preview), `docLosses()` (the
"this removes..." warning), `isFolioDoc()` (paste validation), `cacheLocal()` (it stores whole
`meta`, so `meta.x` is automatic but a NEW top-level key outside `meta` is not), and the relay's
`shrunk_` guard. Note the naming asymmetry: in memory these live as `stocks`, `txns` and
`meta.history` / `meta.esops` / `meta.mf`, but in the document they are all top-level.

## Sharing the code (owner asked 2026-10-30)

The owner wanted a copy of the code to hand to others, with nothing of his in it. Built as a
zip of `index.html`, `sw.js`, `manifest.webmanifest`, every icon (incl. the two
`icon-maskable-*` since v97), `relay/Code.gs`, `README.md` and, since 2026-12-01, `tools/`
(`check_release.py` and the three `excel_*.js`, which the README's setup steps use). Last rebuilt
2026-12-01 at v100; the previous v96 copy went to the Trash - **never this file**, which carries details of his portfolio. Changes in the
shared copy only, the live app untouched: `BACKEND` set to `PASTE_YOUR_WEB_APP_URL_HERE`
(left as is, a recipient's data would land in the owner's Drive); the sign-in placeholder
the owner's name -> `e.g. priya`; `ESOP_SYM` emptied with a "your employer's ticker" comment,
and `esopSyms()` guarded so an empty ticker is never requested; the README line pointing at
this file dropped. Rebuild it the same way after a release and grep the result for the
owner's name, employer and `AKfycb` before handing it over. Since 2026-12-01 also regenerate the shared
`relay/Code.gs`'s app-sums block from the shared `index.html` (see *The daily Excel*). `tools/excel_smoke.js`
reads the ticker from that block and skips the ESOP-price assertion when it is blank, so the
shared copy's own checks pass (run both checks inside the copy before zipping). Test the copy by
serving it on 127.0.0.1 and opening it in the owner's Chrome; the Claude app's built-in browser
refuses the service worker on a local address, which is not a fault in the copy.

## Release process

```bash
# 1. edit index.html
# 2. bump BOTH: CACHE in sw.js and BUILD in index.html (folio-vN -> folio-vN+1)
git add -A && git commit -m "..." && git push
# 3. the push runs the "Check and publish" workflow: check first, publish only on a pass.
sleep 10; gh run watch -R ankit-icici/folio $(gh run list -R ankit-icici/folio --commit $(git rev-parse HEAD) --json databaseId -q '.[0].databaseId')
#    then confirm the live BUILD flipped:
until curl -s https://ankit-icici.github.io/folio/index.html | grep -q 'BUILD="vN"'; do sleep 30; done
```

An installed PWA only re-checks `sw.js` on launch/foreground/10 min, so after a release ask the
user to foreground the app and tap Refresh in the message (or close and reopen it); `BUILD` at the foot of the Account sheet tells you what they are on.

Pages source is **GitHub Actions** (switched 2026-11-13 from "deploy from branch", so the check
can block a release). Docs-only pushes publish too; that is harmless. Three jobs: check ->
package (upload) -> publish (waits 20 s, then deploys). Upload and deploy were one job until
2026-11-25: sometime after 11-13 a fresh upload began taking seconds to appear in the run's
artifact list, so deploying straight after it failed with "No artifacts named github-pages".
If publish fails: "Re-run failed jobs" (publish only) or a fresh run
(`gh workflow run -R ankit-icici/folio pages.yml --ref main`); never "Re-run all jobs", which
uploads a second artifact ("Multiple artifacts"). A failed publish leaves the previous build
live, so the app is never broken by it. Commit as
`ankit-icici <290023174+ankit-icici@users.noreply.github.com>`.

### The new-version message (v109, 2026-12-30)

The owner's rule for all his apps: a small message with a Refresh button; the app never refreshes
by itself, never covers what he is doing, and refreshing never loses work. Until v108 Folio
reloaded itself. Now (`checkBuild`, `showNew`, `goNew`, `keepPlace`, `backToPlace`):

- Only a **higher** build number counts, so a rollback must be published under a new number.
- It appears under the header, in the page and not over it, only once the new `index.html` is
  really being served, and only with no form open, nothing being typed or saved, and the page at
  the top. Once shown it stays. It is not shown on the sign-in screen (a typed PIN cannot be kept).
- Refresh leaves the box being typed in (that stores a target), waits for `pendingSave` and
  `mfCheckBusy`, and reloads only when both are clear; offline it stays and says so. From then
  until the new page arrives the app cannot be used (`inert`, "Updating…", undone after 30 s). `mfAutoRun`
  is not waited for: it writes through `saveRemote`, which sets `pendingSave` at once.
- `saveNow` (same release): one save at a time, so an older copy can never land last; a change made
  while the login is locked stays unsaved instead of counting as saved; a confirmed restore keeps
  its `force` until it is stored; a refused save (`saveNo`) blocks Refresh with its own message. A failed save is sent
  again every minute and on return to the app (`saveAgain`). Signing in resets `backoffUntil`: after a
  PIN change elsewhere it stayed 24 h ahead, so nothing was saved until the app was reopened.
- The tab, filters, open rows, half-typed Plan and ESOP numbers and the scroll position travel in
  `sessionStorage` (`folio_back`): same login only, used once, ignored after 5 minutes.
- **A new top-level `let` that holds a screen setting or draft goes into both lists**
  (`place`, `setPlace`); `tools/update_test.js` fails until it is there or in its skip
  list. `check_release.py` fails if anything but the Refresh button can reload the page.

**The home-screen icon is not updated by a release.** Android's installed app is a package Chrome
builds from the manifest; Chrome re-checks it on its own schedule (days), and newer Chrome asks
the user before changing an icon. When the icon must change now: long-press Folio -> App info ->
Uninstall, then open the app link in Chrome -> menu (three dots) -> Install app. The portfolio is not
touched (it lives in Drive); the phone may ask for the username and PIN again.

### Changing the backend

Apps Script has no CLI here — edit in the browser (the user must be signed into their Google
account; drive it with the Chrome tools):

1. Open the project URL above; the editor is Monaco — set the whole file with
   `monaco.editor.getModels()[0].setValue(src)`, then Cmd+S.
2. A "You're currently signed in as…" popup often swallows the first clicks — dismiss it (OK) first.
3. Deploy → **New deployment** → type Web app → Execute as **Me** → access **Anyone** → Deploy.
   *Manage deployments → edit* is flaky in automation; creating a new deployment is reliable.
4. **A new deployment means a new `/exec` URL** → update `BACKEND` in `index.html`, and mirror the
   code into `relay/Code.gs`.
5. Old deployments keep serving their old code version; they are not auto-retired.

### Verifying against real data

(Do not trust a blanket claim that the Apps Script `/exec` is unreachable from a sandbox - it
has been reached successfully with plain `curl`. Try `?action=ping` first; only fall back to the
browser if it actually fails.)

Never ask for the PIN. Ask the user to sign in in their browser, then run checks through that
signed-in page (`api()`, `stocks`, `txns` are all in scope), e.g.
`await fetch(api('action=snapshots')).then(r=>r.json())`.

When the browser is unavailable — or to *prove* an invariant rather than eyeball one — verify the
**deployed** logic offline: `curl` the live `index.html`, pull the functions out of it by name
(brace-match from `function <name>(`), and run them in node with `new Function('mfunds','mfTxs',
code + 'return {…}')`, feeding a synthetic dataset in the real `meta.mf` shape. This tests what is
actually shipped, not a local copy. The strongest form is a **differential** run: build the same
dataset with and without the thing under test and assert the outputs are identical to several
decimals — that is how the "private funds move no total and no return" rule was confirmed.

## Gotchas that have caused real bugs

- **Service worker**: if a change seems not to deploy, it's the cache. Bump `CACHE`; when
  testing, unregister the SW and clear caches before reloading.
- **Yahoo quote fields lie**: `meta.regularMarketPrice` / `chartPreviousClose` are sometimes wrong
  or misaligned (one holding once showed a price about 20% off the real one). Use the last two non-null values of
  `indicators.quote[0].close` from `range=5d`. This is why the backend does it that way.
- Apps Script cannot be reached from Anthropic cloud sandboxes (egress-blocked) — browser or
  local shell only.
- The app must keep working when the backend is unreachable: render from `localStorage` cache and
  show the offline state, never a blank screen.
- Sorting default is **current value**, not invested amount.
- Flows are shown from the user's pocket's perspective: buys negative, sells positive/green.
- **Never count a sell whose matching buy isn't in the data** — it reads as free income and
  inflates the return. This produced a materially wrong CAGR once - several points above
  the truth - and it looked plausible, which is why it went unnoticed.
  Either import both sides, or exclude the record from the return calculation.
- Broker exports are dirty: Groww emits **₹0 "SELL" rows for off-market transfers** between the
  owner's own accounts (drop them — internal moves, not trades) and for rights/bonus
  entitlements, and some rows carry corrupt dates (year 1971). **A 1971 date is recoverable, not
  lost** (2026-09-21): those rows are BSE orders whose Exchange Order Id begins with the trade's
  epoch-milliseconds timestamp, so the first 13 digits decode straight back to the real date.
  Every affected row checked this way landed in a plausible window agreeing with its neighbours.
- **ICICI Direct**: the trading UI shows only today. The history lives on `ireports.icicidirect.com`
  — *Orders → Order/Trade Book* (set the period, then press View) for trades, and
  *Statements → P&L Statement* for matched buy/sell pairs with cost basis, which is the
  authoritative source for a realised gain. Its *Capital Gains* statement covers mutual funds
  only. Its instrument codes are internal and are **not** NSE tickers (one company's internal code differs entirely from
  its NSE symbol) — always resolve the symbol before storing it.
  **Use the download button, not the screen** (2026-09-21): the Order/Trade Book's CSV export
  already carries real NSE symbols instead of the internal codes, and contains executed and
  part-executed rows only, so rejected / expired / cancelled orders — which the screen renders
  identically to filled ones — cannot be miscounted. The period picker accepts a range of any
  length back to 2007, so one query covers the whole history; the preset buttons only reach the
  previous financial year. The end date cannot be today. The **Segment** dropdown also holds
  IPO, FD/Bonds, Mutual Funds, F&O, Commodity and Currency — Equity alone is not the full picture.
- **An IPO allotment DOES have a purchase record - this file said otherwise for months and was
  wrong (corrected 2026-09-21).** Both brokers record one, just not where a share trade lives:
  ICICI keeps applications under **Order/Trade Book -> Segment: IPO**, where *View Details* on an
  allotted row states the bid quantity and price; Groww folds allotments into **Stocks - Order
  history** like any other buy (they are recognisable by a short numeric order id and a 15:30
  timestamp). The old claim was used to justify *estimating* a cost rather than looking it up -
  including for a real 2026 trade, whose allotment price was sitting in ICICI's IPO tab all
  along. The "never count an orphan sell" rule still stands; the fix is to go and find the
  allotment, not to assume none exists.
- **Duplicate function declarations shadow silently.** Rewriting a screen and leaving the old
  helper behind means the later declaration wins and the new one never runs — no error, just a
  UI that ignores input. After any rewrite: `grep -c "function <name>"` and expect 1.
- **Don't reuse the `pt` class for a new table.** It carries `min-width:452px` for the Plan
  layout, which forces sideways scrolling on a 375px screen no matter what the new table sets.
- When adding a field to `meta.esops` (or any settings blob), add it to the **reader** too —
  `esops()` returns an explicit object, so a field it doesn't list is written and then ignored.
- Mobile first: transaction rows are two lines (name + chip, then date · qty × price) with the
  amount on the right. Five-column table layouts truncate names to "He…" on a phone.

### ifaplanet (the advisor's mutual-fund portal)

Regular-plan fund data comes from the advisor's portal, `ifaplanet.com` ->
`get_family_report_detail.php` (the owner signs in himself). Quirks that cost real time:

- The SWP table renders **empty until "Show All SWPs" is clicked**; same pattern for SIPs/STPs.
- The SIP register **double-lists** a fund held under two folios, so the monthly total it
  shows can be double the real one. Cross-check each registration against that fund's invested amount.
- Rows labelled "Systematic (Electronic credit)" on the SWP source fund are **SWP payouts
  arriving**, not SIPs. In the app they are modelled as an SWP with a `to` destination.
- The family layout repeats HUF rows; dedupe before importing.
- **Why its CAGR differs from the app's (CORRECTED 2026-12-09; an earlier note here called it an
  "average-holding-period shortcut" - that was wrong).** Both use XIRR. The portal's covers only
  the units **still held** - each remaining purchase lot from its own date to today - so money
  already withdrawn (with its gain) and fully exited funds drop out. The app's is the
  **lifetime** XIRR over every recorded flow, withdrawals and exited funds included. Proven
  on the live data: funds never withdrawn from match to the decimal, and re-running the app's
  data on the remaining FIFO lots alone reproduced the portal's figure for funds that had
  withdrawals. The portal also annualises holdings only weeks old, where the app waits 90
  days. Invested and current value agree. Do not "fix" the app to match a portal's number -
  they answer different questions. Ankit decided (2026-12-09) not to add the portal's
  held-units XIRR to the app; keep only the lifetime figure - don't offer it again.

### Importing a broker's history

Read the broker's own **order/transaction ledger** before modelling anything. Do not
reconstruct a history by fitting NAV series to current units: current units only reflect what
survived, so any past redemption is invisible to the fit. That mistake put a 5.8-year SIP
(dozens of instalments and several redemptions) into the app as a fraction of the instalments and
no redemptions - turning a solidly positive lifetime XIRR into a small negative one, because
the money already taken out had vanished from the picture.

Groww specifics: the ledger is **All orders → Mutual Funds** (`/user/order/mutual-funds`), and
it **lazy-loads** — scroll until `document.body.scrollHeight` stops growing, else you silently
get only the newest ~20 rows. Its dashboard shows three unlike numbers at once (a portfolio
XIRR tile, a per-fund XIRR column, and your actual total return); only the last is arithmetic
on your own money, and a positive XIRR alongside a below-cost holding always means past
redemptions. Redemption rows may be denominated in **units**, needing that date's NAV to value.

## Design language

Ivory/near-black surfaces, restrained gold accent, Instrument Serif (wordmark, sheet titles),
Schibsted Grotesk (UI), Spline Sans Mono (all figures). Full light/dark support via CSS tokens
on `:root`, `@media (prefers-color-scheme: dark)` guarded with `:root:not([data-theme="light"])`,
and `:root[data-theme="dark"]`. Minimal chrome, no explanatory clutter, mobile-first (max-width
560 px, safe-area insets). Keep it that way.

- **The sub-tab row is frozen under the main one (v79).** `#subseg` is what carries
  `position:sticky`, **not** the `.seg.sub` nav inside it: a sticky element can only travel
  within its containing block, and that wrapper is exactly the nav's own height, so sticking the
  nav itself does nothing at all. The nav's old `margin-top:10px` moved onto the wrapper as
  `padding-top`, both to keep the spacing identical and to stop the margin collapsing out of the
  sticky box. `#subseg:empty` resets to static with no padding, so Home and ESOP - which render
  no sub row - gain no stray gap. The offset is `calc(10px + var(--segh))`, where `--segh` is set
  by `syncSegOffset()` from the main pill's real `offsetHeight` (called in `render()` and on
  resize) rather than a hardcoded constant, so platform font metrics cannot make the two
  overlap. Measured after the change: main pill 10 → 51.9, wrapper sticks at 52, sub pill
  62 → 101.2, i.e. the original 10px gap and no overlap.
- `renderHeroOnly()` (5s interval) has its OWN copy of the per-tab hero switch - a new tab's hero must be added BOTH in `render()` and `renderHeroOnly()`, else the hero blanks a few seconds after opening the tab (bit the Funds dashboard in v56).

## Advisor (guest) access & privacy
- Relay v11: a second per-account PIN stored as script property `g:<user>` (sha, same scheme as `u:<user>`). `auth_` returns `{guest:true}` for it; `load` strips `esops` server-side and tags the reply `guest:true`; every write (`save`, `setguest`, `unregister`) and `snapshots`/`snapshot` return `forbidden` for guests.
- Owner sets/revokes it from Account -> "Advisor access" (POST `{action:'setguest',gp}`; empty gp revokes).
- Lockout gotcha (relay v13): the brute-force guard used ONE global 'fails' counter (>30 in 10 min = every login refused, owner included). The app re-prices every 15s, so a single device holding a revoked/changed PIN burned 4 strikes a minute and locked the account out. v13 counts per account (`fu:<user>`, >20) and each distinct wrong credential (`fh:<hash>`) adds only its FIRST failure, so a looping stale device costs 1 strike. `clearLock()` in the editor clears the counters. Client v65: `authGone()` stops the polls - 'locked' backs off 5 min, 'unauthorized' signs out to the login screen.
- Home's `+` opens `addWhatSheet()` (stock or fund) because Home holds both kinds; Stocks/Funds/ESOP tabs go straight to their own add sheet. (Redemption lives under **Mutual funds** above.)
- `guestGuard()` fronts every mutating sheet, so the advisor keeps the whole UI (including the `+`) but each editing door answers "View-only access". `maskGuard()` does the same while the privacy shutter is on.
- Private funds (relay v14 + client v69): a fund with `priv:1` in `meta.mf.funds` is deleted from every GUEST load, along with its sips/swps/txs (and a swp's `to` is dropped if it pointed at one). **It is also outside every aggregate in the OWNER's view** - `mfCounted = f => !(f.who==="HUF") && !f.priv` gates `mfTotals`, `mfReturns`, `combinedCagr`, the Home hero and the fund count, and the SIP/SWP headline totals exclude private plans (surfaced as a separate "plus X/month on private funds" line). The point is that the owner's dashboards tie to the advisor's official app figure for figure, always. Private funds stay visible in Portfolio under "Private - outside every total", with their own per-fund CAGR, and `privTotals()` exists if a private subtotal is ever wanted.
- `hufTotals()` must test `f.who==="HUF"` directly, NOT `!mfCounted(f)` - otherwise private funds silently land in the HUF subtotal.
- Relay v12: guests KEEP `search` and `quotes` (public market data) - only `snapshots`/`snapshot` and every POST are owner-only. v11 gated all of doGet after `load`, which silently killed stock search in the advisor view (client showed "Nothing found").
- App: `AUTH.g` set at login from the reply; `isGuest()` hides the ESOP tab and the + button, no-ops saveRemote/saveNow, slims the Account sheet. The advisor logs in with the SAME username + the advisor PIN at the same URL.

## What is in the live account (shape only - no figures in a public repo)

Ask the owner for current numbers; this is only so you know what exists:

- **Stocks**: a couple of dozen holdings across Core and Satellite. The employer's own shares are
  ESOP-only and never appear in `stocks{}`.
- **Funds**: several counted personal funds, one HUF-held fund (excluded from every aggregate),
  one fully-redeemed fund kept at `units:0` so its flows still count, and one **private** fund
  (self-managed, held at a different broker) that is outside every total on both sides.
- **ESOPs**: a handful of grants with their exercised lots; perquisite amounts are the actual
  per-lot figures from the owner's sheet (a mix of rates), not a flat rate.
- **Imported history**: a multi-account broker ledger ending at `history.end`, which is why
  hand-entered trades need `keep:1`.
- **Advisor access**: no advisor PIN is set at present. Setting one is the owner's call.

### Open decisions / backlog

1. **Three exited funds at the self-managed broker are not imported** (the owner was offered
   this and has not decided). They would join as closed private funds and, being private, would
   move no dashboard figure - only the Closed group and their own per-fund CAGR.
2. **DONE 2026-10-30: personal details removed from this file AND from the repo's history**, on
   the owner's word ("remove my personal details from the public notes", then "clean the older
   saved versions out of GitHub's history too").
   - This file was redacted: fund and share names, rupee amounts, share counts, ESOP grant
     sizes and rates, the employer's name and the family-member account became generic wording;
     every working rule stayed. **The full pre-redaction file is in the private repo
     `folio-backups` under `notes/`** - read it there when a task needs the specifics, and
     **keep such specifics out of this file from now on.**
   - History was rewritten with `git filter-repo` and force-pushed: every old version of this
     file was dropped (docs-only commits went with it, 140 -> 109 commits, then this file was
     re-added clean); the two early `index.html` versions carrying a seeded `PRESET` of real
     holdings and targets had it emptied; commit messages naming holdings, amounts, the ESOP
     rates or the employer were reworded; and **every author email was mapped to the GitHub
     no-reply address** (110 commits had carried the owner's personal Gmail). Before the
     rewrite, the complete original history was saved as a git bundle in `folio-backups`
     under `history/`. The tip files were byte-identical before and after, so the live app
     did not change.
   - **Commit only as `ankit-icici <290023174+ankit-icici@users.noreply.github.com>`** - set it
     per clone (`git config user.email ...`), or the personal address comes back.
   - Left in on purpose: the login username (it is part of the public GitHub name and the app's
     own address, so scrubbing it achieves nothing and would corrupt those URLs - the PIN is the
     real lock, and it was rotated 2026-09-17), the public `/exec` URLs, and what the CURRENT
     code still carries: `ESOP_SYM="ICICIBANK"` with its comment, and the `e.g. ankit` sign-in
     placeholder. Offered 2026-10-30 and the owner said leave them - do not re-propose.
   - Residual: GitHub keeps orphaned commits reachable by their old ids until it garbage-collects
     them; the owner was given the text to ask GitHub Support to do that. 0 forks, so no
     fork-held copies exist. A paid GitHub plan (private repo serving Pages) was declined
     2026-09-17 - do not re-propose it.
3. **The FY figure that includes holdings, not just sales, was offered and deferred.** On
   2026-09-18 the owner was given the choice and picked booked-only (shipped as v87), which
   is the half the trade records can prove on their own. The other half — his holdings rising
   or falling since 1 April — needs historical closes through the relay, so it costs a backend
   change, a new deployment and a new `/exec` URL. He has not said no to it; he has not been
   asked again since. Worth re-offering once he has lived with the booked figure, and note
   that from FY 27-28 the baseline problem disappears on its own.
4. Nothing else is half-built. If a feature looks unfinished, ask before assuming.
