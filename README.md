# School Management practical

## Parent self-registration

Parent registration uses the existing credentials authentication and the
additive Prisma migration at
`prisma/migrations/20261215162500_parent_registration_security`. Apply that
migration through the normal deployment migration process before enabling the
registration pages. Do not use `prisma db push` or reset the database.

Configure these production environment variables in the Vercel project
settings. `.env.local` is local-only and does not populate Vercel Production.
Add the variables there, select the Production environment, and deploy after
changing them.

```text
Secret (mark as Vercel Secret):
BREVO_API_KEY
EMAIL_WORKER_SECRET
CRON_SECRET (set to the exact same value as EMAIL_WORKER_SECRET)
PARENT_REGISTRATION_SECRET
DATABASE_URL
DIRECT_URL
NEXTAUTH_SECRET

Ordinary configuration (Vercel Config):
EMAIL_FROM
EMAIL_FROM_NAME
EMAIL_REPLY_TO
SCHOOL_EMAIL
SCHOOL_NAME
NEXTAUTH_URL
```

The Vercel Schedules path target sends `Authorization: Bearer <CRON_SECRET>`.
Vercel does not configure an arbitrary bearer header in `vercel.json`; setting
`CRON_SECRET` to the same secret value as `EMAIL_WORKER_SECRET` lets the
existing worker authenticate that header without changing or weakening its
check. Both variables must be Vercel Secrets in Production and must be present
when the deployment is built. Keep all credentials server-side; never prefix
them with `NEXT_PUBLIC_`. Brevo delivery uses its HTTPS Transactional Email
API. Parent verification codes are encrypted in the outbox using a key derived
from `PARENT_REGISTRATION_SECRET`.

`NEXTAUTH_SECRET` is also required by the existing authentication middleware.
`PARENT_REGISTRATION_AUTO_APPROVE` is optional and defaults to `false`; add it
as ordinary configuration only if changing that behavior intentionally.

The durable email outbox requires the local migration at
`prisma/migrations/20261220000000_email_notification_outbox`. Review and deploy
it through the normal migration process before enabling email notifications.
The project is configured for Vercel Schedules (Beta), not legacy Cron Jobs.
The static schedule POSTs to `/api/internal/email-worker` every 15 minutes in
`Africa/Lagos`, with a 15-minute scheduler jitter window. The route's Node.js
Function has a 90-second maximum duration; an invocation processes at most
three notifications, one at a time. This is an HTTP-triggered, stateless
operation; do not rely on an in-memory timer or a background promise to keep
running. Production schedules become active when the deployment is promoted.

Locally, run the app with `npm run dev`, then process due jobs from PowerShell:

```powershell
$headers = @{ Authorization = "Bearer $env:EMAIL_WORKER_SECRET" }
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3000/api/internal/email-worker" `
  -Headers $headers `
  -ContentType "application/json" `
  -Body '{"limit":1}'
```

Vercel Schedules path runs are not automatically retried by Vercel. A failed
invocation does not erase pending outbox rows; the next scheduled run can
process them. A job whose worker lease expires is marked failed for Admin
review because provider acceptance is unknown, rather than automatically
resent. Registration and review actions also attempt immediate post-commit
processing. Transient provider failures receive bounded automatic retries.

An `ACCEPTED` status means Brevo returned a message ID. It does not assert that
the message reached the recipient's inbox; this project does not configure a
delivery-event webhook.

The application rate limits using the incoming `x-real-ip` header, falling back
to the final address in `x-forwarded-for`. Configure the hosting proxy to set or
overwrite these headers with the actual client address.

Set `PARENT_REGISTRATION_AUTO_APPROVE=true` only when the school intends to
automatically approve OTP-verified recognized guardians with no already-linked
guardians. Additional guardians and unmatched contacts remain in administrator
review. Trusted email contacts are managed from the administrator's Parent
registrations page. Phone contacts can be stored for review, but automatic
phone verification is not available until an SMS provider is configured.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js](https://nextjs.org/learn)