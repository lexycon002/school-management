"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  GraduationCap,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

type PortalRole = "teacher" | "admin" | "student" | "parent";

const portalRoles: {
  id: PortalRole;
  title: string;
  description: string;
  loginDescription: string;
  registration?: {
    prompt: string;
    label: string;
    href: string;
  };
  Icon: typeof BookOpen;
}[] = [
  {
    id: "teacher",
    title: "Teacher",
    description: "Classes, lessons and student progress",
    loginDescription: "Access your classes, teaching resources and school updates.",
    registration: {
      prompt: "New to the school?",
      label: "Apply for a teacher account",
      href: "/sign-up/teacher",
    },
    Icon: BookOpen,
  },
  {
    id: "admin",
    title: "Admin",
    description: "School operations and administration",
    loginDescription: "Sign in to manage school operations and academic settings.",
    Icon: ShieldCheck,
  },
  {
    id: "student",
    title: "Student",
    description: "Learning, timetable and results",
    loginDescription: "Continue to your learning resources and school information.",
    registration: {
      prompt: "Joining the school?",
      label: "Submit a student application",
      href: "/sign-up/student",
    },
    Icon: GraduationCap,
  },
  {
    id: "parent",
    title: "Parent",
    description: "Stay connected with your child’s school",
    loginDescription: "Sign in to access secure school communication.",
    registration: {
      prompt: "Need parent access?",
      label: "Register as a parent or guardian",
      href: "/sign-up",
    },
    Icon: Users,
  },
];

const allowedRoles: PortalRole[] = ["admin", "teacher", "student", "parent"];

