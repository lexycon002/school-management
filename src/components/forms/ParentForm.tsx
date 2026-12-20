
"use client";

import { useState, useTransition, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CldUploadWidget } from "next-cloudinary";
import { z } from "zod";
import InputField from "@/components/InputField";
import {
  createParentSchema,
  updateParentSchema,
} from "@/lib/formValidationSchemas";
import { createParent, updateParent } from "@/lib/actions";
import type { ParentFormData } from "./formTypes";

type Props = {
  type: "create" | "update";
  data?: ParentFormData;
  setOpen?: Dispatch<SetStateAction<boolean>>;
};

const schema = z.union([updateParentSchema, createParentSchema]);

const ParentForm = ({ type, data, setOpen }: Props) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [img, setImg] = useState<string>(data?.img ?? "");

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...(type === "update" ? { id: data?.id } : {}),
      username: data?.user?.username ?? "",
      name: data?.user?.name ?? "",
      surname: data?.surname ?? "",
      email: data?.user?.email ?? "",
      phone: data?.phone ?? "",
      address: data?.address ?? "",
      bloodType: data?.bloodType ?? "",
      password: "",
    },
  });

  const onSubmit = (values: z.output<typeof schema>) => {
    setMessage("");

    const payload = { ...values, img };

    startTransition(async () => {
      const result =
        type === "create"
          ? await createParent(createParentSchema.parse(payload))
          : await updateParent(
              updateParentSchema.parse({ ...payload, id: data?.id }),
            );

      if (result.success) {
        setOpen?.(false);
        router.refresh();
      } else {
        setMessage("Unable to save parent. Please check the details.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      {type === "update" && (
        <input type="hidden" {...register("id")} />
      )}
      <h2 className="text-lg font-semibold">
        {type === "create" ? "Register Parent" : "Update Parent"}
      </h2>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <InputField label="Username" name="username" register={register} error={errors.username} />
        <InputField label="First name" name="name" register={register} error={errors.name} />
        <InputField label="Surname" name="surname" register={register} error={errors.surname} />
        <InputField label="Email" name="email" type="email" register={register} error={errors.email} />
        <InputField label="Phone" name="phone" register={register} error={errors.phone} />
        <InputField label="Address" name="address" register={register} error={errors.address} />
        <InputField label="Blood type" name="bloodType" register={register} error={errors.bloodType} />
        <InputField
          label="Password"
          name="password"
          type="password"
          register={register}
          error={errors.password}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-xs text-gray-700">Parent image</label>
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
        {isPending ? "Saving..." : type === "create" ? "Register Parent" : "Update Parent"}
      </button>
    </form>
  );
};

export default ParentForm;
