import { z } from "zod";


// ----------------- SUBJECT -----------------
//
export const createSubjectSchema = z.object({
  name: z.string().min(1, "Subject name is required!"),
  teachers: z.array(z.string()), // teacher ids
});

export const updateSubjectSchema = createSubjectSchema.extend({
  id: z.coerce.number().min(1, "Subject ID is required!"),
});

export const deleteSubjectSchema = z.object({
  id: z.coerce.number().min(1, "Subject ID is required!"),
});

export type CreateSubjectSchema = z.infer<typeof createSubjectSchema>;
export type UpdateSubjectSchema = z.infer<typeof updateSubjectSchema>;
export type DeleteSubjectSchema = z.infer<typeof deleteSubjectSchema>;

//
// ----------------- CLASS -----------------
//
export const createClassSchema = z.object({
  name: z.string().trim().min(1, "Class name is required!").max(80),
  capacity: z.coerce.number().int().min(1, "Capacity must be a positive whole number!"),
  gradeId: z.coerce.number().int().min(1, "Grade is required!"),
  supervisorId: z.string().max(64).optional(),
});

export const updateClassSchema = createClassSchema.extend({
  id: z.coerce.number().min(1, "Class ID is required!"),
});

export const deleteClassSchema = z.object({
  id: z.coerce.number().min(1, "Class ID is required!"),
});

export const setClassActiveSchema = z.object({
  id: z.coerce.number().int().min(1, "Class ID is required!"),
  isActive: z.boolean(),
});

export const createGradeSchema = z.object({
  level: z.coerce.number().int().min(1).max(6),
});

export const setGradeActiveSchema = z.object({
  id: z.coerce.number().int().min(1, "Grade ID is required!"),
  isActive: z.boolean(),
});

export type CreateClassSchema = z.infer<typeof createClassSchema>;
export type UpdateClassSchema = z.infer<typeof updateClassSchema>;
export type DeleteClassSchema = z.infer<typeof deleteClassSchema>;
export type SetClassActiveSchema = z.infer<typeof setClassActiveSchema>;
export type CreateGradeSchema = z.infer<typeof createGradeSchema>;
export type SetGradeActiveSchema = z.infer<typeof setGradeActiveSchema>;

//
// ----------------- TEACHER -----------------
//
const baseTeacherSchema = z.object({
  username: z.string()
    .min(3, "Username must be at least 3 characters long!")
    .max(20, "Username must be at most 20 characters long!"),
  name: z.string().min(1, "First name is required!"),
  surname: z.string().min(1, "Last name is required!"),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  address: z.string(),
  img: z.string().optional(),
  bloodType: z.string().min(1, "Blood Type is required!"),
  birthday: z.coerce.date({ message: "Birthday is required!" }),
  sex: z.enum(["MALE", "FEMALE"], { message: "Sex is required!" }),
  subjects: z.array(z.coerce.number()).optional(),
});

// Create → password required
export const createTeacherSchema = baseTeacherSchema.extend({
  password: z.string().min(8, "Password must be at least 8 characters long!"),
});

// Update → password optional
export const updateTeacherSchema = baseTeacherSchema.extend({
  id: z.string().min(1, "Teacher ID is required!"),
  password: z.union([
    z.string().min(8, "Password must be at least 8 characters long!"),
    z.literal(""),
  ]).optional(),
});

// Delete → only id
export const deleteTeacherSchema = z.object({
  id: z.string().min(1, "Teacher ID is required!"),
});

export type CreateTeacherSchema = z.infer<typeof createTeacherSchema>;
export type UpdateTeacherSchema = z.infer<typeof updateTeacherSchema>;
export type DeleteTeacherSchema = z.infer<typeof deleteTeacherSchema>;

//
// ----------------- STUDENT -----------------
//
const baseStudentSchema = z.object({
  admissionNumber: z.string().trim().min(1, "Admission number is required!"),
  username: z.string()
    .min(3, "Username must be at least 3 characters long!")
    .max(20, "Username must be at most 20 characters long!"),
  name: z.string().min(1, "First name is required!"),
  surname: z.string().min(1, "Last name is required!"),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  address: z.string(),
  img: z.string().optional(),
  bloodType: z.string().min(1, "Blood Type is required!"),
  birthday: z.coerce.date({ message: "Birthday is required!" }),
  sex: z.enum(["MALE", "FEMALE"], { message: "Sex is required!" }),
  gradeId: z.coerce.number().min(1, "Grade is required!"),
  classId: z.coerce.number().min(1, "Class is required!"),
  parentIds: z.array(z.string().min(1)).min(1, "Select at least one parent or guardian!"),
});

// Create → password required
export const createStudentSchema = baseStudentSchema.extend({
  password: z.string().min(8, "Password must be at least 8 characters long!"),
});

// Update → password optional
export const updateStudentSchema = baseStudentSchema.extend({
  id: z.string().min(1, "Student ID is required!"),
  password: z.union([
    z.string().min(8, "Password must be at least 8 characters long!"),
    z.literal(""),
  ]).optional(),
});

// Delete → only id
export const deleteStudentSchema = z.object({
  id: z.string().min(1, "Student ID is required!"),
});

export type CreateStudentSchema = z.infer<typeof createStudentSchema>;
export type UpdateStudentSchema = z.infer<typeof updateStudentSchema>;
export type DeleteStudentSchema = z.infer<typeof deleteStudentSchema>;

//
// ----------------- EXAM -----------------
//
export const createExamSchema = z.object({
  title: z.string().min(1, "Title is required!"),
  startTime: z.coerce.date({ message: "Start time is required!" }),
  endTime: z.coerce.date({ message: "End time is required!" }),
  lessonId: z.coerce.number({ message: "Lesson is required!" }),
});

export const updateExamSchema = createExamSchema.extend({
  id: z.coerce.number().min(1, "Exam ID is required!"),
});

export const deleteExamSchema = z.object({
  id: z.coerce.number().min(1, "Exam ID is required!"),
});

export type CreateExamSchema = z.infer<typeof createExamSchema>;
export type UpdateExamSchema = z.infer<typeof updateExamSchema>;
export type DeleteExamSchema = z.infer<typeof deleteExamSchema>;


// ----------------- PARENT -----------------
//
const baseParentSchema = z.object({
  username: z.string()
    .min(3, "Username must be at least 3 characters long!")
    .max(20, "Username must be at most 20 characters long!"),
  name: z.string().min(1, "First name is required!"),
  surname: z.string().min(1, "Last name is required!"),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().min(1, "Phone is required!"),
  address: z.string(),
  img: z.string().optional(),
  bloodType: z.string().min(1, "Blood Type is required!"),
});

// Create → password required
export const createParentSchema = baseParentSchema.extend({
  password: z.string().min(8, "Password must be at least 8 characters long!"),
});

// Update → password optional
export const updateParentSchema = baseParentSchema.extend({
  id: z.string().min(1, "Parent ID is required!"),
  password: z.union([
    z.string().min(8, "Password must be at least 8 characters long!"),
    z.literal("")
  ]).optional(),
});

// Delete → only id
export const deleteParentSchema = z.object({
  id: z.string().min(1, "Parent ID is required!"),
});

export type CreateParentSchema = z.infer<typeof createParentSchema>;
export type UpdateParentSchema = z.infer<typeof updateParentSchema>;
export type DeleteParentSchema = z.infer<typeof deleteParentSchema>;