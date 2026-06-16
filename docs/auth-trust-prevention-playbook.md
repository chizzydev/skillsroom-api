# Skillsroom Auth Trust Prevention Playbook

Last updated: 2026-06-14

## Purpose

This is the prevention playbook we should review before building any new product with login, provider identity, or session cookies.

This document exists so we do not repeat the class of mistakes that can make a legitimate product look deceptive from the outside.

It is intentionally prevention-first, not recovery-first.

## Backend Responsibility In This Problem Class

Even when a deceptive-pages warning appears to be caused by public product shape, the API still matters.

The backend must make it true that:

- provider identity is genuinely verified
- sessions are product-owned and well-scoped
- browser flows do not depend on unsafe shortcuts
- public web routes can stay neutral because the API owns the real identity verification

## Build Standard

### 1. Provider verification must be real

For any provider identity flow:

- verify signatures against provider keys
- enforce exact audience values
- enforce issuer values
- require the fields the product truly depends on
- reject unverified identities cleanly

The backend should be able to prove that the product is consuming third-party identity correctly, not imitating it.

### 2. Let the API own provider-specific logic

Public browser routes should not need to look provider-specific if the API already owns the real provider verification logic.

Good pattern:

- web route: neutral identity continuation path
- API route: provider-aware verification service behind product authority

This keeps browser-facing auth calmer and less suspicious while preserving proper backend security.

### 3. Keep legacy auth surfaces inert

If older provider-named browser routes existed, the API contract should support retiring them cleanly.

Legacy paths should not remain silently active "just in case."

### 4. Keep redirects, sessions, and mutations disciplined

Backend expectations should support:

- validated redirect targets
- secure access and refresh session handling
- short-lived sensitive-action grants when needed
- origin protection on mutating routes
- auditability of auth-sensitive operations

### 5. Do not expose provider-specific assumptions into unrelated product flows

The API should not require the web app to structure public UX around a third-party provider.

The product should be able to:

- show a public homepage
- show a contextual sign-in page
- accept provider identity only when the user actually chooses that method

## Skillsroom Lessons

In Skillsroom, the important backend-side truth was:

- Google credentials were verified properly server-side
- the API remained the real auth authority
- the web could safely move to neutral identity continuation routes because the backend verification model was already solid

That is the reusable lesson:

good backend auth design gives the frontend room to present login in a safer, more trustworthy shape.

## API Review Checklist Before Launch

Before launch, confirm:

1. provider tokens are verified against real provider keys
2. exact audience and issuer checks are enforced
3. session cookies and refresh behavior are intentional
4. auth-sensitive mutations are origin-aware where appropriate
5. redirects and auth continuation paths are normalized
6. legacy risky auth paths are retired, not just undocumented
7. auth failures are explicit and non-misleading
8. audit events exist for meaningful auth-sensitive flows

## What Not To Rely On

These are not prevention:

- Search Console verification
- public review requests
- appeals after the fact

If the browser-facing product shape is wrong, those tools only help after the damage is already done.

## Operating Principle

The right question is not:

- "Can we make Google accept this later?"

The right question is:

- "If an automated reviewer inspects the product today, does the auth model already look like a legitimate product-owned identity flow?"

If the answer is not clearly yes, do not launch.
