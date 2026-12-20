"use server";

import { UserRole } from "@prisma/client";
import { requireActiveAccount } from "@/lib/authorization";
import {
  executeStudentPlacementBaselineBatch,
  getStudentPlacementBaselineCandidates,
  getStudentPlacementBaselineManagementData,
  getStudentPlacementBaselineReport,
  getStudentPlacementBaselineSelectors,
  prepareStudentPlacementBaseline,
  revalidateBaselineCandidate,
  searchApprovedBaselineStudents,
  type ApprovedBaselineStudentOption,
  StudentPlacementServiceError,
  type StudentPlacementBaselineCandidatePage,
  type StudentPlacementBaselineManagementData,
  type StudentPlacementBaselineReport,
  type StudentPlacementBaselineSelectors,
} from "@/lib/studentPlacementService";

export type BaselineActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

async function handle<T>(operation: () => Promise<T>): Promise<BaselineActionResult<T>> {
  try {
    return { success: true, data: await operation() };
  } catch (error) {
    if (error instanceof StudentPlacementServiceError) {
      return { success: false, error: error.message };
    }
    throw error;
  }
}

export async function loadBaselineManagementAction(): Promise<
  BaselineActionResult<StudentPlacementBaselineManagementData>
> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(getStudentPlacementBaselineManagementData);
}

export async function loadBaselineSelectorsAction(): Promise<
  BaselineActionResult<StudentPlacementBaselineSelectors>
> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(getStudentPlacementBaselineSelectors);
}

export async function searchApprovedBaselineStudentsAction(
  input: unknown
): Promise<BaselineActionResult<ApprovedBaselineStudentOption[]>> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(() => searchApprovedBaselineStudents(input));
}

export async function loadBaselineReportAction(
  runId: string
): Promise<BaselineActionResult<StudentPlacementBaselineReport>> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(() => getStudentPlacementBaselineReport(runId));
}

export async function loadBaselineCandidatesAction(
  input: unknown
): Promise<BaselineActionResult<StudentPlacementBaselineCandidatePage>> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(() => getStudentPlacementBaselineCandidates(input));
}

export async function prepareBaselineAction(
  input: unknown
): Promise<BaselineActionResult<StudentPlacementBaselineReport>> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(() => prepareStudentPlacementBaseline(input));
}

export async function executeBaselineBatchAction(
  input: unknown
): Promise<BaselineActionResult<StudentPlacementBaselineReport>> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(() => executeStudentPlacementBaselineBatch(input));
}

export async function revalidateBaselineCandidateAction(
  input: unknown
): Promise<BaselineActionResult<StudentPlacementBaselineReport>> {
  await requireActiveAccount([UserRole.ADMIN]);
  return handle(() => revalidateBaselineCandidate(input));
}
