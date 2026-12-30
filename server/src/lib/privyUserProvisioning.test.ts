import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SMART_CHAIN,
  isPrivyTestEmail,
  pickEvmWallet,
  resolveChainId,
  SmartWalletNotReadyError,
  WalletConflictError,
} from "./privyUserProvisioning.js";

const prismaMock = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  userWallet: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("./prisma.js", () => ({
  prisma: prismaMock,
}));

describe("isPrivyTestEmail", () => {
  it("matches Privy dashboard test emails", () => {
    expect(isPrivyTestEmail("test-abcd@privy.io")).toBe(true);
    expect(isPrivyTestEmail("TEST-AB12@PRIVY.IO")).toBe(true);
  });

  it("rejects other emails", () => {
    expect(isPrivyTestEmail("new@example.com")).toBe(false);
    expect(isPrivyTestEmail("tester@privy.io")).toBe(false);
    expect(isPrivyTestEmail("test@privy.io")).toBe(false);
    expect(isPrivyTestEmail(null)).toBe(false);
  });
});

describe("resolveChainId", () => {
  it("defaults to Base Sepolia", () => {
    expect(resolveChainId()).toBe(DEFAULT_SMART_CHAIN);
    expect(resolveChainId(undefined)).toBe(DEFAULT_SMART_CHAIN);
  });

  it("accepts Base and Base Sepolia", () => {
    expect(resolveChainId(8453)).toBe(8453);
    expect(resolveChainId(84532)).toBe(84532);
  });

  it("falls back for unknown chains", () => {
    expect(resolveChainId(1)).toBe(DEFAULT_SMART_CHAIN);
  });
});

describe("pickEvmWallet", () => {
  it("prefers smart wallet over EOA", () => {
    const privyUser = {
      id: "did:privy:1",
      linked_accounts: [
        {
          type: "wallet",
          chain_type: "ethereum",
          address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
        {
          type: "smart_wallet",
          address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        },
      ],
    } as Parameters<typeof pickEvmWallet>[0];

    expect(pickEvmWallet(privyUser, 84532)).toEqual({
      address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      chainId: 84532,
    });
  });

  it("returns null when only the embedded signer is present", () => {
    const privyUser = {
      id: "did:privy:1",
      linked_accounts: [
        {
          type: "wallet",
          chain_type: "ethereum",
          address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      ],
    } as Parameters<typeof pickEvmWallet>[0];

    expect(pickEvmWallet(privyUser, 84532)).toBeNull();
  });
});

describe("resolveSessionUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when the Cut user does not exist", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const { resolveSessionUser } = await import("./privyUserProvisioning.js");

    const result = await resolveSessionUser("did:privy:missing", 84532);
    expect(result).toBeNull();
  });

  it("returns primary wallet from the database", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "user-1", userType: "USER" });
    prismaMock.userWallet.findFirst.mockResolvedValue({
      publicKey: "0xcccccccccccccccccccccccccccccccccccccccc",
    });
    const { resolveSessionUser } = await import("./privyUserProvisioning.js");

    const result = await resolveSessionUser("did:privy:1", 84532);
    expect(result).toEqual({
      userId: "user-1",
      address: "0xcccccccccccccccccccccccccccccccccccccccc",
      chainId: 84532,
      userType: "USER",
    });
  });

  it("throws when wallet is required but missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "user-1", userType: "USER" });
    prismaMock.userWallet.findFirst.mockResolvedValue(null);
    const { resolveSessionUser, WalletNotProvisionedError } =
      await import("./privyUserProvisioning.js");

    await expect(
      resolveSessionUser("did:privy:1", 84532, { requireWallet: true }),
    ).rejects.toBeInstanceOf(WalletNotProvisionedError);
  });

  it("promotes an existing USER with a Privy test email to TEST", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user-1",
      userType: "USER",
      email: "test-abcd@privy.io",
    });
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.userWallet.findFirst.mockResolvedValue({
      publicKey: "0xcccccccccccccccccccccccccccccccccccccccc",
    });
    const { resolveSessionUser } = await import("./privyUserProvisioning.js");

    const result = await resolveSessionUser("did:privy:1", 84532);
    expect(result?.userType).toBe("TEST");
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { id: "user-1", userType: "USER" },
      data: { userType: "TEST" },
    });
  });
});

