"use client";

import { useState, useTransition, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import InputField from "@/components/InputField";
import {
  createSubjectSchema,
  updateSubjectSchema,
} from "@/lib/formValidationSchemas";

import { createSubject, updateSubject } from "@/lib/actions";
import type { FormRelatedData, SubjectFormData } from "./formTypes";

type Props = {
  type: "create" | "update";
  data?: SubjectFormData;
  setOpen?: Dispatch<SetStateAction<boolean>>;
  relatedData?: FormRelatedData;
};

const schema = z.union([updateSubjectSchema, createSubjectSchema]);

const SubjectForm = ({ type, data, setOpen, relatedData }: Props) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  const teachers = relatedData?.teachers ?? [];
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...(type === "update" ? { id: data?.id } : {}),
      name: data?.name ?? "",
      teachers: data?.teachers.map((teacher) => teacher.id) ?? [],
    },
  });

  const onSubmit = (values: z.output<typeof schema>) => {
    setMessage("");

    startTransition(async () => {
      const result =
        type === "create"
          ? await createSubject(createSubjectSchema.parse(values))
          : await updateSubject(
              updateSubjectSchema.parse({ ...values, id: data?.id }),
            );

      if (result.success) {
        setOpen?.(false);
        router.refresh();
      } else {
        setMessage("Unable to save subject. Please try again.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      {type === "update" && (
        <input type="hidden" {...register("id")} />
      )}
      <h2 className="text-lg font-semibold">
        {type === "create" ? "Create Subject" : "Update Subject"}
      </h2>

      <InputField
        label="Subject name"
        name="name"
        register={register}
        error={errors.name}
        defaultValue={data?.name}
      />

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Teachers</label>
        <select
          multiple
          {...register("teachers")}
          className="w-full rounded-md border border-gray-300 p-2 text-sm min-h-32"
        >
          {teachers.map((teacher) => (
            <option key={teacher.id} value={teacher.id}>
              {teacher.name}
            </option>
          ))}
        </select>
        {errors.teachers && (
          <p className="text-xs text-red-500">
            {String(errors.teachers.message)}
          </p>
        )}
        <p className="text-xs text-gray-500">
          Hold Ctrl (Windows) or Command (Mac) to select multiple teachers.
        </p>
      </div>

      {message && <p className="text-sm text-red-500">{message}</p>}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-blue-600 p-2 text-white disabled:opacity-50"
      >
        {isPending ? "Saving..." : type === "create" ? "Create" : "Update"}
      </button>
    </form>
  );
};

export default SubjectForm;
