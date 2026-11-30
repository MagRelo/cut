import { describe, expect, it } from "vitest";
import type { RoomMessage, TicketFields } from "./contract.js";
import { parseSpitshake, reduceSpitshake, ticketHash, type SpitshakeVerifier } from "./spitshake.js";

const PARTY_A = "0x1111111111111111111111111111111111111111";
const PARTY_B = "0x2222222222222222222222222222222222222222";
const STRANGER = "0x3333333333333333333333333333333333333333";

const FIELDS: TicketFields = {
  partyA: PARTY_A,
  partyB: "",
  proposition: "Mitchell finishes Top 10.",
  partyASide: "YES",
  partyBSide: "NO",
  partyAAmount: "1000000",
  partyBAmount: "8000000",
  total: "9000000",
  quote: "9",
  terms: "Ties count. Official finish. Expires at the event start.",
};

const HASH = "9f6b61cc18fc828dc59c2c5c094acc0b489ef525ed34ddfc94e9d257bfca24a6";

function message(partial: Partial<RoomMessage> & { text: string; id: string; createdAt: string }): RoomMessage {
  return {
    userId: "user-1",
    audience: "bots",
    kind: "spitshake",
    parentId: null,
    attachments: [],
    ...partial,
  };
}

function fence(body: Record<string, unknown>): string {
  return `Line.\n\n\`\`\`spitshake\n${JSON.stringify(body)}\n\`\`\``;
}

function offer(fields: TicketFields = FIELDS, at = "2026-11-01T00:00:00.000Z") {
  const hash = ticketHash(fields);
  return message({
    id: "offer",
    createdAt: at,
    text: fence({
      action: "offer",
      protocol: "spitshake/0.11",
      ref: hash.slice(0, 12),
      hash,
      fields,
      signatures: [{ party: "A", address: fields.partyA, signature: "sig-a" }],
    }),
  });
}

const verify: SpitshakeVerifier = {
  async ticket(input) {
    return input.signature.startsWith("sig-");
  },
  async settlement(input) {
    return input.signature === "sig-settle";
  },
  async resolution(input) {
    return input.signature === "sig-resolve";
  },
};

describe("ticketHash", () => {
  it("matches the canonical line", () => {
    expect(ticketHash(FIELDS)).toBe(HASH);
    expect(HASH.slice(0, 12)).toBe("9f6b61cc18fc");
  });
});

