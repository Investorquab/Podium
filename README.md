# Podium

**Payout runs for prizes, grants and contributor payments, approved by two of your signers on Stellar.**

An organisation keeps its USDC in a Stellar account that needs two of its signers to move money. A payout run lists who gets what. Once two signers sign, the run's own payout account is funded with the exact total, and each person is paid from their own claim link: to the bank QR they upload, through Gaian, or to a Stellar wallet as a claimable balance.

Built for the Build Your Bridge hackathon, "Stellar Payments with Fystack & Gaian" challenge. Runs on Stellar testnet; bank payouts use Gaian's sandbox, where the bank deposit is simulated.

## Run it locally

Requirements: Node 22 and pnpm 10.

```bash
pnpm install
```

```bash
cp apps/web/.env.example apps/web/.env.local
```

Fill in `apps/web/.env.local` (each variable is explained in the file; use testnet keys only), then:

```bash
pnpm --filter @podium/web build
```

```bash
pnpm --filter @podium/web start
```

## Checks

```bash
pnpm check
```

runs lint, types, unit tests and the build. Live tests against Stellar testnet:

```bash
pnpm --filter @podium/core test:live
```

```bash
pnpm --filter @podium/web test:live
```

## Limits

- Stellar testnet only.
- Bank payouts go through Gaian's sandbox; no real bank transfer happens.
- The server holds each run's payout key. The signers fund that account with the run's approved total only, and it is merged away when the run closes.
- Not audited by a third party. It was internally audited by its developer; see [audit.md](audit.md) for what was attacked, found and fixed.
