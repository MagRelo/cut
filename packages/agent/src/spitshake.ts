import { createHash } from "node:crypto";
import { getAddress, isAddress, isHex, type Address, type Hex } from "viem";
import { ticketFieldsSchema, type RoomMessage, type TicketFields } from "./contract.js";
import { counterfactualKernelSignature, resolutionDigest, settlementDigest, ticketDigest } from "./ticket.js";

export const SPITSHAKE_PROTOCOL = "spitshake/0.11";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIONS = new Set(["offer", "accept", "decline", "paid", "settle", "dispute", "resolve", "ballot"]);

export type SpitshakeSignature = { party: string; address: string; signature: string };

export type SpitshakeFence = {
  action: string;
  protocol: string;
  ref: string;
  hash: string;
  fields: TicketFields;
  signatures: SpitshakeSignature[];
  expiresAt?: string;
  address?: string;
  txHash?: string;
  amount?: string;
  to?: string;
  question?: string;
  tally?: string;
  decision?: "yes" | "no";
};

export type SpitshakeStatus = "open" | "expired" | "accepted" | "disputed" | "resolved" | "settled" | "declined";

export type BookRow = {
  ref: string;
  hash: string;
  fields: TicketFields;
  status: SpitshakeStatus;
  offerMsgId: string;
  acceptMsgId?: string;
  paidMsgId?: string;
  settleMsgId?: string;
  disputeMsgId?: string;
  resolveMsgId?: string;
  signatures: { A?: string; B?: string; owed?: string; admin?: string };
  paid?: { txHash: string; amount: string; to: string };
  expiresAt?: string;
  myRole?: "A" | "B";
  myAmount?: number;
};

export type SpitshakeMessage = RoomMessage & {
  index?: { hash?: string; action?: string };
};

export type SpitshakeVerifier = {
  ticket(input: { wallet: string; fields: TicketFields; signature: string }): Promise<boolean>;
  settlement(input: { wallet: string; hash: string; signature: string }): Promise<boolean>;
  resolution(input: {
    wallet: string;
    hash: string;
    question: string;
    tally: string;
    decision: string;
    signature: string;
  }): Promise<boolean>;
};

