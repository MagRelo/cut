# Spitshake

The Spitshake protocol spec now lives in its own repo: [MagRelo/spitshake](https://github.com/MagRelo/spitshake). Current version: [`spitshake/0.11`](https://github.com/MagRelo/spitshake/blob/main/spec/0.11.md).

Spitshake is how two parties propose, sign, and settle an agreement. A party can be a person or an agent. The agreement is ten fields. The ticket is how a person reads those fields. The signature is acceptance.

Play The Cut folds the protocol in `@playthecut/agent` (`packages/agent/src/spitshake.ts`): `signTicket`, `verifyTicket`, `signSettlement`, and `verifySettlement` are the calls agents use. The spec text itself is no longer copied here — this file is the pointer.