describe("promotePrivyTestUserType", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not change staff user types", async () => {
    const { promotePrivyTestUserType } = await import("./privyUserProvisioning.js");
    await expect(promotePrivyTestUserType("admin-1", "test-abcd@privy.io", "ADMIN")).resolves.toBe(
      "ADMIN",
    );
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("leaves an AGENT account as AGENT", async () => {
    const { promotePrivyTestUserType } = await import("./privyUserProvisioning.js");
    await expect(promotePrivyTestUserType("agent-1", "agent@example.com", "AGENT")).resolves.toBe(
      "AGENT",
    );
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });
});

describe("syncUserWalletsForPrivyUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.$transaction.mockResolvedValue([]);
  });

  it("throws when a wallet belongs to another user", async () => {
    prismaMock.userWallet.findUnique.mockResolvedValue({
      userId: "other-user",
      chainId: 84532,
      publicKey: "0xdddddddddddddddddddddddddddddddddddddddd",
    });

    const privyUser = {
      id: "did:privy:1",
      linked_accounts: [
        {
          type: "smart_wallet",
          address: "0xdddddddddddddddddddddddddddddddddddddddd",
        },
      ],
    } as Parameters<typeof pickEvmWallet>[0];

    const { syncUserWalletsForPrivyUser } = await import("./privyUserProvisioning.js");

    await expect(syncUserWalletsForPrivyUser("user-1", privyUser, 84532)).rejects.toBeInstanceOf(
      WalletConflictError,
    );
  });

  it("throws when the snapshot has no smart wallet", async () => {
    const { syncUserWalletsForPrivyUser } = await import("./privyUserProvisioning.js");
    const privyUser = {
      id: "did:privy:1",
      linked_accounts: [
        {
          type: "wallet",
          chain_type: "ethereum",
          address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      ],
    } as Parameters<typeof pickEvmWallet>[0];

    await expect(syncUserWalletsForPrivyUser("user-1", privyUser, 84532)).rejects.toBeInstanceOf(
      SmartWalletNotReadyError,
    );
    expect(prismaMock.userWallet.create).not.toHaveBeenCalled();
    expect(prismaMock.userWallet.updateMany).not.toHaveBeenCalled();
  });

  it("stores the embedded signer and promotes the smart wallet", async () => {
    const embedded = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const smart = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    prismaMock.userWallet.findFirst.mockResolvedValue({ ownerAddress: null });
    prismaMock.userWallet.findUnique.mockResolvedValue(null);
    prismaMock.userWallet.create.mockResolvedValue({});

    const { syncUserWalletsForPrivyUser } = await import("./privyUserProvisioning.js");
    await syncUserWalletsForPrivyUser(
      "user-1",
      {
        id: "did:privy:1",
        linked_accounts: [
          { type: "wallet", chain_type: "ethereum", address: embedded },
          { type: "smart_wallet", address: smart },
        ],
      } as Parameters<typeof pickEvmWallet>[0],
      84532,
    );

    expect(prismaMock.userWallet.create).toHaveBeenCalledWith({
      data: { userId: "user-1", chainId: 84532, publicKey: embedded, isPrimary: false },
    });
    expect(prismaMock.userWallet.create).toHaveBeenCalledWith({
      data: { userId: "user-1", chainId: 8453, publicKey: smart, isPrimary: false },
    });
    expect(prismaMock.userWallet.create).toHaveBeenCalledWith({
      data: { userId: "user-1", chainId: 84532, publicKey: smart, isPrimary: false },
    });
    expect(prismaMock.userWallet.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", chainId: 84532, publicKey: smart },
      data: { isPrimary: true },
    });
  });

  it("leaves an owner-keyed primary unchanged", async () => {
    prismaMock.userWallet.findFirst.mockResolvedValue({ ownerAddress: "0xabc" });
    const { syncUserWalletsForPrivyUser } = await import("./privyUserProvisioning.js");

    await syncUserWalletsForPrivyUser(
      "user-1",
      {
        id: "did:privy:1",
        linked_accounts: [
          { type: "smart_wallet", address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
        ],
      } as Parameters<typeof pickEvmWallet>[0],
      84532,
    );

    expect(prismaMock.userWallet.create).not.toHaveBeenCalled();
    expect(prismaMock.userWallet.updateMany).not.toHaveBeenCalled();
  });
});

const INVITER = "0x14c110d971ef58dfeda15767a89aa3b0d9ea857e";
const INVITEE = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const INVITER_CODE = "k7xPm2Qd";
const GROUP_ID = `0x${"11".repeat(32)}`;

