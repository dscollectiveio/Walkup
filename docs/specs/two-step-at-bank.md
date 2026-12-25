# Two-step sign-in starts at the bank connection (rows 1.016 and 1.019)

Approved by Doug 2026-12-22; Plaid confirmed the same day, per Doug.

## What stays exactly as it is
- `has_role_in`, `owned_unit_ids` and `current_person_id` still refuse a session that has not passed two-step. Every policy goes through them, so no policy is loosened.
- An account that already has an authenticator is always asked for it (or uses a remembered device, below).
- People who join by invite set up two-step before they see the building, because it already holds other people's details.

## What a brand-new account can do before two-step
1. Look around the sample building. It is static, holds no real data and saves nothing.
2. Set up its own building: address, short name, unit names. Nothing else.

This goes through four narrow database functions, not through a wider gate. They work only while ALL of these are true (the setup window):
- the caller created the building and is its board admin
- the caller has no verified authenticator
- nobody else has a login in the building
- no bank has ever been connected and no bank transaction exists

They return the address and unit names only. No money, bank details, contact details or roles. Every other page asks for two-step first, including the bank connection.

## Remember this device for 30 days
- Offered on the code screen, off by default. The browser gets a random token in an http-only cookie; the database keeps only its SHA-256 hash.
- Remembering needs a real two-step session with a code entered in the last 15 minutes.
- After the password, the token vouches for that one session. The database checks the session, the device, the 30 days, the password and the authenticator every time.
- Changing the password, or removing or replacing the authenticator, ends every remembered device, because the stored fingerprint no longer matches. "Forget all devices" does the same by hand.
- A remembered device never counts as a fresh code: changing roles, inviting, connecting a bank, new recovery codes and platform admin still need the real code.

## Tests that must pass
- A password-only session of an enrolled account reads nothing and cannot use the setup functions.
- A new account's password-only session cannot read money, people, roles, bank or documents, or write to another building.
- The setup window closes on enrolment, on a second login and on a bank connection.
- A remembered device works for its own account only, and stops on expiry, on "forget", on a password change and on a new authenticator.
- A remembered device is not a platform admin and cannot make recovery codes.
