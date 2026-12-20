"use server";

import { UserRole } from "@prisma/client";
import { requireActiveAccount } from "@/lib/authorization";
import {
  parseActivityCentreFilters,
} from "@/lib/activityCentreRules";
import {
  getActivityCentreData,
  getRecentActivities,
} from "@/lib/activityCentreService";

export async function loadActivityCentreAction(input: unknown) {
  await requireActiveAccount([UserRole.ADMIN]);
  const parsed = parseActivityCentreFilters(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Activity filters are invalid.",
    };
  }

  return { success: true as const, data: await getActivityCentreData(parsed.data) };
}

export async function loadRecentActivityAction() {
  await requireActiveAccount([UserRole.ADMIN]);
  return getRecentActivities(6);
}
