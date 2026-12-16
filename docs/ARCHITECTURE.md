# PanggilAja — System Architecture

## Architecture decision

The prototype uses a **modular monolith**. React is the single web client; Express exposes a versioned REST API; PostgreSQL is the system of record. Backend features are separated by route/module, but remain in one deployable API service.

```mermaid
flowchart TD
  A[Browser: Admin / Mitra / Customer] --> B[React + Vite]
  B -->|Same-origin /api/v1| C[Express REST API]
  C --> D[Session + CSRF middleware]
  D --> E[Authentication / RBAC]
  E --> F[Prisma ORM]
  F --> G[(PostgreSQL)]
  C --> H[Validation / Rate limit / Helmet]
```

## Roles

| Capability | Admin | Mitra | Customer |
|---|---|---|---|
| View platform metrics | All | Own business | Own activity |
| Verify mitra registration | Yes | No | No |
| Manage user status | Yes | No | No |
| Manage service catalog | Yes | No | Browse and book |
| Create booking | No | No | Yes |
| Accept/reject booking | No | Own incoming bookings | No |
| Progress job status | Monitor | Own incoming bookings | Confirm completion |
| Review completed service | Moderate/monitor | View own review | Create own review |

Backend authorization is authoritative. Hiding navigation items in React is only a user-interface convenience. Pending and rejected mitra accounts are managed through the verification workflow; the generic user-status control cannot bypass mitra approval.

## Authentication lifecycle

1. Browser requests `GET /api/v1/auth/csrf`; the server creates a random synchronizer token in the session.
2. Browser submits login or registration with the token in `X-CSRF-Token`.
3. Login checks the Argon2id hash against the database record.
4. On success, Express regenerates the session ID, writes the authenticated user ID into the server-side session, rotates the CSRF token, and stores session data in PostgreSQL through `connect-pg-simple`.
5. The browser receives only an `HttpOnly` session cookie. React cannot read the cookie.
6. Protected API routes load the user from PostgreSQL and check role, status, and resource ownership.

Cookie attributes: `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/`, and an eight-hour rolling expiry. In production, serve the client and API on the same HTTPS origin or correctly configure the reverse proxy.

## Booking state machine

```mermaid
stateDiagram-v2
  [*] --> PENDING: Customer creates booking
  PENDING --> ACCEPTED: Matched Mitra accepts
  PENDING --> EXPIRED: Requested schedule passes before acceptance
  PENDING --> CANCELLED: Customer cancels
  ACCEPTED --> IN_PROGRESS: Mitra starts work
  ACCEPTED --> CANCELLED: Customer cancels
  IN_PROGRESS --> AWAITING_CONFIRMATION: Mitra submits completion
  AWAITING_CONFIRMATION --> COMPLETED: Customer confirms
```

The booking row and its initial status history commit before matching runs in a separate transaction. Matching creates private `booking_offers` for active, approved Mitra with a matching service area, requested gender preference, and free schedule. `matchingStatus` records whether offers were sent, no match was found, or matching failed; a matching failure leaves the booking visible and notifies Admin and Customer. Rejecting an offer leaves the booking `PENDING`; accepting one assigns the Mitra and expires competing offers inside a database transaction. A row lock on the booking makes simultaneous accept attempts single-winner. Payment proofs are stored separately as `PENDING`, `VERIFIED`, or `REJECTED`. Mitra may accept before payment, but cannot start work until Admin verifies the Customer's proof. The API does not let callers choose arbitrary status transitions. Each transition has a role, ownership, and prior-state check. Every booking status transition writes a `booking_status_history` row.

## Main data model

- `users` — authentication identity and role/status.
- `customer_profiles` — optional customer contact and location details.
- `mitra_profiles` — business details and verification state.
- `service_categories` — service taxonomy.
- `services` — platform-managed service catalog entries.
- `bookings` — customer order, assigned Mitra, service, price snapshot, address, location, schedule, booking status, and matching status.
- `booking_offers` — private matching offers scoped to a single Mitra, with atomic acceptance/expiry states.
- `payment_proofs` — private uploaded proof metadata and manual verification state.
- `booking_status_history` — immutable status history rows.
- `reviews` — one review per completed booking.
- `notifications` — in-app updates.
- `audit_logs` — audit trail for administrative and service-management operations.
- `user_sessions` — session table created by `connect-pg-simple` at runtime.

## REST API index

All routes except health use `/api/v1`.

| Method | Endpoint | Access |
|---|---|---|
| GET | `/auth/csrf` | Public; issues synchronizer token |
| POST | `/auth/register` | Public; CUSTOMER or MITRA only |
| POST | `/auth/login` | Public; rate-limited |
| POST | `/auth/logout` | Auth session + CSRF |
| GET | `/auth/me` | Authenticated |
| GET | `/services/categories` | Public |
| GET | `/services` | Public catalog |
| POST/PATCH/DELETE | `/services` | ADMIN; platform catalog |
| GET/POST | `/bookings` | Authenticated; scoped by role |
| PATCH | `/bookings/:id/mitra-action` | Owning MITRA |
| PATCH | `/bookings/:id/mitra-status` | Owning MITRA |
| PATCH | `/bookings/:id/confirm` | Owning CUSTOMER |
| PATCH | `/bookings/:id/cancel` | Owning CUSTOMER |
| POST | `/bookings/:id/review` | Owning CUSTOMER; completed booking |
| GET | `/dashboard/summary` | Active authenticated user |
| GET | `/admin/stats` | ADMIN |
| GET | `/admin/mitras` | ADMIN |
| PATCH | `/admin/mitras/:userId/decision` | ADMIN |
| GET | `/admin/users` | ADMIN |
| PATCH | `/admin/users/:id/status` | ADMIN |
| GET | `/admin/bookings` | ADMIN |
| GET | `/admin/payments` | ADMIN |
| PATCH | `/admin/payments/:bookingId/decision` | ADMIN; verifies/rejects a stored proof |
| PATCH | `/admin/bookings/:id/assign` | ADMIN; sends a matching offer |
| GET | `/notifications` | Active authenticated user |

## Prototype boundaries

The prototype does not yet integrate payment gateways, email verification, email-based password reset, live chat, maps/geocoding, external SMS/WhatsApp, refunds, or production dispute operations. Payment evidence is uploaded and verified manually; no payment is charged or collected by this code. Matching uses the customer-entered city and Mitra profile area, not live geocoding. The public `/support` page shares the Customer help content.
