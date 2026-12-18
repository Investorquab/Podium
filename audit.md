# Podium internal security audit

Podium was internally audited by its developer with an AI coding assistant, from an attacker's point of view, not by an independent auditor. We read the code that decides who may act and the code that moves money first. Then we attacked the app with working exploits: tests in the repository, and scripts run against a local production build on Stellar testnet. Five findings came out of it. Each was fixed with a regression test and attacked again after the fix. After the first deploy on 2026-12-17 we repeated the header, rate-limit and admin checks on the live site (see "Live check"). No real money was involved.

|                       |                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Dates                 | 2026-12-16 to 2026-12-17                                                                                                 |
| Commit audited        | `90a1061` (fixes up to `44e4f64`)                                                                                        |
| Target                | the repository; `next start` production build on localhost; Stellar testnet                                              |
| Versions              | Next.js 16.5.2, @stellar/stellar-sdk 17.5.0, Node 22                                                                     |
| Tests after the audit | 50 unit tests (core 23, Gaian client 15, web 12) and 6 web tests on Stellar testnet; 9 of these were added by this audit |

## Summary

| Area                      | What we tried                                                                                                                    | Result                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Leaked secrets            | Scanned the working tree, all 23 commits of history and the built browser bundle; probed `/.env`, `/.git/config` and source maps | Nothing found                   |
| Organisation registration | Registering a treasury someone else set up                                                                                       | **F-1**, fixed                  |
| Admin actions             | Another organisation's admin, forged cookies, cross-site requests                                                                | Held (14 of 14 attacks refused) |
| Approvals                 | Wrong network, changed transaction, garbage input, the same signer twice, forged signature hints, expired approvals              | Held                            |
| Gaian payments            | Changed deposit address, memo, amount or source; an extra operation; a QR asking for more than the budget; a failed order        | Held                            |
| Public demo               | Draining the demo treasury and the operator's XLM                                                                                | **F-2**, fixed                  |
| Rate limits               | Choosing our own key with a forged header; flooding the limiter                                                                  | **F-3**, fixed                  |
| Interrupted payments      | A crash or time limit between sending a transaction and recording it                                                             | **F-4** and **F-5**, fixed      |
| Browser                   | Content-Security-Policy                                                                                                          | Added (L-1)                     |

Five findings: three Medium (F-1, F-2, F-5) and two Low (F-3, F-4). All are fixed and none are open. The worst possible impact was a recipient being paid twice from a run's money after a network failure (F-5). That outcome comes from reading the code path; we did not reproduce it live. No finding let anyone take funds out of a treasury: that always needs the signers' threshold, which the Stellar network enforces.

## Threat model

What Podium promises:

1. Only the treasury's signers together (the threshold) can move treasury money, and the Stellar network checks it, not Podium.
2. Approvers sign one payment for the exact total, and it expires if it is not approved in time.
3. Each run pays from its own account, funded with what was approved; leftovers go back to the treasury.
4. Podium signs a Gaian transaction only if it matches the order exactly: amount, address and memo.
5. Money goes only to the bank account or wallet the recipient confirmed through their own claim link.
6. Admin actions belong to the organisation's admin.
7. Anyone can try the demo: sign as the second approver and watch it pay out.

Attackers assumed: an anonymous visitor, a recipient holding a claim link, another organisation's admin, a wrong or tampered Gaian response, someone reading this public repository, and the network or the server failing at a bad moment.

## Findings

