
import type {
  FieldValues,
  Path,
  UseFormRegister,
} from "react-hook-form";

type InputFieldProps<TFieldValues extends FieldValues> = {
  label: string;
  type?: string;
  register: UseFormRegister<TFieldValues>;
  error?: { message?: string };
  name: Path<TFieldValues>;
  defaultValue?: string | number;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  id?: string;
};

const InputField = <TFieldValues extends FieldValues>({
  label,
  type = "text",
  register,
  error,
  name,
  defaultValue,
  inputProps,
  id,
}: InputFieldProps<TFieldValues>) => {
  const inputId = id || name;

  return (
    <div className="flex flex-col gap-2 w-full md:w-1/4">
      <label
        className="text-xs text-gray-700"
        htmlFor={inputId}
      >
        {label}
      </label>

      <input
        id={inputId}
        type={type}
        {...register(name)}
        defaultValue={defaultValue}
        {...inputProps}
        className={`ring-[1.6px] rounded-md text-sm w-full p-2 ${
          error ? "ring-red-500" : "ring-gray-300"
        }`}
      />

      {error?.message && (
        <p className="text-xs text-red-500">
          {error.message}
        </p>
      )}
    </div>
  );
};

export default InputField;
