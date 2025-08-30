import { describe, expect, it, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface UserProfile {
  name: string;
  bio: string | null;
  isExpert: boolean;
  reputation: number;
  verified: boolean;
  registrationTimestamp: number;
}

interface ReputationEntry {
  delta: number;
  reason: string;
  timestamp: number;
}

interface ContractState {
  admin: string;
  users: Map<string, UserProfile>;
  expertCertifications: Map<string, string[]>;
  reputationHistory: Map<string, ReputationEntry[]>;
  events: {event: string, sender: string, blockHeight: number}[];
}

class UserRegistryMock {
  private state: ContractState = {
    admin: "deployer",
    users: new Map(),
    expertCertifications: new Map(),
    reputationHistory: new Map(),
    events: [],
  };

  private MAX_HISTORY_LENGTH = 50;
  private MAX_NAME_LENGTH = 50;
  private MAX_BIO_LENGTH = 200;
  private MAX_CERT_LENGTH = 100;
  private ERR_ALREADY_REGISTERED = 100;
  private ERR_NOT_REGISTERED = 101;
  private ERR_NOT_EXPERT = 102;
  private ERR_UNAUTHORIZED = 103;
  private ERR_INVALID_INPUT = 104;
  private ERR_NOT_ADMIN = 105;
  private ERR_REPUTATION_UNDERFLOW = 106;
  private ERR_MAX_HISTORY_REACHED = 107;

  private currentBlockHeight = 100;

  setAdmin(caller: string, newAdmin: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_ADMIN };
    }
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  isAdmin(account: string): ClarityResponse<boolean> {
    return { ok: true, value: account === this.state.admin };
  }

  register(caller: string, name: string, bio: string | null, isExpert: boolean): ClarityResponse<boolean> {
    if (this.state.users.has(caller)) {
      return { ok: false, value: this.ERR_ALREADY_REGISTERED };
    }
    if (name.length > this.MAX_NAME_LENGTH) {
      return { ok: false, value: this.ERR_INVALID_INPUT };
    }
    if (bio && bio.length > this.MAX_BIO_LENGTH) {
      return { ok: false, value: this.ERR_INVALID_INPUT };
    }
    this.state.users.set(caller, {
      name,
      bio,
      isExpert,
      reputation: 0,
      verified: false,
      registrationTimestamp: this.currentBlockHeight,
    });
    if (isExpert) {
      this.state.expertCertifications.set(caller, []);
    }
    this.state.reputationHistory.set(caller, []);
    return { ok: true, value: true };
  }

  updateProfile(caller: string, name: string | null, bio: string | null): ClarityResponse<boolean> {
    const profile = this.state.users.get(caller);
    if (!profile) {
      return { ok: false, value: this.ERR_NOT_REGISTERED };
    }
    if (name && name.length > this.MAX_NAME_LENGTH) {
      return { ok: false, value: this.ERR_INVALID_INPUT };
    }
    if (bio && bio.length > this.MAX_BIO_LENGTH) {
      return { ok: false, value: this.ERR_INVALID_INPUT };
    }
    this.state.users.set(caller, {
      ...profile,
      name: name ?? profile.name,
      bio: bio ?? profile.bio,
    });
    this.state.events.push({ event: "profile-updated", sender: caller, blockHeight: this.currentBlockHeight });
    return { ok: true, value: true };
  }

  addCertification(caller: string, cert: string): ClarityResponse<boolean> {
    const profile = this.state.users.get(caller);
    if (!profile) {
      return { ok: false, value: this.ERR_NOT_REGISTERED };
    }
    if (!profile.isExpert) {
      return { ok: false, value: this.ERR_NOT_EXPERT };
    }
    if (cert.length > this.MAX_CERT_LENGTH) {
      return { ok: false, value: this.ERR_INVALID_INPUT };
    }
    const certs = this.state.expertCertifications.get(caller) ?? [];
    if (certs.length >= 5) {
      return { ok: false, value: this.ERR_INVALID_INPUT };
    }
    certs.push(cert);
    this.state.expertCertifications.set(caller, certs);
    this.state.events.push({ event: "certification-added", sender: caller, blockHeight: this.currentBlockHeight });
    return { ok: true, value: true };
  }

  verifyUser(caller: string, user: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_ADMIN };
    }
    const profile = this.state.users.get(user);
    if (!profile) {
      return { ok: false, value: this.ERR_NOT_REGISTERED };
    }
    this.state.users.set(user, { ...profile, verified: true });
    this.state.events.push({ event: "user-verified", sender: caller, blockHeight: this.currentBlockHeight });
    return { ok: true, value: true };
  }

  updateReputation(caller: string, user: string, delta: number, reason: string): ClarityResponse<number> {
    const profile = this.state.users.get(user);
    if (!profile) {
      return { ok: false, value: this.ERR_NOT_REGISTERED };
    }
    if (caller !== this.state.admin && caller !== user) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    const history = this.state.reputationHistory.get(user) ?? [];
    if (history.length >= this.MAX_HISTORY_LENGTH) {
      return { ok: false, value: this.ERR_MAX_HISTORY_REACHED };
    }
    if (delta < 0 && profile.reputation < Math.abs(delta)) {
      return { ok: false, value: this.ERR_REPUTATION_UNDERFLOW };
    }
    const newRep = profile.reputation + delta;
    this.state.users.set(user, { ...profile, reputation: newRep });
    history.push({ delta, reason, timestamp: this.currentBlockHeight });
    this.state.reputationHistory.set(user, history);
    this.state.events.push({ event: "reputation-updated", sender: caller, blockHeight: this.currentBlockHeight });
    return { ok: true, value: newRep };
  }

  getProfile(user: string): ClarityResponse<UserProfile | null> {
    return { ok: true, value: this.state.users.get(user) ?? null };
  }

  getCertifications(expert: string): ClarityResponse<string[]> {
    return { ok: true, value: this.state.expertCertifications.get(expert) ?? [] };
  }

  getReputationHistory(user: string): ClarityResponse<ReputationEntry[]> {
    return { ok: true, value: this.state.reputationHistory.get(user) ?? [] };
  }

  getUserCount(): ClarityResponse<number> {
    return { ok: true, value: this.state.users.size };
  }

  banUser(caller: string, user: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_ADMIN };
    }
    const profile = this.state.users.get(user);
    if (!profile) {
      return { ok: false, value: this.ERR_NOT_REGISTERED };
    }
    this.state.users.set(user, { ...profile, reputation: 0, verified: false });
    this.state.events.push({ event: "user-banned", sender: caller, blockHeight: this.currentBlockHeight });
    return { ok: true, value: true };
  }

  isActiveUser(user: string): ClarityResponse<boolean> {
    const profile = this.state.users.get(user);
    if (!profile) {
      return { ok: false, value: this.ERR_NOT_REGISTERED };
    }
    return { ok: true, value: profile.reputation > 0 };
  }

  incrementBlockHeight() {
    this.currentBlockHeight += 1;
  }

  getEvents(): {event: string, sender: string, blockHeight: number}[] {
    return this.state.events;
  }
}