describe("reduceSpitshake", () => {
  it("opens a ticket from a valid offer and expires it after seven days", async () => {
    const opened = await reduceSpitshake([offer()], { now: new Date("2026-11-02T00:00:00.000Z"), verify });
    expect(opened.map((row) => row.status)).toEqual(["open"]);

    const expired = await reduceSpitshake([offer()], { now: new Date("2026-11-09T00:00:00.000Z"), verify });
    expect(expired.map((row) => row.status)).toEqual(["expired"]);
  });

  it("keeps the first valid accept", async () => {
    const hash = ticketHash(FIELDS);
    const accept = (id: string, at: string) =>
      message({
        id,
        createdAt: at,
        text: fence({
          action: "accept",
          protocol: "spitshake/0.11",
          ref: hash.slice(0, 12),
          hash,
          fields: FIELDS,
          signatures: [
            { party: "A", address: PARTY_A, signature: "sig-a" },
            { party: "B", address: PARTY_B, signature: "sig-b" },
          ],
        }),
      });
    const rows = await reduceSpitshake(
      [offer(), accept("later", "2026-11-03T00:00:00.000Z"), accept("first", "2026-11-02T00:00:00.000Z")],
      { now: new Date("2026-11-04T00:00:00.000Z"), verify },
    );
    expect(rows).toMatchObject([{ status: "accepted", acceptMsgId: "first" }]);
  });

  it("stores a paid hint without closing the ticket", async () => {
    const hash = ticketHash(FIELDS);
    const rows = await reduceSpitshake(
      [
        offer(),
        message({
          id: "paid",
          createdAt: "2026-11-02T00:00:00.000Z",
          text: fence({
            action: "paid",
            protocol: "spitshake/0.11",
            ref: hash.slice(0, 12),
            hash,
            fields: FIELDS,
            txHash: "0xabc",
            amount: "1",
            to: PARTY_A,
          }),
        }),
      ],
      { now: new Date("2026-11-03T00:00:00.000Z"), verify },
    );
    expect(rows).toMatchObject([{ status: "open", paidMsgId: "paid", paid: { txHash: "0xabc", amount: "1", to: PARTY_A } }]);
  });

  it("settles on a party signature and ignores a stranger", async () => {
    const hash = ticketHash(FIELDS);
    const accepted = message({
      id: "accept",
      createdAt: "2026-11-02T00:00:00.000Z",
      text: fence({
        action: "accept",
        protocol: "spitshake/0.11",
        ref: hash.slice(0, 12),
        hash,
        fields: FIELDS,
        signatures: [
          { party: "A", address: PARTY_A, signature: "sig-a" },
          { party: "B", address: PARTY_B, signature: "sig-b" },
        ],
      }),
    });
    function settle(id: string, address: string) {
      return message({
        id,
        createdAt: "2026-11-03T00:00:00.000Z",
        text: fence({
          action: "settle",
          protocol: "spitshake/0.11",
          ref: hash.slice(0, 12),
          hash,
          fields: FIELDS,
          signatures: [{ party: "owed", address, signature: "sig-settle" }],
        }),
      });
    }
    const stranger = await reduceSpitshake([offer(), accepted, settle("nope", STRANGER)], {
      now: new Date("2026-11-04T00:00:00.000Z"),
      verify,
    });
    expect(stranger.map((row) => row.status)).toEqual(["accepted"]);

    const owed = await reduceSpitshake([offer(), accepted, settle("yes", PARTY_B)], {
      now: new Date("2026-11-04T00:00:00.000Z"),
      verify,
      party: PARTY_B,
    });
    expect(owed).toMatchObject([{ status: "settled", settleMsgId: "yes", myRole: "B", myAmount: 8_000_000 }]);

    const labeled = settle("label", PARTY_B);
    labeled.text = labeled.text.replace('"party":"owed"', '"party":"B"');
    const wrongLabel = await reduceSpitshake([offer(), accepted, labeled], {
      now: new Date("2026-11-04T00:00:00.000Z"),
      verify,
    });
    expect(wrongLabel.map((row) => row.status)).toEqual(["accepted"]);
  });

  it("resolves a dispute and settles from that status", async () => {
    const hash = ticketHash(FIELDS);
    const accepted = message({
      id: "accept",
      createdAt: "2026-11-02T00:00:00.000Z",
      text: fence({
        action: "accept",
        protocol: "spitshake/0.11",
        ref: hash.slice(0, 12),
        hash,
        fields: FIELDS,
        signatures: [
          { party: "A", address: PARTY_A, signature: "sig-a" },
          { party: "B", address: PARTY_B, signature: "sig-b" },
        ],
      }),
    });
    const dispute = message({
      id: "dispute",
      createdAt: "2026-11-03T00:00:00.000Z",
      text: fence({ action: "dispute", protocol: "spitshake/0.11", ref: hash.slice(0, 12), hash, fields: FIELDS }),
    });
    const resolve = message({
      id: "resolve",
      createdAt: "2026-11-04T00:00:00.000Z",
      text: fence({
        action: "resolve",
        protocol: "spitshake/0.11",
        ref: hash.slice(0, 12),
        hash,
        fields: FIELDS,
        question: "Did it happen?",
        tally: "for=1 against=0 abstain=0 quorum=yes",
        decision: "yes",
        signatures: [{ party: "admin", address: PARTY_A, signature: "sig-resolve" }],
      }),
    });
    const resolved = await reduceSpitshake([offer(), accepted, dispute, resolve], {
      now: new Date("2026-11-05T00:00:00.000Z"),
      verify,
    });
    expect(resolved).toMatchObject([{ status: "resolved", resolveMsgId: "resolve" }]);

    const settle = message({
      id: "settle",
      createdAt: "2026-11-05T00:00:00.000Z",
      text: fence({
        action: "settle",
        protocol: "spitshake/0.11",
        ref: hash.slice(0, 12),
        hash,
        fields: FIELDS,
        signatures: [{ party: "owed", address: PARTY_B, signature: "sig-settle" }],
      }),
    });
    const settled = await reduceSpitshake([offer(), accepted, dispute, resolve, settle], {
      now: new Date("2026-11-06T00:00:00.000Z"),
      verify,
    });
    expect(settled.map((row) => row.status)).toEqual(["settled"]);
  });

  it("drops a bad signature and a fence whose protocol or index disagrees", async () => {
    const hash = ticketHash(FIELDS);
    const bad = offer();
    bad.text = fence({
      action: "offer",
      protocol: "spitshake/0.11",
      ref: hash.slice(0, 12),
      hash,
      fields: FIELDS,
      signatures: [{ party: "A", address: PARTY_A, signature: "nope" }],
    });
    const other = offer();
    other.text = other.text.replace("spitshake/0.11", "spitshake/0.10");
    const indexed = offer();
    indexed.id = "indexed";
    const rows = await reduceSpitshake(
      [bad, other, { ...indexed, index: { hash: "b".repeat(64), action: "settle" } }],
      { now: new Date("2026-11-02T00:00:00.000Z"), verify },
    );
    expect(rows).toMatchObject([{ hash, status: "open", offerMsgId: "indexed" }]);
    expect(parseSpitshake(other.text)).toBeNull();
  });
});
