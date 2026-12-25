import { PolicyPage, PolicySection, PolicyList, PolicyTable } from "@/components/policy-page";

export const metadata = { title: "Access Controls Policy | Walkup" };

export default function AccessControlsPolicyPage() {
  return (
    <PolicyPage
      title="Access Controls Policy"
      subtitle="Version 1.1, effective 2026-08-05, updated 2026-10-14. Reviewed every 6 months."
      intro="Defines how access to Walkup's production systems, source code, and the association data they hold is granted, authenticated, reviewed, and removed."
    >
      <PolicySection title="Roles and responsibilities">
        <p>
          Doug Smart is the only individual with access to source code, infrastructure
          dashboards, and credentials. There are no other employees, contractors, or shared
          accounts.
        </p>
      </PolicySection>

      <PolicySection title="Infrastructure access">
        <PolicyList
          items={[
            "Supabase, Vercel, Plaid, and GitHub are single-owner accounts. No account is shared; no generic or team login exists.",
            "Every infrastructure account requires multi-factor authentication. Phishing-resistant passkeys are registered on GitHub, Vercel, and the Google account used for Plaid and Anthropic; Supabase uses an authenticator app. Text-message codes are being removed as a second factor everywhere they remain; until that is finished (tracked in the security policy), they are the weakest second factor in use.",
            "Vercel team membership enforces two-factor authentication for every member.",
            "Credentials are stored in a password manager, never reused, never shared over chat or email, never committed to source control.",
            "The workstation holding production credentials has full-disk encryption and automatic security updates.",
            "Every schema change and every change to who can read what is made through a reviewed, version-controlled migration, never a direct dashboard edit.",
          ]}
        />
      </PolicySection>

      <PolicySection title="Application access (role-based)">
        <p>
          Access to association data is enforced by role-based access control implemented as
          database row-level security, so it holds regardless of application code. Each role is
          scoped to one association:
        </p>
        <PolicyTable
          headers={["Role", "Access"]}
          rows={[
            ["Board admin", "Full read and write, including granting and revoking roles"],
            ["Board member", "Full read, limited write; cannot change roles"],
            ["Accountant", "Read access to financial records; expires automatically after 90 days unless renewed"],
            ["Property manager", "Repairs, units and owners; no changes to the books; expires automatically after 90 days unless renewed"],
            ["Attorney or observer", "View only, limited to what the board shares or what owners see; ends when a board admin removes it"],
            ["Owner", "Read-only access to their own unit's records and the association's governance documents"],
          ]}
        />
        <p>
          No user can read or write another association&rsquo;s data, through the application or
          directly through its API.
        </p>
      </PolicySection>

      <PolicySection title="Authentication">
        <p>
          Every user must complete authenticator-app multi-factor authentication before reaching
          any association&rsquo;s financial data, bank details, documents or people, and before a bank
          account can be connected through Plaid Link. This is enforced both in the application and
          independently in the database, which refuses any session that has not completed MFA. Two
          documented exceptions: a user may view or edit their own name and contact details, and a
          new account may enter the address and unit names of the empty building it just created,
          until that building has any bank, transaction or second person.
        </p>
        <p>
          A user may choose to remember their own device for 30 days. On that device, a correct
          password is enough to sign in. The database checks the device each time, and changing the
          password or authenticator ends it. Bank connection, access changes and password changes
          require a code entered within the last 15 minutes, even on a remembered device.
        </p>
      </PolicySection>

      <PolicySection title="Periodic access reviews">
        <PolicyList
          items={[
            "Application: a board admin can see everyone with access to their association, and a log of every change to it, at any time. Access that should have ended is checked for and removed every day, as described under Deprovisioning.",
            "Infrastructure: every 6 months the operator confirms no account other than his own exists on each platform, confirms each account's second factors, and removes anything no longer needed.",
          ]}
        />
      </PolicySection>

      <PolicySection title="Deprovisioning">
        <p>
          With no employees or contractors, there is no staff offboarding to automate. The
          equivalent control applies to people with access to association data, and it is
          automated:
        </p>
        <PolicyList
          items={[
            "When a unit's sale or transfer closes and the former owner owns no other unit, their access is revoked automatically.",
            "Accountant and property manager access expires on its end date, 90 days out unless renewed; the database refuses an expired grant immediately and the revocation is recorded.",
            "Helpers who can only view (an attorney or an observer) have no end date. A board admin can remove them at any time.",
            "These checks run daily. System revocations are recorded in the audit log and distinguishable from manual ones.",
            "A board admin can revoke any role immediately at any time.",
            "Once a person has no access and no ownership, their personal details can be removed entirely. See the Data Retention and Deletion Policy.",
          ]}
        />
      </PolicySection>

      <PolicySection title="Non-human authentication and secrets">
        <p>
          All traffic between browsers, the application, its database, and third parties is
          encrypted with TLS. Bank connections use Plaid-issued tokens, scoped to read-only
          transaction data. The elevated, non-user database credential is confined to four server
          entry points, each of which authenticates itself on every request: the daily bank sync
          and the daily email-reminder run (a dedicated secret), the email provider&rsquo;s
          delivery reports (a signed message) and the bank provider&rsquo;s status messages (a
          signed message). The email entry points can call six named functions and nothing
          else, and the bank status message can call one. Plaid
          access tokens are encrypted by the application before they are stored, with a key held
          only in the server&rsquo;s environment, in a database table no user role can read
          directly. They are reachable only through narrow functions that check the caller&rsquo;s
          authorization first, and even an administrator calling them receives only the
          encrypted value.
        </p>
      </PolicySection>

      <PolicySection title="Access architecture">
        <p>
          Walkup does not grant trust based on network location. There is no internal network or
          VPN: every request is authenticated, checked for completed MFA, and authorized row by
          row by the database, whether it comes from the application&rsquo;s own pages or directly
          against its API. This follows zero-trust principles: verify every request, least
          privilege, no implicit trust. It is not a formally certified zero-trust architecture:
          there is no device-posture check or identity-aware proxy in front of the vendors&rsquo;
          administrative dashboards, which rely on those vendors&rsquo; own controls plus the MFA
          requirements above.
        </p>
      </PolicySection>

      <PolicySection title="Audit logging and incident response">
        <p>
          Changes to access and to financial records are written to an append-only audit log
          that no role can edit, with the single exception is the removal of a former member&rsquo;s
          personal details, which scrubs those fields from the log while keeping the record of
          what happened. If a credential is exposed or unauthorized access is suspected: the
          affected credential is rotated at its source, the audit log and provider logs are
          reviewed for what was reached, any affected association is told what happened, and the
          root cause is fixed and recorded.
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
