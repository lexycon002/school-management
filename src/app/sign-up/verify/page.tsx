import ParentRegistrationVerification from "./ParentRegistrationVerification";

interface PageProps {
  searchParams?: Promise<{ requestId?: string | string[] }>;
}

const VerifyRegistrationPage = async ({ searchParams }: PageProps) => {
  const params = (await searchParams) ?? {};
  const requestId = Array.isArray(params.requestId)
    ? params.requestId[0] ?? ""
    : params.requestId ?? "";

  return <ParentRegistrationVerification requestId={requestId} />;
};

export default VerifyRegistrationPage;
