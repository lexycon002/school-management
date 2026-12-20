
import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { routeAccessMap } from "@/lib/settings";

const VALID_ROLES = ["admin", "teacher", "student", "parent"];

function allowDashboardRequest(req: NextRequest, pathname: string) {
  const headers = new Headers(req.headers);
  headers.set("x-dashboard-path", pathname);
  return NextResponse.next({ request: { headers } });
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow NextAuth API requests
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const role =
    typeof token?.role === "string" &&
    VALID_ROLES.includes(token.role)
      ? token.role
      : null;

  // Redirect users visiting the root URL
  if (pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = role ? `/dashboard/${role}` : "/sign-in";
    return NextResponse.redirect(url);
  }

  // Handle sign-in page
  if (pathname === "/sign-in") {
    return NextResponse.next();
  }

  // Protect all dashboard routes
  if (pathname.startsWith("/dashboard")) {
    // Require authentication
    if (!role) {
      const url = req.nextUrl.clone();
      url.pathname = "/sign-in";
      url.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(url);
    }

    // Check explicit route permissions
    for (const [pattern, allowedRoles] of Object.entries(routeAccessMap)) {
      const regex = new RegExp(`^/dashboard${pattern}$`);

      if (regex.test(pathname)) {
        if (!allowedRoles.includes(role)) {
          const url = req.nextUrl.clone();
          url.pathname = `/dashboard/${role}`;
          url.search = "";
          return NextResponse.redirect(url);
        }

        return allowDashboardRequest(req, pathname);
      }
    }

    // Allow the user's own dashboard and its subroutes
    const ownDashboard = `/dashboard/${role}`;

    if (
      pathname === ownDashboard ||
      pathname.startsWith(`${ownDashboard}/`)
    ) {
      return allowDashboardRequest(req, pathname);
    }

    // Redirect unauthorized or unrecognised dashboard routes
    const url = req.nextUrl.clone();
    url.pathname = `/dashboard/${role}`;
    url.search = "";

    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/sign-in", "/dashboard/:path*", "/api/auth/:path*"],
};
