import { describe, it, expect } from "vitest";
import { CENSUS_VARIABLES, SMOKE_TEST_VARIABLES, VARIABLE_CATEGORIES } from "./variables.js";

describe("CENSUS_VARIABLES", () => {
  it("has at least 200 variables", () => {
    expect(CENSUS_VARIABLES.length).toBeGreaterThanOrEqual(200);
  });

  it("has no duplicate variable codes", () => {
    const codes = CENSUS_VARIABLES.map((v) => v.code);
    const unique = new Set(codes);
    const duplicates = codes.filter((c, i) => codes.indexOf(c) !== i);
    expect(duplicates).toHaveLength(0);
    expect(unique.size).toBe(codes.length);
  });

  it("covers all 8 required categories", () => {
    const present = new Set(CENSUS_VARIABLES.map((v) => v.category));
    for (const cat of VARIABLE_CATEGORIES) {
      expect(present.has(cat)).toBe(true);
    }
  });

  it("every variable has all required fields non-empty", () => {
    for (const v of CENSUS_VARIABLES) {
      expect(v.code.length).toBeGreaterThan(0);
      expect(v.label.length).toBeGreaterThan(0);
      expect(v.concept.length).toBeGreaterThan(0);
      expect(v.category.length).toBeGreaterThan(0);
      expect(v.group.length).toBeGreaterThan(0);
    }
  });

  it("all codes end in 'E' (estimate, not margin of error)", () => {
    const nonEstimate = CENSUS_VARIABLES.filter((v) => !v.code.endsWith("E"));
    expect(nonEstimate).toHaveLength(0);
  });

  it("all codes match the ACS variable code pattern", () => {
    // e.g. B19013_001E — letter + 5 digits + underscore + 3 digits + E
    const pattern = /^[A-Z]\d{5}_\d{3}E$/;
    const invalid = CENSUS_VARIABLES.filter((v) => !pattern.test(v.code));
    expect(invalid).toHaveLength(0);
  });

  it("all group fields match the prefix of their code", () => {
    const mismatched = CENSUS_VARIABLES.filter((v) => !v.code.startsWith(v.group));
    expect(mismatched).toHaveLength(0);
  });

  it("each category has at least 5 variables", () => {
    for (const cat of VARIABLE_CATEGORIES) {
      const count = CENSUS_VARIABLES.filter((v) => v.category === cat).length;
      expect(count).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("SMOKE_TEST_VARIABLES", () => {
  it("has exactly 8 variables (one per category)", () => {
    expect(SMOKE_TEST_VARIABLES).toHaveLength(8);
  });

  it("covers all 8 categories", () => {
    const present = new Set(SMOKE_TEST_VARIABLES.map((v) => v.category));
    for (const cat of VARIABLE_CATEGORIES) {
      expect(present.has(cat)).toBe(true);
    }
  });

  it("all smoke variables exist in CENSUS_VARIABLES", () => {
    const allCodes = new Set(CENSUS_VARIABLES.map((v) => v.code));
    for (const v of SMOKE_TEST_VARIABLES) {
      expect(allCodes.has(v.code)).toBe(true);
    }
  });
});
