import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import prisma from "@/lib/prisma";
import { requireActiveAdministrator } from "@/lib/parentRegistrationSecurity";
import ParentRegistrationAdmin from "./ParentRegistrationAdmin";

const ParentRegistrationAdminPage = async () => {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.role !== "admin") {
    redirect("/sign-in");
  }

  try {
    await requireActiveAdministrator();
  } catch {
    redirect("/sign-in");
  }

  const [registrations, contacts] = await prisma.$transaction([
    prisma.parentRegistrationRequest.findMany({
    where: { status: "PENDING_REVIEW" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      address: true,
      bloodType: true,
      status: true,
      verifiedAt: true,
      createdAt: true,
      student: {
        select: {
          admissionNumber: true,
          user: { select: { name: true } },
        },
      },
    },
    }),
    prisma.trustedGuardianContact.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        type: true,
        value: true,
        student: {
          select: {
            admissionNumber: true,
            user: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  return <ParentRegistrationAdmin registrations={registrations} contacts={contacts} />;
};

export default ParentRegistrationAdminPage;