function inviterUserRow(overrides?: {
  wallets?: Array<{ publicKey: string; chainId: number; isPrimary: boolean }>;
}) {
  const wallets = overrides?.wallets ?? [{ publicKey: INVITER, chainId: 84532, isPrimary: true }];
  return {
    id: "inviter",
    wallets,
  };
}

describe("tryResolveReferralForNewUser", () => {
  const originalGroupId = process.env.REFERRAL_GROUP_ID;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.REFERRAL_GROUP_ID = GROUP_ID;
  });

  afterEach(() => {
    process.env.REFERRAL_GROUP_ID = originalGroupId;
  });

  it("returns null for a 0x wallet without looking up a user", async () => {
    const { tryResolveReferralForNewUser } = await import("./referralCode.js");
    await expect(tryResolveReferralForNewUser(INVITER, 84532, INVITEE)).resolves.toBeNull();
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it("returns null for an unknown code", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const { tryResolveReferralForNewUser } = await import("./referralCode.js");

    await expect(tryResolveReferralForNewUser(INVITER_CODE, 84532, INVITEE)).resolves.toBeNull();
  });

  it("returns null for self-referral instead of throwing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      inviterUserRow({
        wallets: [{ publicKey: INVITEE, chainId: 84532, isPrimary: true }],
      }),
    );
    const { tryResolveReferralForNewUser } = await import("./referralCode.js");
    await expect(tryResolveReferralForNewUser(INVITER_CODE, 84532, INVITEE)).resolves.toBeNull();
  });

  it("attaches a Cut user found by code without a Privy or on-chain check", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(inviterUserRow());
    const { tryResolveReferralForNewUser } = await import("./referralCode.js");

    await expect(tryResolveReferralForNewUser(INVITER_CODE, 84532, INVITEE)).resolves.toEqual({
      referredByUserId: "inviter",
      groupIdHex: GROUP_ID,
      referrerAddress: INVITER,
    });
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { referralCode: INVITER_CODE } }),
    );
  });

  it("parents under the inviter primary on the signup chain when the inviter has a secondary wallet", async () => {
    const primary = "0xcccccccccccccccccccccccccccccccccccccccc";
    prismaMock.user.findUnique.mockResolvedValueOnce(
      inviterUserRow({
        wallets: [
          { publicKey: INVITER, chainId: 84532, isPrimary: false },
          { publicKey: primary, chainId: 84532, isPrimary: true },
        ],
      }),
    );
    const { tryResolveReferralForNewUser } = await import("./referralCode.js");

    await expect(tryResolveReferralForNewUser(INVITER_CODE, 84532, INVITEE)).resolves.toEqual({
      referredByUserId: "inviter",
      groupIdHex: GROUP_ID,
      referrerAddress: primary,
    });
  });

  it("uses an inviter wallet on the other Base chain when none exists on the signup chain", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(
      inviterUserRow({
        wallets: [{ publicKey: INVITER, chainId: 8453, isPrimary: true }],
      }),
    );
    const { tryResolveReferralForNewUser } = await import("./referralCode.js");

    await expect(tryResolveReferralForNewUser(INVITER_CODE, 84532, INVITEE)).resolves.toEqual({
      referredByUserId: "inviter",
      groupIdHex: GROUP_ID,
      referrerAddress: INVITER,
    });
  });
});

