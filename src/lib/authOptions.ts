
import CredentialsProvider from "next-auth/providers/credentials";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { NextAuthOptions } from "next-auth";
import { accountCanAuthenticate } from "@/lib/applicationRules";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },

      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: {
            username: credentials.username,
          },
        });

        if (!user || !accountCanAuthenticate(user)) {
          return null;
        }

        const passwordValid = await bcrypt.compare(
          credentials.password,
          user.password
        );

      if (!passwordValid) return null;

      const role = user.role.toLowerCase();

      if (!["admin", "teacher", "student", "parent"].includes(role)) {
        return null;
      }

      return {
        id: user.id,
        name: user.name || user.username,
        role,
      };
      },
    }),
  ],

  session: {
    strategy: "jwt",
  },

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
      }

      if (typeof token.id !== "string") {
        delete token.role;
        return token;
      }

      const account = await prisma.user.findUnique({
        where: { id: token.id },
        select: { role: true, isActive: true, applicationStatus: true },
      });

      if (!account || !accountCanAuthenticate(account)) {
        delete token.id;
        delete token.role;
        return token;
      }

      token.role = account.role.toLowerCase();
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        if (typeof token.id === "string" && typeof token.role === "string") {
          session.user.id = token.id;
          session.user.role = token.role;
        } else {
          delete session.user.id;
          delete session.user.role;
        }
      }

      return session;
    },
  },

  pages: {
    signIn: "/sign-in",
  },
};
