import Link from "next/link";

const RegistrationSuccessPage = () => (
  <main className="flex min-h-screen items-center justify-center bg-primary px-4">
    <section className="w-full max-w-md rounded-md bg-white p-8 text-center shadow-2xl">
      <h1 className="text-xl font-bold">Registration approved</h1>
      <p className="mt-4 text-sm text-gray-600">
        Your parent account is ready. Sign in with your email address as your
        username. If you already had a parent account, use its existing password;
        otherwise, use the password you chose during registration.
      </p>
      <Link href="/sign-in" className="mt-6 inline-block text-blue-700 underline">
        Sign in
      </Link>
    </section>
  </main>
);

export default RegistrationSuccessPage;
