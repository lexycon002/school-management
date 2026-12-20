import Link from "next/link";

const RegistrationPendingPage = () => (
  <main className="flex min-h-screen items-center justify-center bg-primary px-4">
    <section className="w-full max-w-md rounded-md bg-white p-8 text-center shadow-2xl">
      <h1 className="text-xl font-bold">Registration review</h1>
      <p className="mt-4 text-sm text-gray-600">
        If your registration requires administrator review, the school will
        contact you using the details you submitted. This page does not confirm
        whether a student admission number matched school records.
      </p>
      <Link href="/sign-in" className="mt-6 inline-block text-blue-700 underline">
        Return to sign in
      </Link>
    </section>
  </main>
);

export default RegistrationPendingPage;
