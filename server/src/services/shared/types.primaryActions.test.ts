import { describe, expect, it } from "vitest";
import {
  canAddPrimaryPosition,
  canRemovePrimaryPosition,
} from "./types.js";

describe("primary action helpers", () => {
  it("canAddPrimaryPosition matches addPrimaryPosition (OPEN or ACTIVE)", () => {
    expect(canAddPrimaryPosition("OPEN")).toBe(true);
    expect(canAddPrimaryPosition("ACTIVE")).toBe(true);
    expect(canAddPrimaryPosition("CANCELLED")).toBe(false);
  });

  it("canRemovePrimaryPosition matches removePrimaryPosition (OPEN | CANCELLED)", () => {
    expect(canRemovePrimaryPosition("OPEN")).toBe(true);
    expect(canRemovePrimaryPosition("CANCELLED")).toBe(true);
    expect(canRemovePrimaryPosition("ACTIVE")).toBe(false);
    expect(canRemovePrimaryPosition("LOCKED")).toBe(false);
  });
});
