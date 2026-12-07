# Go Live: Lead Emails

Lead emails are off until the Worker has a Resend API key. Until then every finished request is saved
and shows on the owner's Leads screen (`/owner`, then Leads). Turning email on is one secret. No code
change and no new deploy of the site files is needed for steps 1 to 5.

Names only below. Never put a value in the repo, a commit, a PR or a chat.

## Before Email: One-Time Worker Setup

These three things make "never lose a lead" work. They are done once, in the Cloudflare deploy kit
(the kit is not in this public repo).

1. Create a KV namespace for leads and bind it to the Worker under the name `LEADS`.
   In the kit's wrangler config that is one more entry in `kv_namespaces` with `binding = "LEADS"`.
   It is separate from the `SITE` namespace that holds the static files.
2. Pass the Worker's `env` to the API handlers. A KV binding lives on `env`, not in `process.env`, so
   the adapter has to call `handler(req, res, { env })` for `/api/leads`, the same way it must for
   `/api/owner`.
3. Make sure `/api/leads` runs in the Worker itself, not proxied to another host, so it can reach
   the `LEADS` binding.

Check: `GET https://www.agrefining.com/api/leads?status=health` shows `"storage":"ready"`.
`"storage":"not_bound"` means step 1 or 2 is missing.

## Turn Email On

1. **Create the Resend account.** Dennis creates it himself at resend.com with his own email.
   Nobody else handles his password or sign-in codes.
2. **Verify the domain.** In Resend, add the domain `agrefining.com`. Resend lists the DNS records
   to add where the domain's DNS is managed. Expect these record types:
   - `TXT` at `resend._domainkey` (DKIM, required)
   - `MX` at `send` (bounce handling, required)
   - `TXT` at `send` (SPF, required)
   - `TXT` at `_dmarc` (DMARC, optional but recommended)

   None of these touch the existing mail records for `agrefining.com` itself, so Dennis's inbox keeps
   working. Wait until Resend shows the domain as verified.
3. **Create an API key** in Resend (sending access is enough).
4. **Add the key as a Worker secret** named `RESEND_API_KEY`.
   With the kit: `wrangler secret put RESEND_API_KEY`, or in the Cloudflare dashboard under the
   Worker's Settings, Variables and Secrets.
5. **Set the sender and recipients** as Worker secrets or variables:
   - `AG_LEAD_FROM_EMAIL`: the sender, for example `AG Refining <website@agrefining.com>`. It must be
     on a domain verified in Resend. Changing the sender later is only a change to this value.
   - `AG_LEAD_TO_EMAIL`: where requests go (defaults to `dennis@agrefining.com`).
   - `AG_LEAD_BCC_EMAIL`: optional copy list, comma separated.
6. **Check health.** `GET /api/leads?status=health` should show `"delivery":true`, `"missing":[]`
   and `"storage":"ready"`. `unsent_leads` is how many saved requests have not been emailed yet. `possible_spam` is how many
   were caught by the spam checks; those are kept, never emailed, and shown from the Possible Spam
   link on the Leads screen.
7. **Send one test lead.** Fill in `/sell` with a real phone and email of your own. Expect: the
   success screen, a "New Request" email to the owner address, and a "We've Received Your Request"
   email to the address you typed.
8. **Send the backlog.** Requests saved while email was off go to the owner once: automatically on
   the next request that comes in (up to 10 at a time), or right away from `/owner`, Leads, with the
   Email Me Saved Requests button. Each is marked sent and never repeats. Requests a
   visitor started but did not finish are included, labeled Unfinished Request, once they have
   been quiet for 30 minutes. Health should then show
   `"unsent_leads":0`.

## Names Used

| Kind | Name | Needed |
|---|---|---|
| KV binding | `LEADS` | Yes, for saved leads |
| Secret | `RESEND_API_KEY` | Yes, to send email |
| Secret or variable | `AG_LEAD_FROM_EMAIL` | Yes, once the domain is verified |
| Secret or variable | `AG_LEAD_TO_EMAIL` | Optional |
| Secret or variable | `AG_LEAD_BCC_EMAIL` | Optional |
| Secret | `OWNER_ACCESS_CODE` | Yes; the Leads screen sits behind it |
| Secret | `OWNER_COOKIE_SECRET` | Recommended |

## If Something Is Off

- Success screen shows but no email arrives: check health for `missing`, then the Resend dashboard
  for the send. The request is still on the Leads screen.
- The visitor sees "Online delivery is being set up": neither email nor storage is working. Check
  that `LEADS` is bound and `env` is passed.
- The Leads screen says "Leads Are Not Set Up Yet": the `LEADS` binding is not reaching `/api/leads`.
