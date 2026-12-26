# [Limetta](https://limetta-theta.vercel.app)

 <p>

[![Open Source Love svg1](https://badges.frapsoft.com/os/v1/open-source.svg?v=103)](https://github.com/ellerbrock/open-source-badges/)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat)
![Visitors](https://api.visitorbadge.io/api/visitors?path=Sukrittt%2FLimetta%20&countColor=%23263759&style=flat)
![GitHub forks](https://img.shields.io/github/forks/Sukrittt/Limetta)
![GitHub Repo stars](https://img.shields.io/github/stars/Sukrittt/Limetta)
![GitHub contributors](https://img.shields.io/github/contributors/Sukrittt/Limetta)
![GitHub last commit](https://img.shields.io/github/last-commit/Sukrittt/Limetta)
![GitHub repo size](https://img.shields.io/github/repo-size/Sukrittt/Limetta)
![Github](https://img.shields.io/github/license/Sukrittt/Limetta)
![GitHub issues](https://img.shields.io/github/issues/Sukrittt/Limetta)
![GitHub closed issues](https://img.shields.io/github/issues-closed-raw/Sukrittt/Limetta)
![GitHub pull requests](https://img.shields.io/github/issues-pr/Sukrittt/Limetta)
![GitHub closed pull requests](https://img.shields.io/github/issues-pr-closed/Sukrittt/Limetta)

 </p>
 
Elevate your financial management with Limetta. Our user-friendly Next.js app simplifies expense tracking, offers multiple account management, easy money transfers, and efficient dues tracking. Take charge of your finances and make informed choices, all in one platform.

## Tech Stack

- **Framework:** [Next.js](https://nextjs.org)
- **Database:** [Supabase](https://supabase.com)
- **Typesafe APIs** [tRPC](https://trpc.io/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com)
- **Authentication:** [NextAuth.js](https://next-auth.js.org/)
- **ORM:** [Drizzle ORM](https://orm.drizzle.team/)
- **Deployment:** [Vercel](https://vercel.com/dashboard)

## Key Features

- Authentication with **NextAuth.js**
- End-to-end typesafe APIs with **tRPC**
- ORM using **Drizzle ORM**
- Database on **Supabase** (or any Postgres)
- Validation with **Zod**
- Responsive design with **Tailwind CSS**

## Running Locally

1. Clone the repository

```bash
https://github.com/Sukrittt/Limetta.git
```

2. Install dependencies using pnpm

```bash
pnpm install
```

3. Copy the `.env.example` to `.env` and update the variables. `DATABASE_URL` can be any Postgres database.

```bash
cp .env.example .env
```

4. Create the tables. This works on a new, empty database and is safe to run again.

```bash
pnpm db:migrate
```

5. Start the development server

```bash
pnpm dev
```

## Tests

The tests run the whole API against a real Postgres. They empty the tables, so use a separate local database.

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/limetta_test pnpm test
```

After changing `src/db/schema.ts`, run `pnpm db:generate` and commit the new migration.

## How do I deploy this?

Follow the deployment guides for [Vercel](https://create.t3.gg/en/deployment/vercel), [Netlify](https://create.t3.gg/en/deployment/netlify) and [Docker](https://create.t3.gg/en/deployment/docker) for more information.

On Vercel, also set `CRON_SECRET` (16 characters or more). The monthly job in `vercel.json`, which moves last month's leftover income to savings, refuses to run without it. The `regions` value in `vercel.json` should be the region closest to your database.
