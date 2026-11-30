import {
  generateDelegateKey,
  kernelSignTypedData,
  kernelWalletAddress,
  settlementDigest,
  signPayload,
  ticketDigest,
  wrapKernelSignature,
} from "@playthecut/agent";
import { getAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeQuorumApproval } from "./quorumApproval.js";
import {
  readTicketSignature,
  signSessionTicket,
  signSettlement,
  signTicket,
  verifySettlement,
  verifyTicket,
  type SignTicketDeps,
} from "./ticketSignature.js";

const { publicClient } = vi.hoisted(() => ({
  publicClient: {
    getCode: vi.fn(),
    readContract: vi.fn(),
  },
}));

vi.mock("../shared/contractClient.js", () => ({
  getPublicClient: () => publicClient,
}));

const KEY = generateDelegateKey();
const CHAIN_ID = 8453;
const WALLET = getAddress("0x1111111111111111111111111111111111111111");
const OTHER = getAddress("0x2222222222222222222222222222222222222222");
const OWNER = `0x${"ab".repeat(65)}` as Hex;
const MAGIC = "0x1626ba7e" as Hex;

const FIELDS = {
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

function approval(): string {
  return writeQuorumApproval({
    quorumId: "quorum-1",
    publicKey: KEY.publicKey,
    embeddedWalletId: "wallet-1",
    embeddedAddress: WALLET,
  });
}

function deps(partial: Partial<SignTicketDeps> = {}): SignTicketDeps {
  return {
    findDelegate: vi.fn(async () => ({
      userId: "user-1",
      smartWallet: WALLET.toLowerCase(),
      delegateAddress: KEY.publicKey,
      approval: approval(),
    })),
    readDomain: vi.fn(async () => null),
    signTypedData: vi.fn(async () => OWNER),
    ...partial,
  };
}

describe("signTicket", () => {
  beforeEach(() => {
    process.env.PRIVY_APP_ID = "app";
  });

  it("refuses a caller who is not an active delegate", async () => {
    const used = deps();
    const address = await signTicket(
      { chainId: CHAIN_ID, smartWallet: WALLET, signer: OTHER, fields: FIELDS },
      used,
    );
    expect(address).toEqual({ ok: false, status: 403, error: "No active delegate for this signature" });
    expect(used.findDelegate).not.toHaveBeenCalled();

    const missing = deps({ findDelegate: vi.fn(async () => null) });
    const revoked = await signTicket(
      { chainId: CHAIN_ID, smartWallet: WALLET, signer: KEY.publicKey, fields: FIELDS },
      missing,
    );
    expect(revoked).toEqual({ ok: false, status: 403, error: "No active delegate for this signature" });
    expect(missing.signTypedData).not.toHaveBeenCalled();
  });

  it("asks Privy to sign the Kernel wrap, then returns the smart-wallet signature", async () => {
    const used = deps();
    const first = await signTicket(
      { chainId: CHAIN_ID, smartWallet: WALLET, signer: KEY.publicKey, fields: FIELDS },
      used,
    );
    const hash = ticketDigest(FIELDS, CHAIN_ID);
    expect(first).toMatchObject({ ok: true, prepared: true, hash });
    if (!first.ok || !first.prepared) throw new Error("expected a prepared ticket");
    expect(first.authorization.body).toMatchObject({
      method: "eth_signTypedData_v4",
      params: { typed_data: kernelSignTypedData(hash, CHAIN_ID, WALLET) },
    });
    expect(used.signTypedData).not.toHaveBeenCalled();

    const authorizationSignature = signPayload(KEY.privateKey, first.authorization);
    const second = await signTicket(
      {
        chainId: CHAIN_ID,
        smartWallet: WALLET,
        signer: KEY.publicKey,
        fields: FIELDS,
        authorizationSignature,
      },
      used,
    );
    expect(second).toEqual({
      ok: true,
      wallet: WALLET,
      hash,
      signature: wrapKernelSignature(OWNER),
    });
    expect(used.signTypedData).toHaveBeenCalledWith(
      expect.objectContaining({
        embeddedWalletId: "wallet-1",
        authorizationSignature,
        typedData: kernelSignTypedData(hash, CHAIN_ID, WALLET),
      }),
    );
  });

  it("refuses a wallet whose Kernel domain is not this chain", async () => {
    const used = deps({
      readDomain: vi.fn(async () => ({
        name: "Kernel",
        version: "0.3.0",
        chainId: CHAIN_ID,
        verifyingContract: WALLET,
      })),
    });
    const result = await signTicket(
      { chainId: CHAIN_ID, smartWallet: WALLET, signer: KEY.publicKey, fields: FIELDS },
      used,
    );
    expect(result).toEqual({ ok: false, status: 502, error: "This wallet cannot sign a ticket" });
    expect(used.signTypedData).not.toHaveBeenCalled();
  });
});

describe("signSettlement", () => {
  const envelope = "a".repeat(64);

  it("asks Privy to sign the Settlement digest", async () => {
    const used = deps();
    const first = await signSettlement(
      { chainId: CHAIN_ID, smartWallet: WALLET, signer: KEY.publicKey, hash: envelope },
      used,
    );
    const hash = settlementDigest({ hash: envelope }, CHAIN_ID);
    expect(first).toMatchObject({ ok: true, prepared: true, hash });
    expect(hash).not.toBe(ticketDigest(FIELDS, CHAIN_ID));
  });
});

describe("verifySettlement", () => {
  it("checks isValidSignature against the Settlement digest", async () => {
    const envelope = "b".repeat(64);
    const isValidSignature = vi.fn(async () => MAGIC);
    const result = await verifySettlement(
      { chainId: CHAIN_ID, wallet: OTHER, hash: envelope, signature: wrapKernelSignature(OWNER) },
      { isValidSignature },
    );
    expect(result).toEqual({ ok: true, valid: true });
    expect(isValidSignature).toHaveBeenCalledWith(
      OTHER,
      settlementDigest({ hash: envelope }, CHAIN_ID),
      wrapKernelSignature(OWNER),
      CHAIN_ID,
    );
  });
});

describe("verifyTicket", () => {
  it("accepts a signature the smart wallet accepts, without a delegate lookup", async () => {
    const isValidSignature = vi.fn(async () => MAGIC);
    const result = await verifyTicket(
      { chainId: CHAIN_ID, wallet: OTHER, fields: FIELDS, signature: wrapKernelSignature(OWNER) },
      { isValidSignature },
    );
    expect(result).toEqual({ ok: true, valid: true });
    expect(isValidSignature).toHaveBeenCalledWith(OTHER, ticketDigest(FIELDS, CHAIN_ID), wrapKernelSignature(OWNER), CHAIN_ID);
  });

  it("returns invalid when the contract rejects the signature", async () => {
    const result = await verifyTicket(
      { chainId: CHAIN_ID, wallet: OTHER, fields: FIELDS, signature: wrapKernelSignature(OWNER) },
      { isValidSignature: async () => "0xffffffff" },
    );
    expect(result).toEqual({ ok: true, valid: false });
  });
});

describe("signSessionTicket", () => {
  const owner = privateKeyToAccount(generatePrivateKey());
  const wallet = kernelWalletAddress(owner.address, CHAIN_ID);
  const hash = ticketDigest(FIELDS, CHAIN_ID);

  async function ownerSignature(account: ReturnType<typeof privateKeyToAccount> = owner) {
    const typed = kernelSignTypedData(hash, CHAIN_ID, wallet);
    return account.signTypedData({
      domain: typed.domain,
      types: { Kernel: typed.types.Kernel },
      primaryType: "Kernel",
      message: typed.message,
    });
  }

  it("returns the Kernel typed data, then wraps a matching owner signature", async () => {
    const prepared = await signSessionTicket({ chainId: CHAIN_ID, smartWallet: wallet, fields: FIELDS });
    expect(prepared).toEqual({
      ok: true,
      prepared: true,
      hash,
      typedData: kernelSignTypedData(hash, CHAIN_ID, wallet),
    });

    const signed = await ownerSignature();
    const finished = await signSessionTicket({
      chainId: CHAIN_ID,
      smartWallet: wallet,
      fields: FIELDS,
      ownerSignature: signed,
    });
    expect(finished).toEqual({
      ok: true,
      wallet,
      hash,
      signature: wrapKernelSignature(signed),
    });
  });

  it("rejects an owner signature for a different wallet", async () => {
    const signed = await ownerSignature(privateKeyToAccount(generatePrivateKey()));
    expect(
      await signSessionTicket({
        chainId: CHAIN_ID,
        smartWallet: wallet,
        fields: FIELDS,
        ownerSignature: signed,
      }),
    ).toEqual({ ok: false, status: 400, error: "Invalid signature" });
  });
});

describe("readTicketSignature", () => {
  const owner = privateKeyToAccount(generatePrivateKey());
  const wallet = kernelWalletAddress(owner.address, CHAIN_ID);
  const hash = ticketDigest(FIELDS, CHAIN_ID);

  beforeEach(() => {
    publicClient.getCode.mockReset();
    publicClient.readContract.mockReset();
  });

  it("uses the counterfactual owner when the wallet has no code", async () => {
    publicClient.getCode.mockResolvedValue(undefined);
    const typed = kernelSignTypedData(hash, CHAIN_ID, wallet);
    const signed = await owner.signTypedData({
      domain: typed.domain,
      types: { Kernel: typed.types.Kernel },
      primaryType: "Kernel",
      message: typed.message,
    });
    const magic = await readTicketSignature(wallet, hash, wrapKernelSignature(signed), CHAIN_ID);
    expect(magic).toBe(MAGIC);
    expect(publicClient.readContract).not.toHaveBeenCalled();
  });

  it("uses the contract when the wallet has code, including a revert", async () => {
    publicClient.getCode.mockResolvedValue("0x363d3d373d3d3d363d73");
    publicClient.readContract.mockRejectedValue(new Error("execution reverted"));
    const typed = kernelSignTypedData(hash, CHAIN_ID, wallet);
    const signed = await owner.signTypedData({
      domain: typed.domain,
      types: { Kernel: typed.types.Kernel },
      primaryType: "Kernel",
      message: typed.message,
    });
    const magic = await readTicketSignature(wallet, hash, wrapKernelSignature(signed), CHAIN_ID);
    expect(magic).toBe("0xffffffff");
    expect(publicClient.readContract).toHaveBeenCalled();
  });
});
