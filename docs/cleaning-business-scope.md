# PanggilAja cleaning-only scope

PanggilAja offers on-demand cleaning services under one business category: `Kebersihan`. Mitra describe the cleaning task in the service title, scope and target area in its description, plus price, duration, and service coverage. Unrelated repairs, vehicle work, and general handyman services are not publishable.

## Data migration safety

Migration `20261212143000_cleaning_only_business_scope` is additive with respect to service and booking records:

- It creates one temporary core cleaning category, moves every existing Service to it, and removes the old category rows only after no Service references them.
- It does not delete or recreate Service or Booking rows. Their IDs and Booking-to-Service references remain unchanged.
- It deactivates active Services whose title does not contain a cleaning-work term (`bersih`, `clean`, `cuci`, `sanitasi`, `disinfeksi`, `vakum`, or `vacuum`). Their original titles and descriptions remain available to historical booking records.
- After checking which active rows will be deactivated, deploy the migration with `npm run db:deploy`. Do not run `npm run db:seed` in production.

Before deploying against any shared or production database, take a normal database backup and review the impact with read-only queries:

```sql
SELECT "id", "name", "slug" FROM "service_categories" ORDER BY "name";

SELECT "id", "title", "isActive", "categoryId"
FROM "services"
WHERE "isActive" = TRUE
  AND lower("title") !~ '(bersih|clean|cuci|sanitasi|disinfeksi|vakum|vacuum)'
ORDER BY "title";

SELECT count(*) AS service_count FROM "services";
SELECT count(*) AS booking_count FROM "bookings";
```

The migration intentionally keeps old service records for booking history rather than guessing a new title or deleting data. Review any false-positive/false-negative title classification before release. After migration, verify there is one `service_categories` row named `Kebersihan`, all services reference it, legacy unrelated offerings are inactive, and service/booking counts are unchanged.

The updated seed is intended for local/demo setup only. It creates cleaning-related examples and a cleaning-focused demo provider profile; it is not a production data migration or a production seed instruction.