describe("provisionUserFromPrivy referral", () => {
  const originalGroupId = process.env.REFERRAL_GROUP_ID;

  const privyUser = {
    id: "did:privy:new",
    linked_accounts: [
      { type: "smart_wallet", address: INVITEE },
      { type: "email", address: "new@example.com" },
    ],
  } as Parameters<typeof pickEvmWallet>[0];

  function stubNewUserDb() {
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue({ id: "new-user" });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({ id: "new-user" });
    prismaMock.userWallet.findUnique.mockResolvedValue(null);
    prismaMock.userWallet.create.mockResolvedValue({});
    prismaMock.$transaction.mockResolvedValue([]);
    prismaMock.user.findUnique.mockImplementation(
      async (args: { where?: Record<string, unknown> }) => {
        if (args?.where?.referralCode === INVITER_CODE) {
          return inviterUserRow();
        }
        if (args?.where?.referralCode) {
          return null;
        }
        if (args?.where?.privyUserId || args?.where?.id) {
          return { id: "new-user", userType: "USER" };
        }
        return null;
      },
    );
    prismaMock.userWallet.findFirst.mockImplementation(
      async (args: { where?: { isPrimary?: boolean } }) => {
        if (args?.where?.isPrimary) {
          return { publicKey: INVITEE };
        }
        return null;
      },
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.REFERRAL_GROUP_ID = GROUP_ID;
    stubNewUserDb();
  });

  afterEach(() => {
    process.env.REFERRAL_GROUP_ID = originalGroupId;
  });

  it("binds an agent email instead of creating a second user", async () => {
    prismaMock.user.findFirst.mockImplementation(
      async (args: { where?: { userType?: string } }) => {
        if (args?.where?.userType === "AGENT") {
          return { id: "agent-1", email: "new@example.com", userType: "AGENT", privyUserId: null };
        }
        return null;
      },
    );
    prismaMock.user.findUnique.mockImplementation(
      async (args: { where?: Record<string, unknown> }) => {
        if (args?.where?.privyUserId || args?.where?.id) {
          return { id: "agent-1", userType: "AGENT", email: "new@example.com" };
        }
        return null;
      },
    );
    prismaMock.userWallet.findFirst.mockImplementation(
      async (args: { where?: { isPrimary?: boolean } }) => {
        if (args?.where?.isPrimary) {
          return { publicKey: "0x1111111111111111111111111111111111111111", ownerAddress: "0xabc" };
        }
        return null;
      },
    );
    const { provisionUserFromPrivy } = await import("./privyUserProvisioning.js");
    const session = await provisionUserFromPrivy(privyUser, 84532);
    expect(session.userId).toBe("agent-1");
    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "agent-1" },
      data: { privyUserId: "did:privy:new" },
    });
  });

  it("creates the user when the referral code is unknown", async () => {
    prismaMock.user.findUnique.mockImplementation(
      async (args: { where?: Record<string, unknown> }) => {
        if (args?.where?.referralCode) return null;
        if (args?.where?.privyUserId || args?.where?.id) {
          return { id: "new-user", userType: "USER" };
        }
        return null;
      },
    );
    const { provisionUserFromPrivy } = await import("./privyUserProvisioning.js");
    const session = await provisionUserFromPrivy(privyUser, 84532, { referralCode: INVITER_CODE });

    expect(session.userId).toBe("new-user");
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          referredByUserId: null,
          referrerAddress: null,
          referralCode: expect.stringMatching(/^[A-HJ-NP-Za-hj-km-np-z2-9]{8}$/),
          tosAcceptedAt: expect.any(Date),
        }),
      }),
    );
  });

  it("creates the user when the header is a wallet address", async () => {
    const { provisionUserFromPrivy } = await import("./privyUserProvisioning.js");
    await provisionUserFromPrivy(privyUser, 84532, { referralCode: INVITER });
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          referredByUserId: null,
          referrerAddress: null,
        }),
      }),
    );
  });

  it("records referredByUserId when the invite code belongs to a Cut user", async () => {
    const { provisionUserFromPrivy } = await import("./privyUserProvisioning.js");
    await provisionUserFromPrivy(privyUser, 84532, { referralCode: INVITER_CODE });

    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          referredByUserId: "inviter",
          referrerAddress: INVITER,
          referralCode: expect.any(String),
        }),
      }),
    );
  });

  it("does not create a user from an embedded signer alone", async () => {
    const { provisionUserFromPrivy } = await import("./privyUserProvisioning.js");
    const embeddedOnly = {
      id: "did:privy:new",
      linked_accounts: [
        {
          type: "wallet",
          chain_type: "ethereum",
          address: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      ],
    } as typeof privyUser;

    await expect(provisionUserFromPrivy(embeddedOnly, 84532)).rejects.toBeInstanceOf(
      SmartWalletNotReadyError,
    );
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it("creates Privy dashboard test emails as userType TEST", async () => {
    const testPrivyUser = {
      ...privyUser,
      linked_accounts: [
        { type: "smart_wallet", address: INVITEE },
        { type: "email", address: "test-abcd@privy.io" },
      ],
    } as typeof privyUser;

    const { provisionUserFromPrivy } = await import("./privyUserProvisioning.js");
    await provisionUserFromPrivy(testPrivyUser, 84532);

    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: "test-abcd@privy.io",
          userType: "TEST",
          tosAcceptedAt: expect.any(Date),
        }),
      }),
    );
  });
});
