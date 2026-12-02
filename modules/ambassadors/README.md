# Ambassador module (AOMS)

Everything about the ambassador programme lives in this folder. The rest of the
website only knows it through thin route files and one line in `modules/registry.ts`.

## What is where

| Path | What |
| --- | --- |
| `config.ts` | Vocabulary: capabilities, starting designations, statuses, awards |
| `models.ts` | Every collection (all prefixed `amb_`) |
| `service.ts` | Rules: create member + permanent ID, appoint, status, reporting line |
| `access.ts` | Who may do what in the portal (capabilities × unit subtree × SecureHer) |
| `work.ts` | Tasks and the single review path (points only on approval) |
| `actions/` | Server actions: `people`, `structure`, `work` (admin), `portal`, `public` |
| `admin/`, `portal/`, `public/` | The pages |
| `api.ts` | File + CSV endpoints |
| `bridge.ts` | The only link to the certificates module |
| `seed.ts` | `pnpm amb:seed` (add `--demo` for labelled demo data, `--undemo` to remove it) |

Route files that point into this module (each is 2 lines):
`app/admin/(panel)/ambassadors/**`, `app/portal/**`, `app/(site)/ambassadors/apply`, `app/api/amb/**`.

## First run

1. `pnpm amb:seed` – creates the `ambassador` role, the 16 CCP designations + “Ambassador”, Pakistan and its provinces.
2. Admin → Ambassador programme → Structure / Institutions: add cities and campuses (or import a CSV).
3. Applications: import the Google Forms CSV, or open public applications.
4. Approve applicants or add members. Each gets a permanent ID (`CCP-AMB-0001`…) and an email with a temporary password.

## How permissions work

* Staff use the admin panel with the role permissions `amb.view / applications / members / structure / review / settings`.
* Ambassadors have the role `ambassador` (`portal.access` only). They can never open `/admin`.
* Inside the portal, rights come from **appointments**: designation × unit. A designation is only a title; its
  ticked capabilities decide what the holder may do, in that unit and everything below it.
  SecureHer designations reach only SecureHer members.
* Every portal action re-checks the session, the onboarding gate, the capability and that the target person is in scope.

## Remove the module from this site

1. Delete `modules/ambassadors`, `app/admin/(panel)/ambassadors`, `app/portal`, `app/(site)/ambassadors`, `app/api/amb`.
2. In `modules/registry.ts` remove the `ambassadorsNav` import and entry.
3. In `lib/auth/permissions.ts` remove the “Ambassador programme” group, `portal.access`, and the `ambassador` / `programme-manager` roles.
4. In `app/admin/_actions/auth.ts` the redirect to `/portal` can go back to `/admin`; in `proxy.ts` drop the `/portal` gate.
5. (Optional) drop the `amb_*` collections.

## Run it on its own (another Next.js app)

Copy this folder plus the route files listed above. It needs from the host app:
`lib/db`, `lib/models` (User, Role), `lib/auth/*`, `lib/security/*`, `lib/audit`, `lib/mail`, `lib/csv`, `lib/files/store`,
`lib/admin/result`, `components/admin/{ui,kit,Bulk,ActionForm,ConfirmAction}` and the login form/action under `app/admin`.
Without the certificates module, replace the three functions in `bridge.ts` as its header says.
Data moves with `mongodump --nsInclude 'db.amb_*'` (+ the member `users`).
