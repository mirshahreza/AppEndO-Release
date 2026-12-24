# Messaging channels

Shard ID: `messaging-channels`. Context: [issue #51](https://github.com/mirshahreza/AppEndO-Platform/issues/51), [epic #83](https://github.com/mirshahreza/AppEndO-Platform/issues/83).

The platform sends a message to a person on a **channel**. A channel is an instance of one of four kinds, set up in one place, **Settings → Messaging channels** (blob `platformMessaging`, `src/server/services/messaging/messagingSettings.ts`), and known everywhere by the name the admin gave it.

| Kind | What it is | How many |
|---|---|---|
| `IN_APP` | A row in `base_user_notifications`; nothing outside the platform | exactly one, key `platform` |
| `EMAIL` | SMTP through `nodemailer`; each email channel has its own SMTP server | many |
| `PUSH` | Firebase Cloud Messaging (`firebase-admin`); one channel is one mobile app | many |
| `HTTP` | An HTTP request the admin sets up: GET (a webhook, data in the URL) or POST / PUT (an API call with a body) | many |

**SMS is not a kind of its own.** At customer level SMS has no common protocol (SMPP is for operators and aggregators); every SMS service has its own HTTP API, some GET, some POST with JSON. An SMS service is an HTTP channel. Webhooks and API calls are the same channel kind and differ only in method, body and success rule.

**ID:** `messaging-channels.four-kinds`

## Channel instances and keys

Every channel has `kind`, `key`, `name`, `enabled`, `lastTest` and the fields of its kind. Contract: `MessagingChannelConfig` in `src/shared/api/contracts/messaging/types.ts`; the stored blob is `PlatformMessagingConfig` (`version: 2`, `channels[]`, `defaults`, `sms`).

- **Key.** 8 random lowercase letters and digits, fixed after create, never shown as the main label. The in-app channel, and the email and push channels a fresh install or the #83 migration starts with, use the key `platform`.
- **Dispatch key** `<KIND>:<key>`, for example `EMAIL:platform` or `HTTP:k3h9x0pa`. Senders, the send API and the ledger (`base_user_message_dispatches.channel`, 16 characters) all use it; the longest, `IN_APP:` + 8, fits. History stores the key and shows the current name, so a rename does not break it.
- **Name.** Required and unique among all channels (case-insensitive).
- **Defaults.** Automatic sends never name a channel in code. `defaults.email` is the email channel a notification preference of `EMAIL` uses, `defaults.push` the push channel for automatic push, `sms.channelKey` (plus prefix routes) the HTTP channel `sendSms` uses. The first email or push channel added becomes that kind's default; deleting a channel clears a default or route that used it.
- **Older blobs.** A blob saved before #83 (no `version: 2`) is not read: the defaults apply and a warning is logged until `npm run messaging:migrate-channels` runs (`scripts/migrations/messaging-channels/migrate-to-channel-instances.ts`). The script rewrites the blob, moves the push service account to the `PUSH:platform` channel, and rewrites ledger rows `IN_APP`, `EMAIL`, `PUSH` to `<KIND>:platform`. It is safe to run twice.

**ID:** `messaging-channels.instances`

### Email channels and SMTP

Each email channel holds its own SMTP server: `smtp` = `{ host, port, secure, user, fromEmail, fromName }` (`secure` true is implicit TLS, usually 465; false is STARTTLS, usually 587). The password is in the credential vault (owner type `platform_messaging_email`, owner id = key), never in the blob or an API response (the view shows `hasPassword`); an empty password on update keeps the stored one and `clearPassword: true` removes it. A channel without a host only logs emails. There is no separate Settings → Email / SMTP section.

`sendEmail({ to, subject, text, html?, channelKey? })` (`src/server/services/email/email.service.ts`) sends on the named email channel, else on the default one; password recovery, verification, notification digests and notification preferences use the default; the workflow action `communication.email-send` takes an optional `channelKey` (an email channel key; one that names no email channel fails with `EMAIL_CHANNEL_NOT_FOUND`) and uses the default without it. With no email channel, or one switched off, the email is only logged. The install wizard's email step puts its SMTP into the default email channel (creating "Email" when there is none). The #83 migration script moves the old Email / SMTP section into the default email channel.

### The Settings section

`src/features/settings/components/messaging/` (section id `messaging`). One list, grouped by kind (in-app, email, push, HTTP). **Add channel** opens a two-step wizard: the kind, then the name, on/off and the fields of that kind (`ChannelEditorDialog`); each group also has its own Add button that starts at step two. Row actions: **Make default** (email and push) or **Use for SMS** (HTTP channels that send to mobile), **Test**, **Edit**, **Delete** (not the in-app channel). The HTTP group has **SMS routing rules** (the default SMS channel and the prefix routes); **Test** opens the test send with that channel picked in the same channel tree; more channels can be added, and the dialog asks for one target per kind of target they need (mobile, email, FCM topic, user id). Every test sends a real message and shows each service's answer. Saving happens per action, never through the page footer. Client hooks: `src/shared/api/queries/messagingSettings.ts`.

## HTTP channels

Contract: `HttpChannelConfig`; validation `parseHttpChannelInput` (`normalizers.ts`), called through `parseMessagingChannelInput`.

- **Request.** `method` (GET, POST, PUT), `urlTemplate`, `headers[]` (`name` + `valueTemplate`), `bodyFormat` (`none`, `json`, `form`; GET has none) and `bodyTemplate`.
- **Placeholders** (the only ones allowed; any other is refused on save): `{recipient.mobile}`, `{recipient.email}`, `{recipient.username}`, `{recipient.id}`, `{title}`, `{body}`, `{href}`, and `{secret.<name>}` for each of the channel's own secrets. Values are escaped for where they go: URL-encoded in the URL and in a form body, JSON-string-escaped in a JSON body (the template writes the quotes), CR/LF removed in headers. A JSON body must still parse after filling.
- **Secrets.** `secrets[]` of `{ name, value }`; names are letters, digits and underscore, up to 24 characters. Values live in the credential vault (owner type `platform_messaging_http`, owner id = key), never in the blob, never in an API response (the view shows `hasValue`). An empty value on update keeps the stored one; a secret left out of the list is deleted. Deleting a channel deletes its secrets.
- **Recipient field.** `mobile`, `email` or `none`: a recipient without that field cannot get a message on the channel (`RECIPIENT_NO_MOBILE` / `RECIPIENT_NO_EMAIL`).
- **Success.** HTTP 2xx, and when `success.jsonPath` is set (dot-separated, for example `return.status`), that response field equals `success.equals` as text. Many SMS services answer HTTP 200 with the error in the body.
- **Timeout.** `timeoutMs`, 1–30 s, default 10 s.
- **Safety.** The URL goes through the same SSRF guard as the workflow webhook action (`validateMcpRemoteUrl` + `createSsrfGuardedFetch`: no private or loopback addresses, no redirects). Secret values are replaced by `***` in results, errors, the outbox and the ledger.

**ID:** `messaging-channels.http-channel`

## Automatic sends

Code never names a channel instance by a hardcoded key. Automatic sends use the defaults: a notification preference of `EMAIL` (and its digest) goes to `defaults.email` and the ledger stores that instance key (`EMAIL:<key>`); `IN_APP` is `IN_APP:platform`. A push sent without a channel uses `defaults.push`; with no default push channel, nothing is sent (`responseStatus: 'no_channel'`). SMS uses `sms.channelKey` and its prefix routes. A caller that must pick a channel passes its key: `sendEmail({ channelKey })`, `sendPushNotification({ channelKey })`, the workflow email action's `channelKey`, or dispatch keys on the send API.

**Email of a notification.** A preference row of an event type with channel `EMAIL` sends the email instead of the panel row. The row with event type `*` (`ALL_NOTIFICATIONS_EVENT_TYPE`) covers every event type without its own row, packages included: the panel row stays and an email copy goes too, at once or in the daily digest. The user sets it in the inbox toolbar (**Notification settings**, `NotificationEmailDrawer.tsx`). The email carries the full address of the notification's `href` when that is a path of this application. `sendEmail` escapes `text` for the HTML part; only an explicit `html` is sent as markup. An email that was only logged (no SMTP host) counts as failed, never as sent.

**ID:** `messaging-channels.automatic-defaults`

## Push

Each push channel is one mobile app: its Firebase service account JSON is pasted in the channel form and kept in the vault (owner type `platform_messaging_push`, owner id = the channel key); only `project_id` and `client_email` are shown back, and an empty field on edit keeps the stored one. Each channel has its own Firebase app (`firebaseMessagingClient.ts`). A user's push target is the FCM topic named by their mobile number inside the channel's topic namespace (default `appendo`). `sendPushNotification` takes a `channelKey`; without one it uses the default push channel. Registering web browsers for push (FCM tokens, VAPID, service worker) is out of scope.

## Where a send goes, and when nothing goes out

- **Development** (`NODE_ENV` development or test): HTTP channels append the request to `logs/messaging-outbox.ndjson` and push only logs. A Settings **test send** always goes out for real.
- **`APPENDO_OUTBOUND_MESSAGES=0`**: push and HTTP channels never send, not even a test send. `appendo run-local` sets it, so a production copy on a developer machine sends nothing.
- **A channel switched off** in Settings is not offered to senders and is refused on send.

**ID:** `messaging-channels.outbound-guard`

## APIs

All admin-only. Chat descriptions in `settings-read.routes.descriptions.ts`, `settings-admin.routes.descriptions.ts` and `admin-tools.routes.descriptions.ts`; creating and editing a channel is `chat-excluded` because the body carries secrets.

| Method | Path | Does |
|---|---|---|
| GET | `/api/settings/messaging` | The settings view: `channels[]` (secrets as `hasValue` only, push credential summary, email `smtpConfigured`), `defaults`, `sms` |
| PUT | `/api/settings/messaging` | `defaultEmail`, `defaultPush` (instance keys, `""` for none), `sms` (`{ channelKey, prefixRoutes[] }`); fields left out keep their value |
| POST | `/api/settings/messaging/channels` | Adds a channel: `{ kind: EMAIL \| PUSH \| HTTP, name, enabled, … }` |
| PUT | `/api/settings/messaging/channels/:kind/:key` | Replaces a channel's config (the kind cannot change) |
| DELETE | `/api/settings/messaging/channels/:kind/:key` | Deletes it and its secrets (not the in-app channel) |
| POST | `/api/settings/messaging/test` | `{ channel: '<KIND>:<key>', to: { userId } \| { mobile } \| { email } \| { topic }, title?, body? }` → `{ ok, status, responseSnippet, durationMs, error }`; kept as the channel's `lastTest` |
| GET | `/api/user-message-dispatches/channels?recipientUserId=` | Switched-on channels, each with `channel`, `kind`, `name`, `available` and `reason` for that recipient |

## Sending

`dispatchNotificationExplicitChannels` (`notificationDispatch.ts`) sends an operator message on every listed channel. Each channel runs on its own, writes its own ledger row (`base_user_message_dispatches`, `channel` = the dispatch key) and returns its own result `{ channel, name, ok, errorCode, safeMessage }`; one failing channel does not stop the others. A per-user notification preference (`dispatchNotification`) still targets only in-app or email; email means the default email channel, and with none (or it switched off) the message goes in-app as `fallback_in_app`.

**Send message (admins).** `POST /api/user-message-dispatches/send` takes `channels` (dispatch keys; default `IN_APP:platform`). It checks **every** channel against `listMessagingChannelOptions` for that recipient before anything goes out: a channel that is off or unknown is `400 CHANNEL_DISABLED`; one the person cannot be reached on is `400 RECIPIENT_FIELD_MISSING`; one not set up (SMTP, push credential) is `400 CHANNEL_NOT_CONFIGURED`. Then it answers `201 { results }`, one result per channel.

The dialog is `src/shared/notifications/SendMessageDialog.tsx`. It opens from the **Send message** row action in the users list and from the **Send message** button in the profile modal footer (`UserFormModal`), with the recipient fixed. It lists the channels by name from `GET /api/user-message-dispatches/channels?recipientUserId=` in the shared channel tree (`src/shared/notifications/MessagingChannelTreePicker.tsx`): one group per kind (in-app, email, push, HTTP), a group checkbox that picks or clears every usable channel of that kind, and a count of how many are picked. At least one channel is required; a channel that cannot reach the person is disabled with the reason. After sending, each channel's result stays on screen.

The ledger filter takes a kind (`EMAIL` matches every email channel) or one dispatch key; the inbox labels a row by its kind.

## SMS from code

SMS is an HTTP channel; there is no separate SMS gateway, `settings.json` block or `SMS_*` variable. The HTTP channel marked **Use for SMS** (`sms.channelKey`) carries SMS that platform and package code send (such as a registration text); **SMS routing rules** add prefix routes:

- `channelKey`: the default SMS channel, or null when SMS is not set up.
- `prefixRoutes[]`: `{ prefix, channelKey }`. A number starting with `prefix` (an optional `+` and 1–8 digits) goes out on that channel instead. The longest matching prefix wins; at most 20. Use it when a provider needs a different URL or parameter per operator: make one HTTP channel per variant.

Every channel named there must exist and have recipient field `mobile`; the save is refused with `400 SMS_ROUTING_INVALID` otherwise, and a channel that is deleted or no longer sends to mobile drops out of the routing.

Code sends with `sendSms({ to, message })` (`src/server/services/messaging/sendSms.ts`). A trusted package server module imports it as `appendo-host:src/server/services/messaging/sendSms.ts`. It never throws: it returns the HTTP channel's result (`ok`, `status`, `responseSnippet`, `durationMs`, `error`) plus `channelKey` and `channelName`. The message goes in `{body}`; `{title}` and `{href}` are empty. Development mode and `APPENDO_OUTBOUND_MESSAGES=0` write to the outbox file instead, as for any HTTP channel.

Staff-triggered SMS routes of a package keep the `staff-sms` rate-limit group (`apiExposure.ts`).