const accounts = {
  deployer: "deployer",
  user1: "user1",
  user2: "user2",
  expert1: "expert1",
};

describe("UserRegistry Contract", () => {
  let contract: UserRegistryMock;

  beforeEach(() => {
    contract = new UserRegistryMock();
  });

  it("should initialize with deployer as admin", () => {
    expect(contract.isAdmin(accounts.deployer)).toEqual({ ok: true, value: true });
    expect(contract.isAdmin(accounts.user1)).toEqual({ ok: true, value: false });
  });

  it("should allow admin to set new admin", () => {
    const result = contract.setAdmin(accounts.deployer, accounts.user1);
    expect(result).toEqual({ ok: true, value: true });
    expect(contract.isAdmin(accounts.user1)).toEqual({ ok: true, value: true });
  });

  it("should prevent non-admin from setting admin", () => {
    const result = contract.setAdmin(accounts.user1, accounts.user2);
    expect(result).toEqual({ ok: false, value: 105 });
  });

  it("should allow registration as user or expert", () => {
    const result = contract.register(accounts.user1, "User One", "Bio here", false);
    expect(result).toEqual({ ok: true, value: true });

    const profile = contract.getProfile(accounts.user1);
    expect(profile).toEqual({
      ok: true,
      value: expect.objectContaining({ name: "User One", bio: "Bio here", isExpert: false, reputation: 0, verified: false }),
    });

    const expertResult = contract.register(accounts.expert1, "Expert One", null, true);
    expect(expertResult).toEqual({ ok: true, value: true });
    expect(contract.getCertifications(accounts.expert1)).toEqual({ ok: true, value: [] });
  });

  it("should prevent duplicate registration", () => {
    contract.register(accounts.user1, "User One", null, false);
    const duplicate = contract.register(accounts.user1, "Duplicate", null, false);
    expect(duplicate).toEqual({ ok: false, value: 100 });
  });

  it("should enforce input length constraints", () => {
    const longName = "a".repeat(51);
    const longBio = "b".repeat(201);
    const result = contract.register(accounts.user1, longName, null, false);
    expect(result).toEqual({ ok: false, value: 104 });

    contract.register(accounts.user1, "User One", null, false);
    const updateResult = contract.updateProfile(accounts.user1, null, longBio);
    expect(updateResult).toEqual({ ok: false, value: 104 });
  });

  it("should allow experts to add certifications", () => {
    contract.register(accounts.expert1, "Expert One", null, true);
    const addCert = contract.addCertification(accounts.expert1, "Certified AI Expert");
    expect(addCert).toEqual({ ok: true, value: true });
    expect(contract.getEvents()).toContainEqual(expect.objectContaining({ event: "certification-added" }));

    const certs = contract.getCertifications(accounts.expert1);
    expect(certs).toEqual({ ok: true, value: ["Certified AI Expert"] });
  });

  it("should prevent non-experts from adding certifications", () => {
    contract.register(accounts.user1, "User One", null, false);
    const addCert = contract.addCertification(accounts.user1, "Invalid Cert");
    expect(addCert).toEqual({ ok: false, value: 102 });
  });

  it("should prevent adding too many certifications", () => {
    contract.register(accounts.expert1, "Expert One", null, true);
    for (let i = 0; i < 5; i++) {
      contract.addCertification(accounts.expert1, `Cert ${i}`);
    }
    const addCert = contract.addCertification(accounts.expert1, "Extra Cert");
    expect(addCert).toEqual({ ok: false, value: 104 });
  });

  it("should allow admin to verify users", () => {
    contract.register(accounts.user1, "User One", null, false);
    const verify = contract.verifyUser(accounts.deployer, accounts.user1);
    expect(verify).toEqual({ ok: true, value: true });
    expect(contract.getEvents()).toContainEqual(expect.objectContaining({ event: "user-verified" }));

    const profile = contract.getProfile(accounts.user1);
    expect(profile.value?.verified).toBe(true);
  });

  it("should prevent non-admin from verifying users", () => {
    contract.register(accounts.user1, "User One", null, false);
    const verify = contract.verifyUser(accounts.user2, accounts.user1);
    expect(verify).toEqual({ ok: false, value: 105 });
  });

  it("should update reputation and track history", () => {
    contract.register(accounts.user1, "User One", null, false);
    const update = contract.updateReputation(accounts.deployer, accounts.user1, 50, "Resolved complaint");
    expect(update).toEqual({ ok: true, value: 50 });
    expect(contract.getEvents()).toContainEqual(expect.objectContaining({ event: "reputation-updated" }));

    const history = contract.getReputationHistory(accounts.user1);
    expect(history).toEqual({
      ok: true,
      value: [{ delta: 50, reason: "Resolved complaint", timestamp: 100 }],
    });

    const profile = contract.getProfile(accounts.user1);
    expect(profile.value?.reputation).toBe(50);
  });

  it("should allow user to update own reputation", () => {
    contract.register(accounts.user1, "User One", null, false);
    const update = contract.updateReputation(accounts.user1, accounts.user1, 20, "Self-reported");
    expect(update).toEqual({ ok: true, value: 20 });
  });

  it("should prevent unauthorized reputation updates", () => {
    contract.register(accounts.user1, "User One", null, false);
    const update = contract.updateReputation(accounts.user2, accounts.user1, 10, "Unauthorized");
    expect(update).toEqual({ ok: false, value: 103 });
  });

  it("should prevent reputation underflow", () => {
    contract.register(accounts.user1, "User One", null, false);
    const update = contract.updateReputation(accounts.deployer, accounts.user1, -10, "Penalty");
    expect(update).toEqual({ ok: false, value: 106 });
  });

  it("should enforce history length limit", () => {
    contract.register(accounts.user1, "User One", null, false);
    for (let i = 0; i < 50; i++) {
      contract.updateReputation(accounts.deployer, accounts.user1, 10, `Update ${i}`);
      contract.incrementBlockHeight();
    }
    const overflow = contract.updateReputation(accounts.deployer, accounts.user1, 10, "Overflow");
    expect(overflow).toEqual({ ok: false, value: 107 });
  });

  it("should allow admin to ban users", () => {
    contract.register(accounts.user1, "User One", null, false);
    contract.updateReputation(accounts.deployer, accounts.user1, 50, "Initial");
    const ban = contract.banUser(accounts.deployer, accounts.user1);
    expect(ban).toEqual({ ok: true, value: true });
    expect(contract.getEvents()).toContainEqual(expect.objectContaining({ event: "user-banned" }));

    const profile = contract.getProfile(accounts.user1);
    expect(profile.value?.reputation).toBe(0);
    expect(profile.value?.verified).toBe(false);
  });

  it("should prevent non-admin from banning users", () => {
    contract.register(accounts.user1, "User One", null, false);
    const ban = contract.banUser(accounts.user2, accounts.user1);
    expect(ban).toEqual({ ok: false, value: 105 });
  });

  it("should count registered users", () => {
    contract.register(accounts.user1, "User One", null, false);
    contract.register(accounts.user2, "User Two", null, false);
    const count = contract.getUserCount();
    expect(count).toEqual({ ok: true, value: 2 });
  });

  it("should check active user status", () => {
    contract.register(accounts.user1, "User One", null, false);
    let active = contract.isActiveUser(accounts.user1);
    expect(active).toEqual({ ok: true, value: false });

    contract.updateReputation(accounts.deployer, accounts.user1, 10, "Active");
    active = contract.isActiveUser(accounts.user1);
    expect(active).toEqual({ ok: true, value: true });
  });
});