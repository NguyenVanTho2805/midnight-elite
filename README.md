# KiN — Online Tutoring & Exam-Prep Platform

KiN (formerly **Midnight Elite**) is a multi-role learning platform for Vietnamese high-school students preparing for the national graduation exam and university entrance (ĐGNL) tests. Tutors run their classes on it, students study and sit mock exams, and parents follow progress and tuition.

**Live:** https://midnightelite-edu.com

## Roles

| Role | What they do |
|---|---|
| **Tutor** | Manage classes and schedules, lessons and materials, assignments, attendance, tuition and invoices |
| **Student** | Join classes by code, follow lessons, submit assignments, sit mock exams, track scores and rankings |
| **Parent** | View the child's progress and tuition slips through tokenized links, give enrollment consent |
| **Admin** | Moderate content, manage tutors, students, courses, mock exams, revenue and support |
| **Guest** | Browse courses and tutors, try public mock exams, register |

## Features

- Class management: schedules, attendance sessions, lesson notes, deadlines
- Learning content: courses, chapters, lessons, document and video library
- Mock-exam room with a question bank, math rendering (KaTeX), results and leaderboards
- Tuition: invoices and automatic payment matching via SePay bank-transfer webhooks, wallet top-ups, tutor subscriptions
- Community Q&A, notifications and web push, daily reminder cron jobs
- Sign-in with email/password, Google and Facebook; email verification and password reset

## Tech stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **Database:** PostgreSQL with Prisma 7
- **UI:** Tailwind CSS 4, design system built from Figma tokens
- **Integrations:** SePay (payments), Cloudinary (media), Gmail SMTP (email), Gemini API
- **Testing:** Playwright end-to-end suite in `tools/local-e2e/`
- **Deployment:** Vercel, with scheduled jobs defined in `vercel.json`

## Getting started

```bash
npm install
cp .env.example .env        # then fill in the values
npm run db:generate         # generate the Prisma client
npm run db:push             # create the schema in your PostgreSQL database
npm run dev                 # http://localhost:3000
```

Other scripts: `npm run build`, `npm run lint`, `npm run db:migrate`, `npm run db:studio`.

## Project structure

```
prisma/            Database schema
src/app/           Routes, grouped by role: (admin), (student), (parent), (guest), lop-cua-toi (tutor)
src/app/api/       REST API routes
src/components/    UI components
src/lib/           Business logic and helpers
tools/local-e2e/   Playwright end-to-end tests
docs/kin/          Product, design and planning documents (Vietnamese)
```

## Development approach

The product is designed and directed by the team; much of the implementation is done with AI coding agents (Claude Code), with every change reviewed, tested end-to-end and merged through pull requests.

## Team

Nguyen Van Tho ([@NguyenVanTho2805](https://github.com/NguyenVanTho2805)) — product, UI/UX design, development — with a collaborator.
