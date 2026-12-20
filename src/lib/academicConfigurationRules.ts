export function isAcademicDateRangeValid(
  startDate: string,
  endDate: string
): boolean {
  return startDate < endDate;
}

export function academicSessionOverlaps(
  startDate: string,
  endDate: string,
  existingSessions: ReadonlyArray<{ startDate: string; endDate: string }>
): boolean {
  return existingSessions.some(
    (session) => startDate <= session.endDate && endDate >= session.startDate
  );
}

export function termIsWithinSession(
  startDate: string,
  endDate: string,
  sessionStartDate: string,
  sessionEndDate: string
): boolean {
  return (
    startDate >= sessionStartDate &&
    endDate <= sessionEndDate &&
    isAcademicDateRangeValid(startDate, endDate)
  );
}
