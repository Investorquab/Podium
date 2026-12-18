# Podium

[![check](https://github.com/Investorquab/Podium/actions/workflows/check.yml/badge.svg)](https://github.com/Investorquab/Podium/actions/workflows/check.yml)

**Payout runs for prizes, grants and contributor payments, approved by two of your signers on Stellar and paid to each person's bank or wallet.**

**Live:** https://podium.185-7-81-139.sslip.io · **Try it:** https://podium.185-7-81-139.sslip.io/demo

An organisation keeps its USDC in a Stellar account that needs two of its signers to move money. A payout run lists who gets what. Once two signers sign, the run's own payout account is funded with exactly the approved total. Each person is then paid through their own claim link: to the bank QR they upload, through Gaian, or to a Stellar wallet as a claimable balance.

Built for the Build Your Bridge hackathon, "Stellar Payments with Fystack & Gaian" challenge. It runs on Stellar testnet, and bank payouts use Gaian's sandbox, where the bank deposit is simulated. The site is in English, Vietnamese, Portuguese and Spanish.

![Podium's landing page with a live demo run signed by two of three signers](docs/screenshots/landing.png)

|                      |                                                                                                                                                                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network              | Stellar testnet                                                                                                                                                                                                                                                   |
| Stellar features     | Native multisig (master key off, 2 of 3), SEP-7 signing links, Freighter, a payout account per run with sponsored reserves, claimable balances with a reclaim deadline, time bounds, account merge; Reflector's SEP-40 FX oracle (read only) for the rate receipt |
| Gaian (v2)           | HMAC-signed API: users, KYC with sandbox test data, parse bank QR, quote, order, verify, status, webhook                                                                                                                                                          |
| Demo treasury        | [GCFDFX…4NIV2J](https://stellar.expert/explorer/testnet/account/GCFDFXAULXEBYMSIYHYGUH2RILK3R5YXVIQE4CZ4FOX3TUG7BN4NIV2J) on Stellar Expert                                                                                                                       |
| A funded demo run    | [funding transaction](https://stellar.expert/explorer/testnet/tx/2b6aa2972908eb6a1701eb6ca2426d4c290dd8064fe5823491941390f8d6136f): one payment of the approved 26 USDC from the treasury, signed by two of three                                                 |
| A bank payout        | [1 USDC to Gaian](https://stellar.expert/explorer/testnet/tx/30002f8b83a21c5697a331754a7be34b565ef1f21cc308e22d2d12a8d571e60c) for 20,804 VND to a VietQR, Gaian sandbox order `00777f43-1011-4644-916d-1cc324929141`, status completed                           |
| Judge path, measured | Open the demo 1.9 s, sign to funded 25.6 s, four payouts (three to banks through Gaian) out within 34 s of signing, your own bank QR claim paid within 18 s of submitting it (live site, Stellar testnet and Gaian sandbox, one run on 2026-12-18)                |
| Tests                | 73 unit tests (core 23, Gaian client 15, web 35); 6 web tests and 2 core tests on Stellar testnet; the Gaian sandbox test (KYC, quote, order, Stellar payment, completed) passed on 2026-12-18                                                                    |
| Security             | Internally audited, not by a third party: five findings, all fixed, see [audit.md](audit.md)                                                                                                                                                                      |
| Stack                | Next.js 16, React 19, TypeScript, @stellar/stellar-sdk 17, PGlite or Postgres                                                                                                                                                                                     |

## Contents

- [Why this exists](#why-this-exists)
- [See it on the network](#see-it-on-the-network)
- [Try it in a minute](#try-it-in-a-minute)
- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Security and privacy](#security-and-privacy)
- [Run it locally](#run-it-locally)
- [Deploy](#deploy)
- [Extend it](#extend-it)
- [Repository layout](#repository-layout)
- [Limitations](#limitations)
- [Roadmap: from this MVP to mainnet](#roadmap-from-this-mvp-to-mainnet)
- [Research and references](#research-and-references)
- [Credits and licence](#credits-and-licence)

## Why this exists

Hackathon organisers, grant programmes and teams with contributors abroad pay people in many countries. Winners report waiting a long time for the money. In July 2026 the parent of a young winner in Argentina wrote that awards from a May hackathon "haven't arrived yet" [4]. In August 2022 a DFINITY forum post said that after 40 days "not a single winning team has been awarded their Supernova prize money"; most were paid later that month [5]. In February 2024 a Safe forum post said winners of an October 2023 hackathon "have yet to receive their well-deserved prize money" [6].

Paying the wrong account is a risk too. The FBI's IC3 reported that losses from direct-deposit change requests rose "more than 815 percent" between January 2018 and June 2019 [7]. In Podium each person enters their own payout details through a private link, and no single signer can move the treasury's money.

Stellar's own bulk-payment tool, the Stellar Disbursement Platform, "is a tool built for organizations to make bulk payments to a group of recipients over the Stellar network" [1]. It pays wallets. Podium pays people at their bank, in their own currency, through Gaian. The approvals are on-chain signatures by the organisation's own signers, not a role in a database.

## See it on the network

Every step of one demo run on the live site (run 10, 2026-12-18), as Stellar testnet transactions. Each one is checked as successful on Horizon.

| Step                  | What the transaction does                                                              | Transaction                                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Open the run          | The operator creates the run's own payout account and sponsors its reserves            | [`f78b6b1c…`](https://stellar.expert/explorer/testnet/tx/f78b6b1c30136d93ed36766324be1339da567269b65efd8aba30a1405657ec62) |
| Fund, 2 of 3 signed   | One payment of the approved 26 USDC from the multisig treasury into the payout account | [`2b6aa297…`](https://stellar.expert/explorer/testnet/tx/2b6aa2972908eb6a1701eb6ca2426d4c290dd8064fe5823491941390f8d6136f) |
| Bank payout, Vietnam  | 7.9999613 USDC to Gaian with the order's memo; Gaian paid 201,439 VND to a VietQR      | [`c22de7ae…`](https://stellar.expert/explorer/testnet/tx/c22de7ae0024e6ed194ff70df0a4462e98527d9eb6480ef9ca083d08cc9c9f4e) |
| Bank payout, Brazil   | USDC to Gaian for a Pix QR of 25.00 BRL                                                | [`45056eb1…`](https://stellar.expert/explorer/testnet/tx/45056eb1b5d6e28aa77c22a46c1dda92bf028aa02241c60879fae8a4aa12dacc) |
| Wallet payout         | A claimable balance of 5 USDC for a Stellar wallet, reserve sponsored by the operator  | [`a292b95a…`](https://stellar.expert/explorer/testnet/tx/a292b95a42efa83e4d175f259082409d7aca403bf3123b2a51bc9143a0c77eff) |
| The judge's own claim | 1 USDC to Gaian after the judge confirmed a bank QR on the claim page: 20,804 VND      | [`30002f8b…`](https://stellar.expert/explorer/testnet/tx/30002f8b83a21c5697a331754a7be34b565ef1f21cc308e22d2d12a8d571e60c) |
| Close a run           | Leftover USDC back to the treasury, then the payout account is merged away (run 1)     | [`b601c0c8…`](https://stellar.expert/explorer/testnet/tx/b601c0c85dba7db20218218ccd4d0b791f8852b17063c34cc43a0ec9d54d6dd4) |

## Try it in a minute

1. Open [the live site](https://podium.185-7-81-139.sslip.io) and choose **Open the demo run**. The demo organisation's CEO has already signed a run of five lines.
2. Choose **Sign as approver 2**. The network funds the run's payout account with the exact total, and Podium pays each line. Every transaction links to Stellar Expert.
3. Open **your claim link**, ideally on a phone, and add a bank QR or a Stellar address. Your line is paid the same way.

To run your own treasury, choose **Set up a treasury**. It needs three Stellar public keys (from Freighter, for example) and creates a 2-of-3 account on testnet.

## What it does

|                                                                                                  |                                                                               |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| ![A demo run waiting for the second signature](docs/screenshots/run-awaiting.png)                | ![The same run funded, with four payouts sent](docs/screenshots/run-paid.png) |
| A run waits for the second signature.                                                            | Funded with one payment; each line paid from the run's own account.           |
| ![The claim page on a phone](docs/screenshots/claim-phone.png)                                   | ![The organisation's ledger](docs/screenshots/ledger.png)                     |
| A recipient's claim page on a phone.                                                             | The ledger: who signed, what was paid, with links.                            |
| ![The paid claim page in Vietnamese, with the rate receipt](docs/screenshots/claim-phone-vi.png) |                                                                               |
| The same claim page in Vietnamese once paid: bank, amount in dong and the rate receipt.          |                                                                               |

- **Treasury wizard.** Creates a Stellar account with your signers and threshold, then switches its own key off, so only the signers can move money. Podium checks the rule before anything happens: one person can never move money alone.
- **Payout runs.** A list of names and amounts, with team prizes split exactly. Each run gets a payout account opened for it alone. The signers approve one payment of the exact total, and it expires if they don't sign in time.
- **Signing.** Signers sign in Freighter, or with any wallet that reads SEP-7 links or QR codes. Podium counts each signer once and checks every signature against the ledger.
- **Claim links.** Each person adds their own payout details through a private link: a bank QR (VietQR, Pix and others that Gaian reads), or a Stellar address. Podium shows the bank and the account holder before they confirm.
- **Bank payouts through Gaian.** Podium quotes the payout within the line's USDC budget, places the order, and checks that the transaction Gaian returns pays exactly the order before signing it. Then it follows the order to completion.
- **A rate receipt on every bank payout.** The recipient's page and the run page show what Gaian paid per USDC, fees included. Where Reflector's FX oracle lists the currency (BRL, PHP, ARS, COP, PEN), they also show the market rate at the moment of the quote and the difference: on the live demo, a Pix payout got 5.2182 BRL per USDC against Reflector's 5.7082, or -8.6%. Reflector has no VND price, so Vietnamese payouts say there is no market reference instead of showing an invented one.
- **Four languages.** English, Vietnamese, Portuguese and Spanish, switched next to the testnet badge; the first visit follows the browser's language.
- **Wallet payouts.** A claimable balance that only the recipient can claim until the deadline. After that, the treasury can take it back.
- **Closing a run.** Leftover USDC goes back to the treasury, and the payout account is merged away.

## How it works

```mermaid
sequenceDiagram
  participant A as Organiser
  participant P as Podium server
  participant S1 as Signer 1
  participant S2 as Signer 2
  participant X as Stellar testnet
  participant G as Gaian
  participant R as Recipient
  A->>P: New run (names, amounts)
  P->>X: Open the run's payout account (operator sponsors reserves)
  P-->>R: Private claim link
  R->>P: Bank QR or Stellar address
  P->>G: Parse QR (bank, holder)
  S1->>P: Signs the funding transaction (Freighter or SEP-7)
  S2->>P: Signs it too
  P->>X: Funding: treasury pays the run account the exact total
  P->>G: Quote and order for each bank line
  G-->>P: Transaction to sign
  P->>P: Check it pays exactly the order
  P->>X: Pay Gaian, or create a claimable balance
  G-->>R: Bank deposit (simulated in the sandbox)
```

Why this is safe: the treasury's own key is switched off, so the Stellar network itself requires two signers for every payment out of it. The funding transaction moves the exact approved total, into an account that exists for this run only, and it expires. Its source is the run account, so funding also needs that account's key, which only the server holds; signatures collected for one run can't be replayed anywhere else. Podium signs a Gaian transaction only after checking its destination, memo, amount and source against the order.

## Architecture

```mermaid
flowchart LR
  B[Browser: pages, Freighter, QR reader] --> W[apps/web: Next.js pages and API]
  W --> C[packages/core: Stellar transactions]
  W --> GC[packages/gaian: Gaian client]
  W --> D[(PGlite or Postgres)]
  C --> H[Horizon, Stellar testnet]
  GC --> GA[Gaian API]
```

- `packages/core`: builds and checks every Stellar transaction: the treasury setup, run accounts, funding, claimable balances and closing. It also merges signatures and submits with retries and hash checks. No server code.
- `packages/gaian`: the Gaian v2 client, with request signing, the quote that fits a budget, the order-transaction check and webhook verification, plus a local stand-in for tests.
- `apps/web`: the Next.js app. `src/lib/podium.ts` is the service layer (organisations, runs, approvals, payouts); `src/lib/demo.ts` runs the public demo; `src/lib/db.ts` holds numbered migrations.

## Security and privacy

- **Stored:** organisation names, signers' public keys, runs, recipients' names and payout details (bank name, account holder, a masked account number, or a Stellar address), and transaction hashes.
- **Encrypted:** each run account's secret key and each claim link are stored encrypted (AES-256-GCM) with a key from the server's settings. Only a hash of admin and claim tokens is used for checks.
- **Never stored:** signers' secret keys. Signers sign in their own wallet, and Podium only receives signed transactions.
- Admin actions need the organisation's admin cookie and must come from Podium's own pages. Registering a treasury needs a signature by its own key. Rate limits apply to public endpoints, and the demo has an hourly payout cap.
- [audit.md](audit.md) lists what was attacked, the five findings, their fixes and what was not tested.

## Run it locally

Requirements: Node 22 and pnpm 10.

```bash
pnpm install
```

```bash
cp apps/web/.env.example apps/web/.env.local
```

Fill in `apps/web/.env.local`; each variable is explained in the file. Use testnet keys only. Then:

```bash
pnpm --filter @podium/web build
```

```bash
pnpm --filter @podium/web start
```

Checks (lint, types, unit tests, build):

```bash
pnpm check
```

Tests on Stellar testnet:

```bash
pnpm --filter @podium/core test:live
```

```bash
pnpm --filter @podium/web test:live
```

The Gaian sandbox test needs `GAIAN_API_KEY` and `GAIAN_API_SECRET`:

```bash
pnpm --filter @podium/gaian test:live
```

## Deploy

See [deploy/README.md](deploy/README.md): one Node process with its database on disk, behind nginx or Caddy with HTTPS, run by systemd.

## Extend it

- **Another payout rail.** Add a branch next to `payBank` and `payClaimable` in `apps/web/src/lib/podium.ts`. Record the transaction with `sendTracked` before sending it, so an interrupted payout is settled from the ledger and never paid twice.
- **Another Stellar operation.** Build it in `packages/core`, with a unit test that checks the operations, and a testnet test if it moves money.
- **Mainnet.** Swap `TESTNET` for a mainnet network definition, remove the testnet-only friendbot and DEX top-ups, and have the organisation complete Gaian's real KYC instead of the sandbox data.

## Repository layout

```text
apps/web/            Next.js app: pages, API routes, service layer, tests
  src/lib/podium.ts  organisations, runs, approvals, payouts
  test/security/     regression tests from the audit
packages/core/       Stellar transactions, signatures, submit
packages/gaian/      Gaian v2 client, payout checks, test stand-in
deploy/              systemd unit, nginx site, settings template
docs/screenshots/    images used in this README
audit.md             internal security audit
```

## Limitations

- Stellar testnet only. The demo treasury buys test USDC on the testnet DEX.
- Bank payouts use Gaian's sandbox: the bank deposit is simulated. Everything up to it is real: Gaian's sandbox parses the QR, quotes, places the order and marks it completed, and the USDC payment to Gaian is a real Stellar testnet transaction.
- The organisation's Gaian KYC uses the sandbox's test data, as a payer from Singapore: Gaian does not let Vietnamese nationals pay Vietnamese QRs. A real organisation would complete Gaian's own KYC.
- The server holds each run account's key, so whoever runs the server must be trusted for open runs. The signers fund that account with the approved total only, and it is merged away when the run closes.
- Rate limits and the per-account payment queues are kept in memory, so Podium runs as one server process.
- The pages are translated; error messages that come from the server are still in English.
- A treasury can only be registered with a signature from the key that created it.
- Not audited by a third party. It was internally audited by its developer; see [audit.md](audit.md).

## Roadmap: from this MVP to mainnet

Podium is the first working version (an MVP) of a product we intend to keep building after the hackathon. It runs on Stellar testnet and Gaian's sandbox on purpose: no real money can move while it is being judged and tested. The next steps are plans, not features that exist today.

1. **Listen first.** Collect the judges' and first users' feedback and change the product where it shows we got something wrong.
2. **Make it safe for real money.**
   - A security audit by a third party; today's [audit.md](audit.md) is internal.
   - Postgres with backups instead of PGlite, rate limits shared across servers, monitoring and alerts.
   - Secrets kept in a secrets manager, and the run-account keys in a hardware or MPC key store.
3. **Go to mainnet.**
   - Stellar mainnet and Circle's USDC; remove the testnet-only friendbot and DEX top-ups.
   - Gaian production keys, with each organisation passing Gaian's own KYC (and KYB above the self-serve limit) instead of sandbox test data.
   - A small pilot: one real prize or grant payout with an organiser who pays people in Gaian's markets.
4. **Then grow it.**
   - Grants paid in tranches as milestones are approved, CSV import of payees, and repeat runs for regular contributors.
   - Payout notifications by email or Telegram, and more languages for Gaian's other markets (Filipino, Thai, Indonesian).
   - A custody option for treasuries that already use an MPC wallet such as Fystack, with its approval policies.
   - Every market Gaian opens (today VN, PH, BR, TH, ID, AR, PE, CO).

## Research and references

1. "Stellar Disbursement Platform", Stellar developer docs, read 2026-12-17. https://developers.stellar.org/docs/platforms/stellar-disbursement-platform
2. Gaian v2 API documentation (authentication, payments, KYC, webhooks), read 2026-12-16. https://developer.gaian.network
3. SEP-7, "URI Scheme to facilitate delegated signing", Stellar Ecosystem Proposals, read 2026-12-17. https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md
4. "Vercel Hackathon 05/2026 Awards. They haven't arrived yet", Vercel Community, 7 July 2026, read 2026-12-17. https://community.vercel.com/t/vercel-hackathon-05-2026-awards-they-havent-arrived-yet-mendoza-argentina/45333
5. "40 days since Supernova and DFINITY still has not paid prizes", DFINITY developer forum, 10 August 2022, read 2026-12-17. https://forum.dfinity.org/t/40-days-since-supernova-and-dfinity-still-has-not-paid-prizes-to-any-of-the-winners-edit-resolved-as-of-late-august/14786
6. "Revisiting the prize distribution process of hackathon", Safe community forum, 8 February 2024, read 2026-12-17. https://forum.safe.global/t/revisiting-the-prize-distribution-process-of-hackathon-a-call-for-simplification-and-transparency/4721
7. Public Service Announcement I-091019-PSA, FBI Internet Crime Complaint Center, 10 September 2019, read 2026-12-17. https://www.ic3.gov/PSA/2019/PSA190910

## Credits and licence

- Fonts: IBM Plex Sans and IBM Plex Mono (IBM), and Newsreader (Production Type), all under the SIL Open Font License, self-hosted through Fontsource.
- Libraries: Next.js and React (MIT), @stellar/stellar-sdk and @stellar/freighter-api (Apache-2.0), jsQR (Apache-2.0), qrcode (MIT), PGlite (Apache-2.0 and PostgreSQL licence), postgres (Unlicense), zod (MIT).
- The logo and icons were drawn for Podium.
- Podium is released under the [MIT licence](LICENSE).
