
export const ITEM_PER_PAGE = 10;

type RouteAccessMap = {
  [key: string]: string[];
};

export const routeAccessMap: RouteAccessMap = {
  // Role-specific dashboards
  "/admin/activity-centre$": ["admin"],
  "/admin/email-notifications$": ["admin"],
  "/admin(.*)": ["admin"],
  "/student(.*)": ["student"],
  "/teacher(.*)": ["teacher"],
  "/parent(.*)": ["parent"],

  // Students
  "/list/students$": ["admin", "teacher"],
  "/list/students/[0-9a-zA-Z_-]+$": ["admin", "teacher"],
  "/list/students/[0-9a-zA-Z_-]+/edit$": ["admin"],

  // Teachers
  "/list/teachers$": ["admin", "teacher"],
  "/list/teachers/[0-9a-zA-Z_-]+$": ["admin", "teacher"],
  "/list/teachers/[0-9a-zA-Z_-]+/edit$": ["admin"],

  // Parents
  "/list/parents$": ["admin"],
  "/list/parents/[0-9a-zA-Z_-]+$": ["admin"],
  "/list/parents/[0-9a-zA-Z_-]+/edit$": ["admin"],

  // Classes
  "/list/classes(.*)": ["admin", "teacher"],
  "/list/grades(.*)": ["admin"],

  // Subjects
  "/list/subjects(.*)": ["admin", "teacher"],

  // Exams
  "/list/exams$": ["admin", "teacher", "student", "parent"],
  "/list/exams/[0-9a-zA-Z_-]+$": ["admin", "teacher", "student"],
  "/list/exams/[0-9a-zA-Z_-]+/edit$": ["admin", "teacher"],

  // Assignments
  "/list/assignments(.*)": ["admin", "teacher", "student", "parent"],

  // Lessons
  "/list/lessons$": ["admin", "teacher"],
  "/list/lessons/[0-9a-zA-Z_-]+$": ["admin", "teacher"],
  "/list/lessons/[0-9a-zA-Z_-]+/edit$": ["admin", "teacher"],

  // Results
  "/list/results$": ["admin", "teacher", "student", "parent"],
  "/list/results/[0-9a-zA-Z_-]+$": ["admin", "teacher", "student"],

  // Attendance
  "/list/attendance(.*)": ["admin", "teacher", "student", "parent"],

  // Events and announcements
  "/list/events(.*)": ["admin", "teacher", "student", "parent"],
  "/list/announcements(.*)": ["admin", "teacher", "student", "parent"],

  // Messages
  "/list/messages(.*)": ["admin", "teacher", "student", "parent"],
};
