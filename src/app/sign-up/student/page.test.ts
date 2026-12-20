import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, gradeFindMany } = vi.hoisted(() => {
  const gradeFindMany = vi.fn();
  return {
    prisma: { grade: { findMany: gradeFindMany } },
    gradeFindMany,
  };
});

vi.mock("@/lib/prisma", () => ({ default: prisma }));

import StudentRegistrationPage from "./page";

describe("Student registration page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("React", React);
  });

  it("uses only active Grade records for the six supported levels", async () => {
    gradeFindMany.mockResolvedValue([
      { id: 21, level: 1 },
      { id: 22, level: 2 },
      { id: 23, level: 3 },
      { id: 24, level: 4 },
      { id: 25, level: 5 },
      { id: 26, level: 6 },
    ]);

    const element = await StudentRegistrationPage();

    expect(gradeFindMany).toHaveBeenCalledWith({
      where: {
        isActive: true,
        level: { in: [1, 2, 3, 4, 5, 6] },
      },
      orderBy: { level: "asc" },
      select: { id: true, level: true },
    });
    expect(element.props.grades).toEqual([
      { id: 21, label: "JSS1" },
      { id: 22, label: "JSS2" },
      { id: 23, label: "JSS3" },
      { id: 24, label: "SS1" },
      { id: 25, label: "SS2" },
      { id: 26, label: "SS3" },
    ]);
  });

  it("does not invent grade IDs when no active Grade records exist", async () => {
    gradeFindMany.mockResolvedValue([]);

    const element = await StudentRegistrationPage();

    expect(element.props.grades).toEqual([]);
  });
});
