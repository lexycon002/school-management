
"use client";

import { useState, useTransition, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "react-toastify";

import InputField from "@/components/InputField";
import {
  createClassSchema,
  updateClassSchema,
} from "@/lib/formValidationSchemas";
import { createClass, updateClass } from "@/lib/actions";
import { toSchoolGradeSelectOptions } from "@/lib/studentRegistrationGrades";
import type { ClassFormData, FormRelatedData } from "./formTypes";

type Props = {
  type: "create" | "update";
  data?: ClassFormData;
  setOpen?: Dispatch<SetStateAction<boolean>>;
  relatedData?: FormRelatedData;
};

const schema = z.union([updateClassSchema, createClassSchema]);

const ClassForm = ({ type, data, setOpen, relatedData }: Props) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  const grades = relatedData?.grades ?? [];
  const gradeOptions = toSchoolGradeSelectOptions(grades);
  const hasActiveGrade = gradeOptions.some(
    (grade) => grade.id !== null && grade.isActive
  );
  const unavailableGrades = gradeOptions.filter(
    (grade) => grade.id === null || !grade.isActive
  );
  const teachers = relatedData?.teachers ?? [];
  const gradeSelectId = `class-grade-${data?.id ?? "new"}`;
  const supervisorSelectId = `class-supervisor-${data?.id ?? "new"}`;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...(type === "update" ? { id: data?.id } : {}),
      name: data?.name ?? "",
      capacity: data?.capacity ?? 1,
      gradeId: data?.gradeId ?? "",
      supervisorId: data?.supervisorId ?? "",
    },
  });

  const onSubmit = (values: z.output<typeof schema>) => {
    setMessage("");

    const payload = {
      ...values,
      supervisorId: values.supervisorId || undefined,
    };

    startTransition(async () => {
      try {
        const result =
          type === "create"
            ? await createClass(createClassSchema.parse(payload))
            : await updateClass(
                updateClassSchema.parse({ ...payload, id: data?.id }),
              );

        if (result.success) {
          toast.success(
            type === "create" ? "Class created successfully." : "Class updated successfully."
          );
          setOpen?.(false);
          router.refresh();
        } else {
          setMessage(result.error ?? "Unable to save class. Please check the details.");
        }
      } catch {
        setMessage("Unable to save class. Please try again.");
      }
    });
  };

  const isCreate = type === "create";

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className={
        isCreate
          ? "grid grid-cols-1 gap-4 md:grid-cols-2"
          : "flex flex-col gap-4"
      }
    >
      {type === "update" && (
        <input type="hidden" {...register("id")} />
      )}
      {isCreate && (
        <div className="md:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900">Create class arm</h2>
          <p className="mt-1 text-sm text-slate-600">
            Add a section such as JSS1A under an active grade.
          </p>
        </div>
      )}

      <div>
        <InputField
          label="Class name"
          name="name"
          register={register}
          error={errors.name}
          defaultValue={data?.name}
        />
      </div>

      <div>
        <InputField
          label="Capacity"
          name="capacity"
          type="number"
          register={register}
          error={errors.capacity}
          inputProps={{ min: 1 }}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={gradeSelectId} className="text-sm font-medium text-slate-700">
          Grade
        </label>
        <select
          id={gradeSelectId}
          {...register("gradeId")}
          disabled={!hasActiveGrade || isPending}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:cursor-not-allowed disabled:bg-slate-100"
        >
          <option value="">Select grade</option>
          {gradeOptions.map((grade) => (
            <option
              key={grade.level}
              value={grade.id ?? ""}
              disabled={grade.id === null || !grade.isActive}
            >
              {grade.label}
              {grade.id === null
                ? " — not configured"
                : !grade.isActive
                  ? " — inactive"
                  : ""}
            </option>
          ))}
        </select>
        {errors.gradeId && (
          <p className="text-xs text-red-600">{String(errors.gradeId.message)}</p>
        )}
        {!hasActiveGrade && (
          <p role="status" className="text-xs text-amber-800">
            Create or activate a grade level before adding class arms.
          </p>
        )}
        {unavailableGrades.length > 0 && (
          <p role="status" className="text-xs text-slate-600">
            Unavailable levels: {unavailableGrades.map((grade) => grade.label).join(", ")}.{" "}
            <Link
              href="/dashboard/list/grades"
              className="font-medium text-sky-700 underline"
            >
              Configure grades
            </Link>
            .
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor={supervisorSelectId}
          className="text-sm font-medium text-slate-700"
        >
          Class supervisor
        </label>
        <select
          id={supervisorSelectId}
          {...register("supervisorId")}
          disabled={isPending}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:cursor-not-allowed disabled:bg-slate-100"
        >
          <option value="">
            {teachers.length === 0 ? "No eligible teachers available" : "No supervisor assigned"}
          </option>
          {teachers.map((teacher) => (
            <option key={teacher.id} value={teacher.id}>
              {teacher.name}
            </option>
          ))}
        </select>
        {errors.supervisorId && (
          <p className="text-xs text-red-600">{String(errors.supervisorId.message)}</p>
        )}
      </div>

      {message && (
        <p role="alert" className={`text-sm text-red-600 ${isCreate ? "md:col-span-2" : ""}`}>
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending || !hasActiveGrade}
        className={`rounded-lg bg-sky-700 px-4 py-2.5 font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50 ${isCreate ? "md:col-span-2" : ""}`}
      >
        {isPending ? "Saving..." : isCreate ? "Create Class" : "Update Class"}
      </button>
    </form>
  );
};

export default ClassForm;
