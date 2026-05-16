# Security Specification for Авторлық құқық

## Data Invariants
1. A user profile must match the authenticated user's ID.
2. Audits can only be created and read by the user who owns the parent user document.
3. Timestamps must be server-generated.

## The "Dirty Dozen" Payloads (Deny cases)
1. Creating a user profile for someone else.
2. Updating someone else's profile.
3. Reading audits of another user.
4. Injecting a massive string into a username.
5. Modifying `createdAt` after creation.
6. Creating an audit without a `similarityScore`.
7. Creating an audit with a future `createdAt`.
8. Updating a terminal audit result (if applicable, though here it's status-less).
9. Self-assigning an admin role (if there were roles).
10. Creating a user profile with missing required fields.
11. Using a non-alphanumeric character in a document ID (if client-generated).
12. Listing all users (blanket read).

## Test Runner (Conceptual)
`firestore.rules.test.ts` will verify these cases.
