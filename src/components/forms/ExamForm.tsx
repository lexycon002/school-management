
"use client";

import { useState, useTransition, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import InputField from "@/components/InputField";
import {
  createExamSchema,
  updateExamSchema,
} from "@/lib/formValidationSchemas";
import { createExam, updateExam } from "@/lib/actions";
import type { ExamFormData, FormRelatedData } from "./formTypes";

type Props = {
  type: "create" | "update";
  data?: ExamFormData;
  setOpen?: Dispatch<SetStateAction<boolean>>;
  relatedData?: FormRelatedData;
};

const toDateTimeLocal = (value?: string | Date) => {
  if (!value) return "";

  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const schema = z.union([updateExamSchema, createExamSchema]);

const ExamForm = ({ type, data, setOpen, relatedData }: Props) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  const lessons = relatedData?.lessons ?? [];
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...(type === "update" ? { id: data?.id } : {}),
      title: data?.title ?? "",
      startTime: toDateTimeLocal(data?.startTime),
      endTime: toDateTimeLocal(data?.endTime),
      lessonId: data?.lessonId ?? "",
    },
  });

  const onSubmit = (values: z.output<typeof schema>) => {
    setMessage("");

    const payload = {
      ...values,
      startTime: new Date(values.startTime),
      endTime: new Date(values.endTime),
      lessonId: Number(values.lessonId),
    };

    startTransition(async () => {
      const result =
        type === "create"
          ? await createExam(createExamSchema.parse(payload))
          : await updateExam(
              updateExamSchema.parse({ ...payload, id: data?.id }),
            );

      if (result.success) {
        setOpen?.(false);
        router.refresh();
      } else {
        setMessage("Unable to save exam. Please check the details.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      {type === "update" && (
        <input type="hidden" {...register("id")} />
      )}
      <h2 className="text-lg font-semibold">
        {type === "create" ? "Create Exam" : "Update Exam"}
      </h2>

      <InputField
        label="Exam title"
        name="title"
        register={register}
        error={errors.title}
        defaultValue={data?.title}
      />

      <InputField
        label="Start time"
        name="startTime"
        type="datetime-local"
        register={register}
        error={errors.startTime}
      />

      <InputField
        label="End time"
        name="endTime"
        type="datetime-local"
        register={register}
        error={errors.endTime}
      />

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Lesson</label>
        <select {...register("lessonId")} className="rounded-md border p-2 text-sm">
          <option value="">Select lesson</option>
          {lessons.map((lesson) => (
            <option key={lesson.id} value={lesson.id}>
              {lesson.name}
            </option>
          ))}
        </select>
        {errors.lessonId && <p className="text-xs text-red-500">{String(errors.lessonId.message)}</p>}
      </div>

      {message && <p className="text-sm text-red-500">{message}</p>}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-blue-600 p-2 text-white disabled:opacity-50"
      >
        {isPending ? "Saving..." : type === "create" ? "Create Exam" : "Update Exam"}
      </button>
    </form>
  );
};

export default ExamForm;
