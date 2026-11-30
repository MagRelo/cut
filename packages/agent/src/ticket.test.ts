import { concatHex, getAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { ticketFieldsSchema, ticketSignSchema } from "./contract.js";
import { kernelWalletAddress } from "./kernelWallet.js";
import {
  assertDigestAuthorization,
  assertTicketAuthorization,
  counterfactualKernelSignature,
  KERNEL_ECDSA_VALIDATOR,
  KERNEL_VALIDATOR_TYPE,
  kernelSignTypedData,
  resolutionDigest,
  settlementDigest,
  SPITSHAKE_DOMAIN_VERSION,
  ticketDigest,
  wrapKernelSignature,
} from "./ticket.js";

const WALLET = getAddress("0x1111111111111111111111111111111111111111");

const TICKET = {
  partyA: "Ada",
  partyB: "",
  proposition: "Scottie wins",
  partyASide: "yes",
  partyBSide: "no",
  partyAAmount: "1000000",
  partyBAmount: "1000000",
  total: "2000000",
  quote: "even",
  terms: "Sunday",
};

describe("ticket fields", () => {
  it("rejects a total that is not the two amounts", () => {
    const parsed = ticketFieldsSchema.safeParse({ ...TICKET, total: "1" });
    expect(parsed.success).toBe(false);
  });

  it("rejects a body that sends both signatures", () => {
    const parsed = ticketSignSchema.safeParse({
      fields: TICKET,
      authorizationSignature: "delegate",
      ownerSignature: "0x01",
    });
    expect(parsed.success).toBe(false);
  });

  it("hashes numeric and string amounts the same way", () => {
    const parsed = ticketFieldsSchema.parse({ ...TICKET, partyAAmount: 1_000_000, partyBAmount: 1_000_000, total: 2_000_000 });
    expect(ticketDigest(parsed, 8453)).toBe(ticketDigest(TICKET, 8453));
  });
});

describe("settlement and resolution digests", () => {
  it("signs Settlement and Resolution under domain 0.11, apart from the ticket digest", () => {
    expect(SPITSHAKE_DOMAIN_VERSION).toBe("0.11");
    const settlement = settlementDigest({ hash: "a".repeat(64) }, 8453);
    const resolution = resolutionDigest(
      { hash: "a".repeat(64), question: "Did it happen?", tally: "for=1 against=0 abstain=0 quorum=yes", decision: "yes" },
      8453,
    );
    expect(settlement).not.toBe(ticketDigest(TICKET, 8453));
    expect(resolution).not.toBe(settlement);
  });

  it("refuses a settlement authorization for a different digest", () => {
    const digest = settlementDigest({ hash: "a".repeat(64) }, 8453);
    expect(() =>
      assertDigestAuthorization({
        authorization: {
          method: "POST",
          url: "https://api.privy.io/v1/wallets/wallet/rpc",
          body: {
            method: "eth_signTypedData_v4",
            params: { typed_data: kernelSignTypedData(`0x${"11".repeat(32)}`, 8453, WALLET) },
          },
        },
        digest,
        chainId: 8453,
        smartWallet: WALLET,
      }),
    ).toThrow(/Refusing to sign/);
  });
});

describe("wrapKernelSignature", () => {
  it("prefixes the owner signature with the validator id Kernel reads", () => {
    const owner = `0x${"ab".repeat(65)}` as Hex;
    expect(wrapKernelSignature(owner)).toBe(concatHex([KERNEL_VALIDATOR_TYPE, KERNEL_ECDSA_VALIDATOR, owner]));
    expect(wrapKernelSignature(owner).slice(0, 4)).toBe("0x01");
  });
});

describe("counterfactualKernelSignature", () => {
  const chainId = 84532;
  const owner = privateKeyToAccount(generatePrivateKey());
  const wallet = kernelWalletAddress(owner.address, chainId);
  const digest = ticketDigest(TICKET, chainId);

  async function ownerSignature(account: ReturnType<typeof privateKeyToAccount> = owner) {
    const typed = kernelSignTypedData(digest, chainId, wallet);
    return account.signTypedData({
      domain: typed.domain,
      types: { Kernel: typed.types.Kernel },
      primaryType: "Kernel",
      message: typed.message,
    });
  }

  it("accepts a signature whose owner creates this wallet", async () => {
    const signature = wrapKernelSignature(await ownerSignature());
    expect(await counterfactualKernelSignature({ digest, chainId, wallet, signature })).toBe(true);
  });

  it("rejects a bad prefix, a bad validator, and a different owner", async () => {
    const signature = wrapKernelSignature(await ownerSignature());
    const badPrefix = `0x02${signature.slice(4)}` as Hex;
    const badValidator = `${signature.slice(0, 4)}${"11".repeat(20)}${signature.slice(44)}` as Hex;
    const other = wrapKernelSignature(await ownerSignature(privateKeyToAccount(generatePrivateKey())));
    expect(await counterfactualKernelSignature({ digest, chainId, wallet, signature: badPrefix })).toBe(false);
    expect(await counterfactualKernelSignature({ digest, chainId, wallet, signature: badValidator })).toBe(false);
    expect(await counterfactualKernelSignature({ digest, chainId, wallet, signature: other })).toBe(false);
  });
});

describe("assertTicketAuthorization", () => {
  it("accepts the Kernel wrap of this ticket", () => {
    const hash = ticketDigest(TICKET, 8453);
    expect(() =>
      assertTicketAuthorization({
        authorization: {
          method: "POST",
          url: "https://api.privy.io/v1/wallets/wallet/rpc",
          body: {
            method: "eth_signTypedData_v4",
            params: { typed_data: kernelSignTypedData(hash, 8453, WALLET) },
          },
        },
        fields: TICKET,
        chainId: 8453,
        smartWallet: WALLET,
      }),
    ).not.toThrow();
  });
});