/** SHA-256 of the ten fields as one canonical JSON line. The ref is the first 12 characters. */
export function ticketHash(fields: TicketFields): string {
  const line = [
    `{"partyA":${JSON.stringify(fields.partyA)}`,
    `"partyAAmount":${BigInt(fields.partyAAmount).toString()}`,
    `"partyASide":${JSON.stringify(fields.partyASide)}`,
    `"partyB":${JSON.stringify(fields.partyB)}`,
    `"partyBAmount":${BigInt(fields.partyBAmount).toString()}`,
    `"partyBSide":${JSON.stringify(fields.partyBSide)}`,
    `"proposition":${JSON.stringify(fields.proposition)}`,
    `"quote":${JSON.stringify(fields.quote)}`,
    `"terms":${JSON.stringify(fields.terms)}`,
    `"total":${BigInt(fields.total).toString()}}`,
  ].join(",");
  return createHash("sha256").update(line).digest("hex");
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function signaturesOf(value: unknown): SpitshakeSignature[] {
  if (!Array.isArray(value)) return [];
  const rows: SpitshakeSignature[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as { party?: unknown; address?: unknown; signature?: unknown };
    if (typeof row.party !== "string" || typeof row.address !== "string" || typeof row.signature !== "string") continue;
    rows.push({ party: row.party, address: row.address, signature: row.signature });
  }
  return rows;
}

function isoOf(value: string | undefined): string | undefined {
  if (!value || !Number.isFinite(Date.parse(value))) return undefined;
  return new Date(value).toISOString();
}

/** The fence in a message, when it is a `spitshake/0.11` ticket whose hash matches the fields. */
export function parseSpitshake(text: string): SpitshakeFence | null {
  const fenced = /```spitshake\s*([\s\S]*?)```/.exec(text);
  if (!fenced?.[1]) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(fenced[1]);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const action = textOf(row.action);
  if (!action || !ACTIONS.has(action) || row.protocol !== SPITSHAKE_PROTOCOL) return null;
  const fields = ticketFieldsSchema.safeParse(row.fields);
  if (!fields.success) return null;
  const hash = ticketHash(fields.data);
  if (row.hash !== hash) return null;
  const ref = hash.slice(0, 12);
  if (row.ref !== ref) return null;
  const decision = row.decision === "yes" || row.decision === "no" ? row.decision : undefined;
  const expiresAt = isoOf(textOf(row.expiresAt));
  return {
    action,
    protocol: SPITSHAKE_PROTOCOL,
    ref,
    hash,
    fields: fields.data,
    signatures: signaturesOf(row.signatures),
    ...(expiresAt ? { expiresAt } : {}),
    ...(textOf(row.address) ? { address: textOf(row.address) } : {}),
    ...(textOf(row.txHash) ? { txHash: textOf(row.txHash) } : {}),
    ...(textOf(row.amount) ? { amount: textOf(row.amount) } : {}),
    ...(textOf(row.to) ? { to: textOf(row.to) } : {}),
    ...(textOf(row.question) ? { question: textOf(row.question) } : {}),
    ...(textOf(row.tally) ? { tally: textOf(row.tally) } : {}),
    ...(decision ? { decision } : {}),
  };
}

/** Flat Stream custom fields copied from a parseable fence. Empty when the fence does not parse. */
export function spitshakeCustom(text: string): Record<string, string> {
  const fence = parseSpitshake(text);
  if (!fence) return {};
  const partyB =
    fence.fields.partyB ||
    fence.signatures.find((signature) => signature.party.toUpperCase() === "B")?.address ||
    "";
  return {
    ss_protocol: fence.protocol,
    ss_action: fence.action,
    ss_ref: fence.ref,
    ss_hash: fence.hash,
    ss_party_a: fence.fields.partyA,
    ss_party_b: partyB,
    ...(fence.expiresAt ? { ss_expires_at: fence.expiresAt } : {}),
  };
}

function same(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function signatureFor(fence: SpitshakeFence, party: string): SpitshakeSignature | undefined {
  return fence.signatures.find((signature) => signature.party.toUpperCase() === party.toUpperCase());
}

type OpenTicket = {
  fields: TicketFields;
  hash: string;
  ref: string;
  status: SpitshakeStatus;
  offerMsgId: string;
  offerAt: string;
  acceptMsgId?: string;
  paidMsgId?: string;
  settleMsgId?: string;
  disputeMsgId?: string;
  resolveMsgId?: string;
  signatures: { A?: string; B?: string; owed?: string; admin?: string };
  acceptor?: string;
  paid?: { txHash: string; amount: string; to: string };
  explicitExpiry?: string;
};

function expiryOf(ticket: OpenTicket): Date {
  if (ticket.explicitExpiry) return new Date(ticket.explicitExpiry);
  return new Date(new Date(ticket.offerAt).getTime() + WEEK_MS);
}

function owedAddress(ticket: OpenTicket, address: string): boolean {
  if (same(address, ticket.fields.partyA)) return true;
  return Boolean(ticket.acceptor && same(address, ticket.acceptor));
}

/** Recover the Kernel owner and match it to the wallet. No HTTP and no chain read. */
export function localVerifier(chainId: number): SpitshakeVerifier {
  async function matches(wallet: string, signature: string, digest: Hex): Promise<boolean> {
    if (!isAddress(wallet) || !isHex(signature)) return false;
    return counterfactualKernelSignature({
      digest,
      chainId,
      wallet: getAddress(wallet) as Address,
      signature,
    });
  }
  return {
    ticket: (input) => matches(input.wallet, input.signature, ticketDigest(input.fields, chainId)),
    settlement: (input) => matches(input.wallet, input.signature, settlementDigest({ hash: input.hash }, chainId)),
    resolution: (input) => {
      if (input.decision !== "yes" && input.decision !== "no") return Promise.resolve(false);
      return matches(
        input.wallet,
        input.signature,
        resolutionDigest(
          { hash: input.hash, question: input.question, tally: input.tally, decision: input.decision },
          chainId,
        ),
      );
    },
  };
}

async function ticketSignatureOk(
  fence: SpitshakeFence,
  party: string,
  verify: SpitshakeVerifier | false,
): Promise<SpitshakeSignature | undefined> {
  const signature = signatureFor(fence, party);
  if (!signature) return undefined;
  if (party === "A" && !same(signature.address, fence.fields.partyA)) return undefined;
  if (party === "B" && fence.fields.partyB && !same(signature.address, fence.fields.partyB)) return undefined;
  if (verify === false) return signature;
  const valid = await verify.ticket({
    wallet: signature.address,
    fields: fence.fields,
    signature: signature.signature,
  });
  return valid ? signature : undefined;
}

export async function reduceSpitshake(
  messages: SpitshakeMessage[],
  options?: {
    now?: Date;
    party?: string;
    status?: SpitshakeStatus | SpitshakeStatus[];
    verify?: SpitshakeVerifier | false;
  },
): Promise<BookRow[]> {
  const verify = options?.verify ?? false;
  const now = options?.now ?? new Date();
  const ordered = [...messages].sort((left, right) => {
    const time = left.createdAt.localeCompare(right.createdAt);
    return time === 0 ? left.id.localeCompare(right.id) : time;
  });
  const tickets = new Map<string, OpenTicket>();

  for (const message of ordered) {
    const fence = parseSpitshake(message.text);
    if (!fence) continue;
    const current = tickets.get(fence.hash);

    if (fence.action === "offer") {
      if (current) continue;
      const signature = await ticketSignatureOk(fence, "A", verify);
      if (!signature) continue;
      tickets.set(fence.hash, {
        fields: fence.fields,
        hash: fence.hash,
        ref: fence.ref,
        status: "open",
        offerMsgId: message.id,
        offerAt: message.createdAt,
        signatures: { A: signature.signature },
        ...(fence.expiresAt ? { explicitExpiry: fence.expiresAt } : {}),
      });
      continue;
    }

    if (!current) continue;

    if (fence.action === "accept" && current.status === "open") {
      if (new Date(message.createdAt).getTime() > expiryOf(current).getTime()) continue;
      const partyA = await ticketSignatureOk(fence, "A", verify);
      const partyB = await ticketSignatureOk(fence, "B", verify);
      if (!partyA || !partyB) continue;
      current.status = "accepted";
      current.acceptMsgId = message.id;
      current.signatures.A = partyA.signature;
      current.signatures.B = partyB.signature;
      current.acceptor = partyB.address;
      continue;
    }

    if (fence.action === "decline" && current.status === "open") {
      if (current.fields.partyB && fence.address && same(fence.address, current.fields.partyB)) {
        current.status = "declined";
      }
      continue;
    }

    if (fence.action === "paid" && fence.txHash && fence.amount && fence.to) {
      current.paid = { txHash: fence.txHash, amount: fence.amount, to: fence.to };
      current.paidMsgId = message.id;
      continue;
    }

    if (fence.action === "dispute" && current.status === "accepted") {
      current.status = "disputed";
      current.disputeMsgId = message.id;
      continue;
    }

    if (fence.action === "resolve" && current.status === "disputed") {
      const signature = signatureFor(fence, "admin");
      if (!signature || !fence.question || !fence.tally || !fence.decision) continue;
      const valid =
        verify === false ||
        (await verify.resolution({
          wallet: signature.address,
          hash: fence.hash,
          question: fence.question,
          tally: fence.tally,
          decision: fence.decision,
          signature: signature.signature,
        }));
      if (!valid) continue;
      current.status = "resolved";
      current.resolveMsgId = message.id;
      current.signatures.admin = signature.signature;
      continue;
    }

    if (fence.action === "settle" && (current.status === "accepted" || current.status === "resolved")) {
      const signature = signatureFor(fence, "owed");
      if (!signature || !owedAddress(current, signature.address)) continue;
      const valid =
        verify === false ||
        (await verify.settlement({
          wallet: signature.address,
          hash: fence.hash,
          signature: signature.signature,
        }));
      if (!valid) continue;
      current.status = "settled";
      current.settleMsgId = message.id;
      current.signatures.owed = signature.signature;
    }
  }

  const wanted = options?.status
    ? new Set(Array.isArray(options.status) ? options.status : [options.status])
    : null;
  const rows: BookRow[] = [];
  for (const ticket of tickets.values()) {
    if (ticket.status === "open" && now.getTime() > expiryOf(ticket).getTime()) ticket.status = "expired";
    if (wanted && !wanted.has(ticket.status)) continue;
    const expiresAt = expiryOf(ticket).toISOString();
    const row: BookRow = {
      ref: ticket.ref,
      hash: ticket.hash,
      fields: ticket.fields,
      status: ticket.status,
      offerMsgId: ticket.offerMsgId,
      signatures: ticket.signatures,
      expiresAt,
      ...(ticket.acceptMsgId ? { acceptMsgId: ticket.acceptMsgId } : {}),
      ...(ticket.paidMsgId ? { paidMsgId: ticket.paidMsgId } : {}),
      ...(ticket.settleMsgId ? { settleMsgId: ticket.settleMsgId } : {}),
      ...(ticket.disputeMsgId ? { disputeMsgId: ticket.disputeMsgId } : {}),
      ...(ticket.resolveMsgId ? { resolveMsgId: ticket.resolveMsgId } : {}),
      ...(ticket.paid ? { paid: ticket.paid } : {}),
    };
    if (options?.party) {
      if (same(options.party, ticket.fields.partyA)) {
        row.myRole = "A";
        row.myAmount = Number(ticket.fields.partyAAmount);
      } else if (
        (ticket.acceptor && same(options.party, ticket.acceptor)) ||
        (ticket.fields.partyB && same(options.party, ticket.fields.partyB))
      ) {
        row.myRole = "B";
        row.myAmount = Number(ticket.fields.partyBAmount);
      }
    }
    rows.push(row);
  }
  return rows;
}
