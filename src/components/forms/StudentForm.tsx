
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CldUploadWidget } from "next-cloudinary";
import { z } from "zod";

import InputField from "@/components/InputField";
import {
  createStudentSchema,
  updateStudentSchema,
} from "@/lib/formValidationSchemas";
import { createStudent, updateStudent } from "@/lib/actions";
import type { FormRelatedData, StudentFormData } from "./formTypes";

type Props = {
  type: "create" | "update";
  data?: StudentFormData;
  setOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  relatedData?: FormRelatedData;
};

const schema = z.union([updateStudentSchema, createStudentSchema]);

const StudentForm = ({ type, data, setOpen, relatedData }: Props) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [img, setImg] = useState<string>(data?.img ?? "");

  const grades = relatedData?.grades ?? [];
  const classes = relatedData?.classes ?? [];
  const parents = relatedData?.parents ?? [];

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...(type === "update" ? { id: data?.id } : {}),
      admissionNumber: data?.admissionNumber ?? "",
      username: data?.user?.username ?? "",
      name: data?.user?.name ?? "",
      email: data?.user?.email ?? "",
      surname: data?.surname ?? "",
      phone: data?.phone ?? "",
      address: data?.address ?? "",
      bloodType: data?.bloodType ?? "",
      birthday: data?.birthday
        ? new Date(data.birthday).toISOString().split("T")[0]
        : "",
      sex: data?.sex ?? "MALE",
      gradeId: data?.gradeId ?? "",
      classId: data?.classId ?? "",
      parentIds: data?.parents.map((parent) => parent.id) ?? [],
      password: "",
    },
  });
  const selectedGradeId = watch("gradeId");
  const matchingClasses = classes.filter(
    (schoolClass) => schoolClass.gradeId === Number(selectedGradeId),
  );

  const onSubmit = (values: z.output<typeof schema>) => {
    setMessage("");

    const payload = {
      ...values,
      img,
    };

    startTransition(async () => {
      const result =
        type === "create"
          ? await createStudent(createStudentSchema.parse(payload))
          : await updateStudent(
              updateStudentSchema.parse({ ...payload, id: data?.id }),
            );

      if (result.success) {
        setOpen?.(false);
        router.refresh();
      } else {
        setMessage(
          result.error ?? "Unable to save student. Check the details and try again.",
        );
      }
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      {type === "update" && (
        <input type="hidden" {...register("id")} />
      )}
      <h2 className="text-lg font-semibold">
        {type === "create" ? "Register Student" : "Update Student"}
      </h2>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <InputField label="Admission number" name="admissionNumber" register={register} error={errors.admissionNumber} />
        <InputField label="Username" name="username" register={register} error={errors.username} />
        <InputField label="First name" name="name" register={register} error={errors.name} />
        <InputField label="Surname" name="surname" register={register} error={errors.surname} />
        <InputField label="Email" name="email" type="email" register={register} error={errors.email} />
        <InputField label="Phone" name="phone" register={register} error={errors.phone} />
        <InputField label="Address" name="address" register={register} error={errors.address} />
        <InputField label="Password" name="password" type="password" register={register} error={errors.password} />
        <InputField label="Blood type" name="bloodType" register={register} error={errors.bloodType} />
        <InputField label="Birthday" name="birthday" type="date" register={register} error={errors.birthday} />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Sex</label>
        <select {...register("sex")} className="rounded-md border p-2 text-sm">
          <option value="MALE">Male</option>
          <option value="FEMALE">Female</option>
        </select>
        {errors.sex && <p className="text-xs text-red-500">{String(errors.sex.message)}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Grade</label>
        <select
          {...register("gradeId", {
            onChange: () => setValue("classId", ""),
          })}
          className="rounded-md border p-2 text-sm"
        >
          <option value="">Select grade</option>
          {grades.map((grade) => (
            <option key={grade.id} value={grade.id}>
              Grade {grade.level}
            </option>
          ))}
        </select>
        {errors.gradeId && <p className="text-xs text-red-500">{String(errors.gradeId.message)}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Class</label>
        <select {...register("classId")} className="rounded-md border p-2 text-sm">
          <option value="">Select class</option>
          {matchingClasses.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} — {item._count?.students ?? 0}/{item.capacity}
            </option>
          ))}
        </select>
        {errors.classId && <p className="text-xs text-red-500">{String(errors.classId.message)}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Parent / Guardian</label>
        <select multiple {...register("parentIds")} className="min-h-32 rounded-md border p-2 text-sm">
          {parents.map((parent) => (
            <option key={parent.id} value={parent.id}>
              {parent.name}
            </option>
          ))}
        </select>
        {errors.parentIds && <p className="text-xs text-red-500">{String(errors.parentIds.message)}</p>}
        <p className="text-xs text-gray-500">Select one or more parents or guardians.</p>
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Student image</label>
        <CldUploadWidget
          uploadPreset="school_management"
          onSuccess={(result) => {
            if (typeof result.info !== "string" && result.info?.secure_url) {
              setImg(result.info.secure_url);
            }
          }}
        >
          {({ open }) => (
            <button
              type="button"
              onClick={() => open()}
              className="w-fit rounded-md bg-gray-200 px-4 py-2 text-sm"
            >
              Upload image
            </button>
          )}
        </CldUploadWidget>
        {img && <p className="text-xs text-green-600">Image uploaded successfully.</p>}
      </div>

      {message && <p className="text-sm text-red-500">{message}</p>}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-blue-600 p-2 text-white disabled:opacity-50"
      >
        {isPending ? "Saving..." : type === "create" ? "Register Student" : "Update Student"}
      </button>
    </form>
  );
};

export default StudentForm;
