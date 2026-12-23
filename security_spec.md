# Firestore Security Specification (`HKK Concierge Travel`)

## 1. Data Invariants
1. **Exclusive Owner Read/List/Manage**: Only `kevin.kwok24@gmail.com` with `request.auth.token.email_verified == true` may `get`, `list`, `update`, or `delete` documents in `/inquiries/{inquiryId}`.
2. **Strict Dropbox Intake on Create**: Any visitor submitting the travel form may create an inquiry document in `/inquiries/{inquiryId}` only if:
   - `inquiryId` matches `^[a-zA-Z0-9_\-]+$` (`1..128` chars),
   - all 22 required keys exist (`hasAll`) and no shadow/ghost keys exist (`hasOnly`),
   - `travelerName` (`1..100` chars) and `travelerContact` (`1..160` chars) are mandatory non-empty strings,
   - `additionalInfo` is a string (`<= 1500` chars), and all other strings conform to strict `.size()` bounds and enum allowlists,
   - `ownerStatus == 'New'` and `ownerNotes == ''` on creation,
   - `createdAt == request.time` and `updatedAt == request.time`.
3. **Immutable Audit Trail & Action-Restricted Updates**: Only `isOwnerAdmin()` may update `/inquiries/{inquiryId}`, `createdAt` is immutable, `updatedAt == request.time`, and only `['ownerStatus', 'ownerNotes', 'updatedAt', 'googleFormStatus', 'landDate', 'returnDate', 'travelMonth', 'duration']` may change.
4. **Immutable Trip Workspace Snapshots (`/trip_workspaces/{snapshotId}`)**: Visitors may append bounded, schema-validated native-Map/List workspace snapshots with `updatedBy == 'traveler'` (`isOwnerAdmin()` may set `'concierge'`), `createdAt == request.time`; updates are forbidden (`allow update: if false`); `get`, `list`, and `delete` are restricted strictly to `isOwnerAdmin()`.
5. **Non-PII Split Collection (`/concierge_calendar_updates/{referenceCode}`)**: Contains zero PII (`referenceCode` + schedule/calendar/comment data only). Only `isOwnerAdmin()` may `create`, `update`, `delete`, or `list`; holders of an exact valid `referenceCode` (`4..32` chars) may `get` that single calendar update document.
6. **Non-PII Public Counter (`/site_stats/public`)**: Only `statId == 'public'` may be read (`get` only; `list` is forbidden). Contains zero PII (`customersAssisted` integer `0..1000000`, `milesFlown` integer `0..100000000`, `hotelNightsBooked` integer `0..100000000`, `lastInquiryId` valid ID, `updatedAt == request.time`). Only `isOwnerAdmin()` may `create`, `update`, or `delete` `/site_stats/public`.
7. **Retainer Enrollment Dropbox (`/retainer_enrollments/{enrollmentId}`)**: Visitors may `create` a strictly validated enrollment with `ownerStatus == 'Pending Payment'`, `ownerNotes == ''`, and `createdAt == updatedAt == request.time`. Required contact channel matches `preferredContact` (`customerPhone` required for `'Phone / Text'` or `'WhatsApp'`; `customerEmail` required for `'Email'`). Only `isOwnerAdmin()` may `get`, `list`, `update` (`ownerStatus`, `ownerNotes`, `updatedAt` only), or `delete`.

## 2. "Dirty Dozen" Attack Payloads
1. Unauthenticated `get` on `/inquiries/HKK-1234` -> `PERMISSION_DENIED`
2. Unauthenticated `list` on `/inquiries` -> `PERMISSION_DENIED`
3. Signed-in non-owner (`other@gmail.com`, `email_verified: true`) `list` on `/inquiries` -> `PERMISSION_DENIED`
4. Spoofed owner email (`kevin.kwok24@gmail.com`, `email_verified: false`) `list` or `get` -> `PERMISSION_DENIED`
5. Signed-in non-owner `update` on `/inquiries/HKK-1234` -> `PERMISSION_DENIED`
6. Signed-in non-owner `delete` on `/inquiries/HKK-1234` -> `PERMISSION_DENIED`
7. `create` with a ghost/shadow field (`isAdmin: true`) -> `PERMISSION_DENIED`
8. `create` with non-default `ownerStatus: 'Booked'` or pre-filled `ownerNotes` -> `PERMISSION_DENIED`
9. `create` with forged client `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`
10. `create` with oversized `destination` (`> 200` chars) or `highlights` (`> 1200` chars) -> `PERMISSION_DENIED`
11. `create` with invalid `inquiryId` containing special characters or `> 128` chars -> `PERMISSION_DENIED`
12. Owner `update` attempting to mutate immutable `createdAt` or `destination` -> `PERMISSION_DENIED`
13. Unauthenticated or non-owner `list`, `create`, `update`, or `delete` on `/site_stats/public` -> `PERMISSION_DENIED`
14. Unauthenticated or non-owner `get`, `list`, `update`, or `delete` on `/retainer_enrollments` -> `PERMISSION_DENIED`
15. `create` on `/retainer_enrollments` with `ownerStatus: 'Active'` or non-empty `ownerNotes` -> `PERMISSION_DENIED`
16. `create` on `/retainer_enrollments` with `preferredContact: 'Phone / Text'` (or `'WhatsApp'`) and empty `customerPhone`, or `preferredContact: 'Email'` and empty `customerEmail` -> `PERMISSION_DENIED`
