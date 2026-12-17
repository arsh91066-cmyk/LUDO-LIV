# Firestore Security Specification

## Data Invariants
1. An `activeMatches/{userId}` document belongs exclusively to the authenticated user whose `request.auth.uid == userId`.
2. `userId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must strictly equal `request.time`.
3. `list` queries are disabled (`allow list: if false`) so users can only fetch their own exact document by UID.
4. No PII (`email`, `phone`) or unauthorized extra keys ("shadow fields") may be written.
5. `roomId`, `roomCode`, `mode`, `displayName`, and `status` are strictly typed, bounded in length, and matched against allowlisted enums/patterns.

## Dirty Dozen Adversarial Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/activeMatches/user_1`.
2. Authenticated `user_2` reading `/activeMatches/user_1`.
3. Authenticated `user_1` running a collection `list` query on `/activeMatches`.
4. Authenticated `user_1` creating `/activeMatches/user_1` with `userId: "user_2"`.
5. Authenticated `user_1` creating `/activeMatches/user_1` with extra shadow field `isAdmin: true`.
6. Authenticated `user_1` creating `/activeMatches/user_1` with missing `updatedAt`.
7. Authenticated `user_1` creating `/activeMatches/user_1` with a forged client timestamp instead of `request.time`.
8. Authenticated `user_1` creating `/activeMatches/user_1` with `mode: "6p"` (outside enum).
9. Authenticated `user_1` creating `/activeMatches/user_1` with oversized `displayName` (> 32 chars).
10. Authenticated `user_1` creating `/activeMatches/bad!id` (invalid path variable).
11. Authenticated `user_1` updating `/activeMatches/user_1` to mutate immutable `createdAt` or `userId`.
12. Authenticated `user_2` deleting `/activeMatches/user_1`.