| ID  | Severity | What was wrong, and its impact                                                                                                                                                                                                            | How it was shown                                                                                    | Fix                                                                                                                                                                 | Re-verified                                                                                                                               |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Medium   | Anyone could register a multisig account they read from the ledger as their own organisation. They became its Podium admin (name, runs, approval requests the real signers would see) and blocked the real owner. Funds were not at risk. | Test `test/security/org-squat.live.test.ts`: registration without proof succeeded                   | Registration needs a signature by the treasury's own key over the treasury and the name. The wizard and the demo sign it. `9f9991f`                                 | No proof, a forged proof, a proof for another name and a signer's signature are all refused; the wizard still registers in a real browser |
| F-2 | Medium   | Anyone could sign demo runs without limit. Two cycles from one client took 57 s and spent 52 test USDC and 4 XLM of reserves, so a script could make the demo unusable for judges within minutes.                                         | A drain script on the local build                                                                   | At most 20 demo runs funded per hour, for everyone, one signature at a time; low XLM is refilled from testnet friendbot. `f1250de`                                  | `test/security/demo-drain.test.ts`, `test/refill.live.test.ts`                                                                            |
| F-3 | Low      | The rate limiter keyed clients by the first `X-Forwarded-For` entry, which the client writes, and cleared every count after 5000 keys.                                                                                                    | `test/security/ratelimit.test.ts`                                                                   | Use the address our own proxy adds (nginx in the server setup; Vercel's own headers on Vercel). A full table never drops a client that is over its limit. `e9788a8` | Forged `x-real-ip` and Vercel headers are ignored off Vercel                                                                              |
| F-4 | Low      | If the server stopped after sending a run's funding but before recording it, the run stayed "funding" for good.                                                                                                                           | `test/security/stuck-funding.live.test.ts`                                                          | The run page's refresh resumes it from the ledger; status changes are compare-and-set, so the funding is recorded once. `52c90cf`                                   | Recovers with the original transaction and one ledger entry; a second refresh changes nothing                                             |
| F-5 | Medium   | Payouts were recorded only after sending. A stop left a line "paying" for good. A submit with no answer was marked failed, and retrying a wallet payout sent a new transaction, so a late first one could pay the recipient twice.        | Found by looking for variants of F-4; the double payment is traced in the code, not reproduced live | The transaction, its expiry and the claimable balance are recorded before sending; no answer means "still paying"; the ledger settles each stranded line. `07a3aa9` | Landed payments are recorded once; unsent ones are paid once; an unknown transaction waits until it can no longer land                    |
| L-1 | Info     | No Content-Security-Policy.                                                                                                                                                                                                               | Header check                                                                                        | Only our own scripts, styles, fonts and images; network calls to our server and testnet Horizon and friendbot. `44e4f64`                                            | A browser walk through every screen shows no violations                                                                                   |

We also hardened one place. `submit` now looks up the transaction hash after a `tx_bad_seq` at any attempt. It isn't a finding: Horizon already returns the stored result for a transaction it has ingested, so we could not make it fail.

## What we checked, by area

**Leaks.** We scanned for secrets in every file and every commit, and in the JavaScript sent to browsers. Server keys never reach the browser. `/.env` and `/.git/config` return 404, and no source maps are served.

**Admin actions.** Each organisation has its own admin cookie. Only a hash of the token is stored, and it is compared in constant time. Every admin POST must come from our own origin. Over HTTP we tried creating runs, closing runs and connecting Gaian for another organisation with:

- no cookie;
- another organisation's cookie;
- another organisation's token under the victim's cookie name;
- an empty token;
- no `Origin`, a foreign `Origin` and a look-alike `Origin`.

All were refused, and the same requests with the right cookie succeeded. The demo's signer refuses runs outside the demo organisation.

**Approvals.** Approvals are merged only from signatures over the exact funding transaction. A signature for another network, for a changed transaction, from a non-signer or copying a signer's hint does not count. A signer counts once. Before funding, Podium reads the treasury's signers and threshold from the ledger again. Funding also needs the run account's own key, which only the server holds, so stored approvals cannot be replayed anywhere else.

**Gaian.** Requests are signed with HMAC and webhooks are checked, with a 5 minute replay window. Before signing a Gaian order transaction, Podium checks the deposit address, memo, amount, source and budget, and that it has a single operation. A fixed-amount QR worth more than the recipient's line is refused when the recipient confirms. A failed order is not paid again automatically.

**Claim links.** Claim tokens are random 192-bit values, and only their hash and an encrypted copy are stored. A link can change its own line only, and only before the payout starts.

## Live check

On 2026-12-17, against https://podium.185-7-81-139.sslip.io (Caddy in front of the service), after the audit:

| Check                                                                           | Result                                                                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Security headers on `/`                                                         | Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff` and `Referrer-Policy: no-referrer` are sent |
| `/.env` and `/.git/config`                                                      | 404                                                                                                     |
| Seven registrations with a different forged `X-Forwarded-For` each              | Five answered 400, then 429: a forged address does not dodge the limit                                  |
| Creating a run for the demo organisation, and closing its run, without a cookie | 403 for both                                                                                            |
| A wrong admin link                                                              | Sent to the home page, no cookie set                                                                    |
| Admin cookie                                                                    | `HttpOnly`, `Secure`, `SameSite=Lax`                                                                    |

The check also found a fault that was not a security hole: behind a proxy, `/demo` and admin links redirected to `localhost`. Fixed in `c6e7281`, with tests in `apps/web/test/redirect.test.ts`.

## Not tested, and what we trust

- **The live site was checked, not fully attacked.** "Live check" lists what was repeated there. The other attacks ran on the local build only.
- **Gaian was tested against a local stand-in during the audit.** On 2026-12-17 the sandbox answered our requests with server errors; Gaian later said the key in use was a production key. With a sandbox key, on 2026-12-18, the live sandbox test and the live demo paid bank QRs end to end (orders completed), and the order-transaction check above ran on every real Gaian order before Podium signed it. Two findings from that run were bugs in our test data, not security issues, and are fixed: Gaian refuses Vietnamese nationals paying Vietnamese QRs, and each KYC needs its own passport number.
- **Trusted, not tested:** the Stellar network and Horizon, Gaian, the Freighter wallet and the user's own device. Reflector's FX oracle (read by simulation on mainnet, added 2026-12-18) only feeds the rate shown on the receipt; no payment depends on it, and a stale, missing or slow price shows no reference.
- **Found after the audit, fixed:** two bank payouts from the same run could be sent at once (signing, the run page's refresh and a claim all start payouts), so the network refused one with `tx_bad_seq` (live demo, runs 11 and 12, 2026-12-18). Payments now go out one at a time per account (`4401db4`), checked live by signing a run during 10 to 15 parallel refresh calls and a claim: every payout paid.
- **Rate limits are per server instance.** On a platform that runs several instances, each keeps its own counts.
- **The demo's hourly cap can be used up by one person,** after which judges wait up to an hour to sign (they can still look at earlier runs).
- **Closing a run** records its result after sending, like F-4. A stop there leaves the run "funded" with its account already closed, and closing again fails loudly. No money is at risk, so we left it.
- **A treasury whose setup key was thrown away cannot be registered.** Proving control with the signers' signatures would fix this.

## How to re-run

```bash
pnpm check
```

```bash
pnpm --filter @podium/web exec vitest run test/security
```

```bash
pnpm --filter @podium/web test:live
```

The live tests use Stellar testnet and friendbot, and need network access.
