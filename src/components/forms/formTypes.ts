import type {
  Announcement,
  Assignment,
  Attendance,
  Class,
  Event,
  Exam,
  Lesson,
  Prisma,
  Subject,
  Teacher,
  User,
} from "@prisma/client";

export type FormRelatedData = {
  teachers?: { id: string; name: string }[];
  grades?: {
    id: number;
    level: number;
    displayName?: string;
    isActive?: boolean;
  }[];
  classes?: {
    id: number;
    name: string;
    gradeId: number;
    capacity: number;
    _count?: { students: number };
  }[];
  parents?: { id: string; name: string }[];
  subjects?: { id: number; name: string }[];
  lessons?: { id: number; name: string }[];
};

export type SubjectFormData = Prisma.SubjectGetPayload<{
  include: { teachers: { select: { id: true } } };
}>;

export type StudentFormData = Prisma.StudentGetPayload<{
  include: {
    user: { select: { username: true; name: true; email: true } };
    parents: { select: { id: true } };
  };
}>;

export type ParentFormData = Prisma.ParentGetPayload<{
  include: {
    user: { select: { username: true; name: true; email: true } };
  };
}>;

export type TeacherFormData = Pick<
  Teacher,
  "id" | "surname" | "phone" | "address" | "img" | "bloodType" | "sex" | "birthday"
> & {
  user: Pick<User, "username" | "name" | "email">;
  subjects?: Array<Pick<Subject, "id">>;
};

export type ClassFormData = Pick<
  Class,
  "id" | "name" | "capacity" | "gradeId" | "supervisorId"
>;

export type ExamFormData = Pick<
  Exam,
  "id" | "title" | "startTime" | "endTime" | "lessonId"
>;

export type FormRecordData =
  | SubjectFormData
  | StudentFormData
  | ParentFormData
  | TeacherFormData
  | ClassFormData
  | ExamFormData
  | Announcement
  | Assignment
  | Attendance
  | Event
  | Lesson
  | {
      id: number;
      title: string;
      studentName: string;
      studentSurname: string;
      teacherName: string;
      teacherSurname: string;
      score: number;
      className: string;
      startTime: Date;
    };
