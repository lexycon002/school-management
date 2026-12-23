import { ApplicationStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  accountCanAuthenticate,
  buildStudentApplicationWhere,
  getApplicationPageWindow,
} from "./applicationRules";

describe("student application query and account rules", () => {
  it("builds a reviewed-status filter and searches names, contacts, references, and admission numbers", () => {
    const where = buildStudentApplicationWhere({
      status: ApplicationStatus.APPROVED,
      search: "Ada Lovelace",
    });

    expect(where).toMatchObject({
      role: "STUDENT",
      AND: [
        { applicationStatus: "APPROVED" },
        { OR: expect.arrayContaining([{ email: expect.any(Object) }]) },
        {
          OR: expect.arrayContaining([
            {
              student: {
                is: {
                  OR: expect.arrayContaining([
                    { surname: expect.any(Object) },
                    { applicationReference: expect.any(Object) },
                    { admissionNumber: expect.any(Object) },
                  ]),
                },
              },
            },
          ]),
        },
      ],
    });
  });

  it("clamps requested pages to valid server-side result boundaries", () => {
    expect(getApplicationPageWindow(8, 20, 45)).toEqual({
      page: 3,
      totalPages: 3,
      skip: 40,
      take: 20,
    });
    expect(getApplicationPageWindow(0, 20, 0)).toEqual({
      page: 1,
      totalPages: 1,
      skip: 0,
      take: 20,
    });
  });

  it("does not allow pending or rejected accounts to authenticate", () => {
    expect(
      accountCanAuthenticate({
        isActive: true,
        applicationStatus: ApplicationStatus.PENDING,
      })
    ).toBe(false);
    expect(
      accountCanAuthenticate({
        isActive: true,
        applicationStatus: ApplicationStatus.REJECTED,
      })
    ).toBe(false);
    expect(
      accountCanAuthenticate({
        isActive: true,
        applicationStatus: ApplicationStatus.APPROVED,
      })
    ).toBe(true);
  });
});
