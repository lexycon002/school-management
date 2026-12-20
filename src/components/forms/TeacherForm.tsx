
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import InputField from "../InputField";
import Image from "next/image";
import { type Dispatch, type SetStateAction, useState, useTransition } from "react";
import {
  createTeacherSchema,
  updateTeacherSchema,
} from "@/lib/formValidationSchemas";
import { createTeacher, updateTeacher } from "@/lib/actions";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { CldUploadWidget } from "next-cloudinary";
import { z } from "zod";
import type { FormRelatedData, TeacherFormData } from "./formTypes";

type Props = {
  type: "create" | "update";
  data?: TeacherFormData;
  setOpen?: Dispatch<SetStateAction<boolean>>;
  relatedData?: FormRelatedData;
};

const schema = z.union([updateTeacherSchema, createTeacherSchema]);

const TeacherForm = ({
  type,
  data,
  setOpen,
  relatedData,
}: Props) => {
  const isCreate = type === "create";
  const [isPending, startTransition] = useTransition();
  const [img, setImg] = useState(data?.img ?? "");
  const [message, setMessage] = useState("");
  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...(isCreate ? {} : { id: data?.id }),
      username: data?.user.username ?? "",
      name: data?.user.name ?? "",
      email: data?.user.email ?? "",
      surname: data?.surname ?? "",
      phone: data?.phone ?? "",
      address: data?.address ?? "",
      bloodType: data?.bloodType ?? "",
      birthday: data?.birthday
        ? new Date(data.birthday).toISOString().split("T")[0]
        : "",
      sex: data?.sex ?? "MALE",
      subjects: data?.subjects?.map((subject) => String(subject.id)) ?? [],
      password: "",
      img,
    },
  });

  const onSubmit = handleSubmit((values) => {
    setMessage("");
    const payload = { ...values, img };

    startTransition(async () => {
      const result = isCreate
        ? await createTeacher(createTeacherSchema.parse(payload))
        : await updateTeacher(
            updateTeacherSchema.parse({ ...payload, id: data?.id }),
          );

      if (result.success) {
        toast(`Teacher has been ${isCreate ? "created" : "updated"}!`);
        setOpen?.(false);
        router.refresh();
      } else {
        setMessage("Unable to save teacher. Please check the details.");
        toast.error("Unable to save teacher.");
      }
    });
  });

  const { subjects = [] } = relatedData ?? {};

  return (
    <form className="flex flex-col gap-8" onSubmit={onSubmit}>
      <h1 className="text-xl font-semibold">
        {isCreate ? "Create a new teacher" : "Update the teacher"}
      </h1>

      <span className="text-xs text-gray-400 font-medium">
        Authentication Information
      </span>

      <div className="flex justify-between flex-wrap gap-4">
        <InputField
          label="Username"
          name="username"
          defaultValue={data?.user.username ?? ""}
          register={register}
          error={errors.username}
        />

        <InputField
          label="Email"
          name="email"
          defaultValue={data?.user.email ?? ""}
          register={register}
          error={errors.email}
        />

        <InputField
          label="Password"
          name="password"
          type="password"
          defaultValue=""
          register={register}
          error={errors.password}
        />
      </div>

      <span className="text-xs text-gray-400 font-medium">
        Personal Information
      </span>

      <div className="flex justify-between flex-wrap gap-4">
        <InputField
          label="First Name"
          name="name"
          defaultValue={data?.user.name ?? ""}
          register={register}
          error={errors.name}
        />

        <InputField
          label="Last Name"
          name="surname"
          defaultValue={data?.surname ?? ""}
          register={register}
          error={errors.surname}
        />

        <InputField
          label="Phone"
          name="phone"
          defaultValue={data?.phone ?? ""}
          register={register}
          error={errors.phone}
        />

        <InputField
          label="Address"
          name="address"
          defaultValue={data?.address ?? ""}
          register={register}
          error={errors.address}
        />

        <InputField
          label="Blood Type"
          name="bloodType"
          defaultValue={data?.bloodType ?? ""}
          register={register}
          error={errors.bloodType}
        />

        <InputField
          label="Birthday"
          name="birthday"
          defaultValue={
            data?.birthday
              ? new Date(data.birthday).toISOString().split("T")[0]
              : ""
          }
          register={register}
          error={errors.birthday}
          type="date"
        />

        {data && (
          <div style={{ display: "none" }}>
            <InputField
              label="Id"
              name="id"
              defaultValue={data.id}
              register={register}
            />
          </div>
        )}

        <div className="flex flex-col gap-2 w-full md:w-1/4">
          <label className="text-xs text-gray-500">Sex</label>

          <select
            className="ring-[1.5px] ring-gray-300 p-2 rounded-md text-sm w-full"
            {...register("sex")}
            defaultValue={data?.sex ?? "MALE"}
          >
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </select>

          {errors.sex?.message && (
            <p className="text-xs text-red-400">
              {String(errors.sex.message)}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 w-full md:w-1/4">
          <label className="text-xs text-gray-500">Subjects</label>

          <select
            multiple
            className="ring-[1.5px] ring-gray-300 p-2 rounded-md text-sm w-full"
            {...register("subjects")}
            defaultValue={
              data?.subjects?.map(
                (subject) => String(subject.id)
              ) || []
            }
          >
            {subjects.map(
              (subject) => (
                <option value={subject.id} key={subject.id}>
                  {subject.name}
                </option>
              )
            )}
          </select>

          {errors.subjects?.message && (
            <p className="text-xs text-red-400">
              {String(errors.subjects.message)}
            </p>
          )}
        </div>

        <CldUploadWidget
          uploadPreset="school"
          onSuccess={(result, { widget }) => {
            if (typeof result.info !== "string" && result.info?.secure_url) {
              setImg(result.info.secure_url);
            }
            widget.close();
          }}
        >
          {({ open }) => (
            <div
              className="text-xs text-gray-500 flex items-center gap-2 cursor-pointer"
              onClick={() => open()}
            >
              <Image
                src="/upload.png"
                alt=""
                width={28}
                height={28}
              />
              <span>Upload a photo</span>
            </div>
          )}
        </CldUploadWidget>
      </div>

      {message && <span className="text-red-500">{message}</span>}

      <button
        type="submit"
        disabled={isPending}
        className="bg-blue-400 text-white p-2 rounded-md disabled:opacity-50"
      >
        {isPending ? "Saving..." : isCreate ? "Create Teacher" : "Update Teacher"}
      </button>
    </form>
  );
};

export default TeacherForm;
