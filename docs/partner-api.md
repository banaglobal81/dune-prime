# Stay card partner API

For developers of a platform that accepts Dune Prime stay cards. Your server calls this API; never
call it from a browser or an app, because your key must stay secret.

A redemption moves the whole remaining balance of a card to your platform, in two steps: you send
the card's serial number, we email a 6-digit code to the buyer, and you send the code back. Approval
is immediate. An approved redemption cannot be undone through this API, and the card can no longer
be refunded.

## Quick start

```sh
# 1. Start: we email a 6-digit code to the card's buyer
curl -X POST https://dunepr.com/api/partner/v1/redemptions/ \
  -H "Authorization: Bearer $DUNE_PRIME_KEY" \
  -H "Content-Type: application/json" \
  -d '{"serial":"DP-AB23-CD45-EF67"}'

# 2. Confirm: your customer reads you the code from the email
curl -X POST https://dunepr.com/api/partner/v1/redemptions/<redemptionId>/confirm/ \
  -H "Authorization: Bearer $DUNE_PRIME_KEY" \
  -H "Content-Type: application/json" \
  -d '{"code":"482913","reference":"your-order-1234"}'
```

Keep the key in your server's secret storage, never in code, a repository, a browser or an app.

## Basics

- Base address: `https://dunepr.com/api/partner/v1/`
- Header on every request: `Authorization: Bearer <your key>`. Dune Prime gives you the key.
- Requests and answers are JSON (`Content-Type: application/json`). Keep the trailing slashes.
- Amounts are whole US cents (`"amount": 50000` is USD 500.00).
- Serial numbers look like `DP-XXXX-XXXX-XXXX`. Case, spaces and dashes are ignored.

## 1. Start: `POST redemptions/`

```json
{ "serial": "DP-AB23-CD45-EF67" }
```

`201`:

```json
{
  "redemptionId": "0b8e…",
  "status": "pending",
  "amount": 50000,
  "currency": "usd",
  "expiresAt": "2027-01-05T10:10:00.000Z"
}
```

`amount` is the balance now. The code goes to the buyer's email, is valid until `expiresAt`
(10 minutes) and replaces any earlier code for the card. A card accepts 5 starts an hour and 10 in
24 hours.

## 2. Confirm: `POST redemptions/{redemptionId}/confirm/`

```json
{ "code": "482913", "reference": "your-order-1234" }
```

`reference` is your own identifier (1 to 100 characters). `200`:

```json
{
  "redemptionId": "0b8e…",
  "status": "approved",
  "serial": "DP-AB23-CD45-EF67",
  "amount": 50000,
  "currency": "usd",
  "reference": "your-order-1234",
  "approvedAt": "2027-01-05T10:03:12.000Z"
}
```

Credit your customer with the `amount` of this answer, which can differ from the one at the start.
A code allows 5 attempts. Approval also cancels the buyer's date requests still waiting at Dune Prime.

## 3. Look up: `GET redemptions/{redemptionId}/`

An approved redemption returns the object of step 2. Otherwise it returns the object of step 1, with
`status` `pending` or `expired` (no `serial`, `reference` or `approvedAt`). If you get no answer to a
confirmation, look it up before doing anything else. Repeating an approved confirmation with the
same code returns the same result and moves no money twice.

## Errors

Your key allows 60 requests a minute; past that, the `429` answer has a `Retry-After` header in
seconds. A wrong content type or a body over 4 KB is `invalid_request`.

`{ "error": "<code>" }` with:

| HTTP | `error`            | Meaning                                                                     |
| ---- | ------------------ | --------------------------------------------------------------------------- |
| 400  | `invalid_request`  | The body is not as described                                                |
| 401  | `unauthorized`     | Missing, unknown, replaced or suspended key                                 |
| 404  | `not_found`        | No such card or redemption (a redemption is visible only to you)            |
| 409  | `card_unavailable` | No balance, expired, fully refunded or disputed, or a refund is in progress |
| 410  | `expired`          | The code is no longer valid: start again                                    |
| 422  | `wrong_code`       | Wrong code                                                                  |
| 429  | `too_many`         | Too many requests, starts for this card or attempts for this code           |
| 502  | `email_failed`     | The code could not be emailed: start again later                            |
| 503  | `unavailable`      | Try again later                                                             |

## Before you go live

- Credit your customer only after the `approved` answer of step 2, and with that answer's `amount`.
- Store `redemptionId` and your `reference` for every start, so a lost answer can be looked up.
- Treat `429` as "wait": respect `Retry-After`. Do not retry `card_unavailable` or `wrong_code`
  automatically.
- Your key belongs to your company alone. If it may have leaked, tell us at once: we replace it and
  the old key stops within seconds. We may also suspend a key, after which every request is `401`.
- Questions, key replacement and problems: hello@dunepr.com.
