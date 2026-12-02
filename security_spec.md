# Firestore Security Specification (`HKK Concierge Travel`)

## 1. Data Invariants
1. **Exclusive Owner Read/List/Manage**: Only `kevin.kwok24@gmail.com` with `request.auth.token.email_verified == true` may `get`, `list`, `update`, or `delete` documents in `/inquiries/{inquiryId}`.
2. **Strict Dropbox Intake on Create**: Any visitor submitting the travel form may create an inquiry document in `/inquiries/{inquiryId}` only if:
   - `inquiryId` matches `^[a-zA-Z0-9_\-]+$` (`1..128` chars),
   - all 21 required keys exist (`hasAll`) and no shadow/ghost keys exist (`hasOnly`),
   - all strings conform to strict `.size()` bounds and enum allowlists,
   - `ownerStatus == 'New'` and `ownerNotes == ''` on creation,
   - `createdAt == request.time` and `updatedAt == request.time`.
3. **Immutable Audit Trail & Action-Restricted Updates**: Only `isOwnerAdmin()` may update `/inquiries/{inquiryId}`, `createdAt` is immutable, `updatedAt == request.time`, and only `['ownerStatus', 'ownerNotes', 'updatedAt', 'googleFormStatus']` may change.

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
