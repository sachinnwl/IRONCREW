# IronCrew Firestore Security Specification

## Core Invariants
1. No unauthenticated reads or writes anywhere in the database (default-deny catch-all at top).
2. Zero email/phone/address PII stored in Firestore user profiles or crew documents.
3. Every crew document enforces a strict `memberIds.size() <= 5` cap and immutable `ownerId` / `inviteCode`.
4. All subcollections (`workouts`, `routines`, `dailyLogs`, `reactions`) gate access via the parent `crews/{crewId}` Master Gate (`isCrewMember(crewId)`).
5. Client timestamps are rejected; `createdAt` and `updatedAt` must match `request.time`.
6. Every write requires `request.auth.token.email_verified == true` and passes its standalone `isValid[Entity]` blueprint.
7. Progress photos are never stored in Firestore or Cloud Storage (strictly on-device IndexedDB).
8. Invite code lookups allow exact `get` only—never `list`—preventing crew enumeration.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoof**: Creating a workout with `authorId: "other-uid"`.
2. **Ghost Field Injection**: Creating a `UserProfile` with an extra field `isAdmin: true`.
3. **Unverified Email Write**: Writing a workout when `request.auth.token.email_verified == false`.
4. **Over-Cap Join**: Joining a crew whose `memberIds.size() == 5` to create a 6th slot.
5. **Cross-Crew Read**: Non-member attempting `get` or `list` on `/crews/{otherCrewId}/workouts`.
6. **Invite Enumeration**: Attempting `list` on `/invites`.
7. **Owner Hijack**: Updating `/crews/{crewId}` to swap `ownerId`.
8. **Timestamp Forgery**: Creating a daily log with client `createdAt` backdated by 10 days.
9. **Clone-Count Jump**: Updating a crew routine's `cloneCount` by `+999` instead of `+1`.
10. **ID Poisoning**: Creating a document with a 200-char ID or invalid characters (`../bad`).
11. **Value Poisoning**: Setting `totalVolume` to a negative number or string, or `exercises` > 20 items.
12. **Reaction Impersonation**: Deleting another crew member's reaction document.