export default function LoginPage() {
  const [selectedRole, setSelectedRole] = useState<PortalRole | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const router = useRouter();
  const { data: session, status } = useSession();

  useEffect(() => {
    const role = session?.user?.role;
    if (status === "authenticated" && role && allowedRoles.includes(role as PortalRole)) {
      router.replace(`/dashboard/${role}`);
    }
  }, [router, session?.user?.role, status]);

  const selectRole = (role: PortalRole) => {
    setSelectedRole(role);
    setError("");
    setPassword("");
  };

  const returnToRoleSelection = () => {
    setSelectedRole(null);
    setUsername("");
    setPassword("");
    setError("");
    setShowPassword(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await signIn("credentials", {
        redirect: false,
        username,
        password,
      });

      if (!response || response.error || !response.ok) {
        setError(
          "We couldn’t sign you in. Check your username and password, and make sure your account is approved."
        );
        return;
      }

      const sessionResponse = await fetch("/api/auth/session", {
        cache: "no-store",
      });
      if (!sessionResponse.ok) {
        throw new Error("Unable to retrieve the authenticated session.");
      }

      const authenticatedSession = await sessionResponse.json();
      const authenticatedRole = authenticatedSession?.user?.role;
      if (
        typeof authenticatedRole !== "string" ||
        !allowedRoles.includes(authenticatedRole as PortalRole)
      ) {
        setError("Your account could not be verified. Please try signing in again.");
        return;
      }

      router.replace(`/dashboard/${authenticatedRole}`);
    } catch {
      setError("Sign in is temporarily unavailable. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const activeRole = portalRoles.find((role) => role.id === selectedRole);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[minmax(350px,0.82fr)_minmax(600px,1.18fr)]">
        <aside className="relative isolate flex min-h-[310px] flex-col overflow-hidden bg-[#102747] px-6 py-7 text-white sm:px-10 lg:min-h-screen lg:px-12 lg:py-10">
          <div
            aria-hidden="true"
            className="absolute -right-32 -top-32 -z-10 h-96 w-96 rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-48 -left-36 -z-10 h-[28rem] w-[28rem] rounded-full border border-white/10"
          />
          <div className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt=""
              width={48}
              height={48}
              priority
              className="h-12 w-12 rounded-xl bg-white object-contain p-1"
            />
            <div>
              <p className="text-sm font-semibold tracking-wide text-white">
                Federal Government College
              </p>
              <p className="mt-0.5 text-xs text-blue-200">Ijanikin · School Portal</p>
            </div>
          </div>

          <div className="my-auto max-w-xl py-10 lg:py-16">
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-200/20 bg-white/5 px-3 py-1.5 text-xs font-medium text-blue-100">
              <LockKeyhole size={14} aria-hidden="true" />
              A secure place for your school community
            </span>
            <h1 className="mt-6 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
              Welcome to your
              <span className="block text-blue-200">school portal.</span>
            </h1>
            <p className="mt-5 max-w-md text-sm leading-7 text-blue-100/85 sm:text-base">
              A shared space for teaching, learning and staying connected with
              the school community.
            </p>

            <div className="mt-9 grid max-w-md grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
                <GraduationCap size={21} className="text-blue-200" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium">Learning first</p>
                <p className="mt-1 text-xs leading-5 text-blue-100/70">
                  Tools and information for every stage.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
                <Users size={20} className="text-blue-200" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium">One community</p>
                <p className="mt-1 text-xs leading-5 text-blue-100/70">
                  School, teachers, students and families.
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs text-blue-100/60">
            Sign in with the username registered to your account.
          </p>
        </aside>

        <section className="flex items-center justify-center px-4 py-8 sm:px-8 lg:px-10 lg:py-12">
          <div className="w-full max-w-3xl">
            <div className="mb-6">
              <p className="text-sm font-semibold text-blue-800">Choose your portal</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                How would you like to sign in?
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Select your role to continue. Your account permissions are
                determined by your approved school account.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {portalRoles.map(({ id, title, description, Icon }) => {
                const isSelected = selectedRole === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`Select ${title} portal`}
                    aria-pressed={isSelected}
                    onClick={() => selectRole(id)}
                    className={[
                      "group min-h-32 rounded-2xl border p-4 text-left transition duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-100",
                      isSelected
                        ? "border-blue-700 bg-blue-50 shadow-md shadow-blue-950/10 ring-1 ring-blue-700"
                        : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "inline-flex h-10 w-10 items-center justify-center rounded-xl transition",
                        isSelected
                          ? "bg-blue-800 text-white"
                          : "bg-slate-100 text-slate-600 group-hover:bg-blue-100 group-hover:text-blue-800",
                      ].join(" ")}
                    >
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="mt-3 block text-sm font-semibold text-slate-900">
                      {title}
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-slate-500">
                      {description}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeRole ? (
              <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_16px_50px_-28px_rgba(15,23,42,0.32)] sm:p-8">
                <div className="mb-6 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800">
                      <activeRole.Icon size={22} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
                        {activeRole.title} portal
                      </p>
                      <h3 className="mt-1 text-xl font-semibold text-slate-950">
                        Sign in to continue
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {activeRole.loginDescription}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={returnToRoleSelection}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span className="hidden sm:inline">Change role</span>
                    <span className="sm:hidden">Back</span>
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-slate-700">
                      Username
                    </span>
                    <input
                      type="text"
                      name="username"
                      autoComplete="username"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      required
                      className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-4 focus:ring-blue-100"
                      placeholder="Enter your username"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-slate-700">
                      Password
                    </span>
                    <span className="relative block">
                      <input
                        type={showPassword ? "text" : "password"}
                        name="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                        className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 pr-12 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-4 focus:ring-blue-100"
                        placeholder="Enter your password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((visible) => !visible)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                        className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center rounded-r-xl text-slate-500 transition hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700"
                      >
                        {showPassword ? (
                          <EyeOff size={18} aria-hidden="true" />
                        ) : (
                          <Eye size={18} aria-hidden="true" />
                        )}
                      </button>
                    </span>
                  </label>

                  {error && (
                    <p
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                    >
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-800 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? "Signing in..." : `Sign in as ${activeRole.title}`}
                    {!loading && <ArrowRight size={17} aria-hidden="true" />}
                  </button>
                </form>

                <div className="mt-5 border-t border-slate-100 pt-4 text-center">
                  {activeRole.registration ? (
                    <p className="text-sm text-slate-600">
                      {activeRole.registration.prompt}{" "}
                      <Link
                        href={activeRole.registration.href}
                        className="font-semibold text-blue-800 underline-offset-4 hover:underline"
                      >
                        {activeRole.registration.label}
                      </Link>
                    </p>
                  ) : (
                    <p className="text-sm leading-6 text-slate-600">
                      Admin access is provisioned securely by the school.
                      Contact your system administrator if you need an account.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-6 flex min-h-32 items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white/70 px-6 py-8 text-center">
                <div>
                  <p className="font-medium text-slate-800">
                    Select a role to reveal your sign-in form
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    You can change your selection at any time.
                  </p>
                </div>
              </div>
            )}

            <p className="mt-6 text-center text-xs leading-5 text-slate-500">
              By signing in, you will be directed according to your account’s
              approved role.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
