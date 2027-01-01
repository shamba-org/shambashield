# Anchor webhook integration

This guide is for the anchor partner that sends cash-out status updates to ShambaShield.

**Scope:** local and Stellar Testnet only. No Mainnet. No real funds.

## Endpoint

The worker HTTP listener always starts for `GET /health`. The webhook route returns 503 until `ANCHOR_PROVIDER`, `ANCHOR_BASE_URL`, `ANCHOR_API_KEY`, and `ANCHOR_WEBHOOK_SECRET` are all set.

- Method: `POST`
- Path: `/webhooks/anchor`
- Local default URL: `http://127.0.0.1:3002/webhooks/anchor`
- Health check: `GET http://127.0.0.1:3002/health`
- Host and port: `WORKER_HTTP_HOST` and `WORKER_HTTP_PORT`

The default host is loopback, so another machine cannot reach it. For Testnet, give the partner the HTTPS URL that forwards to this path. Do not give the partner a plain HTTP URL on a public host. See [worker-hosting.md](runbooks/worker-hosting.md) for container and ingress setup.

## Headers

Send these headers on every webhook request:

| Header | Value |
| --- | --- |
| `Content-Type` | `application/json` |
| `x-anchor-timestamp` | Current Unix time in whole seconds, as text |
| `x-anchor-signature` | Hex HMAC-SHA256 signature. A leading `sha256=` is also accepted |

## Body

Send JSON with these three fields. Extra fields are ignored.

```json
{
  "claimId": "3e6c0aad-aaf5-42cd-baa5-95166db18b01",
  "externalId": "local-ext-1",
  "status": "completed"
}
```

| Field | Type | Rule |
| --- | --- | --- |
| `claimId` | string | The UUID sent in the original `POST /cashouts` request |
| `externalId` | string | The partner cash-out ID returned in `{ externalId, status }`. Must match the stored ID |
| `status` | string | Partner status text. See the mapping below |

The maximum body size is 64 KiB (65,536 bytes).

## Signature format

1. Take the exact raw request body bytes as UTF-8 text. Do not reformat the JSON after signing.
2. Build the signed text: `{timestamp}.{rawBody}`. The timestamp is the exact text sent in `x-anchor-timestamp`.
3. Compute HMAC-SHA256 with `ANCHOR_WEBHOOK_SECRET` as the key.
4. Encode the result as lowercase or uppercase hex, with or without the `sha256=` prefix.

Example with a placeholder secret:

```text
secret = ANCHOR_WEBHOOK_SECRET
timestamp = 1767225600
rawBody = {"claimId":"3e6c0aad-aaf5-42cd-baa5-95166db18b01","externalId":"local-ext-1","status":"completed"}
signedText = 1767225600.{"claimId":"3e6c0aad-aaf5-42cd-baa5-95166db18b01","externalId":"local-ext-1","status":"completed"}
signature = hex(HMAC_SHA256(secret, signedText))
```

Checks on the worker side:

- The timestamp must be within 5 minutes of the worker clock.
- The timestamp must be 1 to 12 digits.
- The signature must be 64 hex characters, with or without `sha256=`.
- The same signature is accepted once within the 5-minute window. A retry must use a new timestamp and a new signature.
- A missing or invalid header returns 401.

## Status mapping

The worker maps partner text to one stored status. Matching ignores case and surrounding spaces.

| Partner status text | Stored status |
| --- | --- |
| `pending`, `processing`, `queued` | `pending` |
| `paid`, `completed`, `success`, `settled` | `paid` |
| `failed`, `declined`, `error`, `cancelled` | `failed` |
| `reversed`, `refunded`, `recalled` | `reversed` |

Any other text returns 400 with `UNKNOWN_STATUS`.

## Status rules

A webhook can move a cash-out only in these ways:

| Current stored status | Allowed next status |
| --- | --- |
| `pending` | `pending`, `paid`, `failed`, `reversed` |
| `paid` | `paid`, `reversed` |
| `failed` | `failed` only |
| `reversed` | `reversed` only |

- Sending the same status again is allowed, so a partner retry with a new signature is safe.
- A blocked change returns 409 with `STATUS_CONFLICT`.
- A reversal changes only the cash-out row. The on-chain claim stays `confirmed` and is never paid twice.
- A webhook never changes the Stellar claim status.

## Responses

All responses are JSON.

Success:

```json
{
  "action": "updated",
  "claimId": "3e6c0aad-aaf5-42cd-baa5-95166db18b01",
  "externalId": "local-ext-1",
  "status": "paid"
}
```

Errors use `{ "error": "CODE" }`.

| HTTP code | Error code | Meaning | Partner action |
| --- | --- | --- | --- |
| 200 | none | Status updated, or the same status was sent again | Stop |
| 400 | `INVALID_JSON` | Body is not valid JSON | Fix the request. Do not retry |
| 400 | `INVALID_PAYLOAD` | Missing required field or `claimId` is not a UUID | Fix the request. Do not retry |
| 400 | `UNKNOWN_STATUS` | Status text is not in the mapping table | Fix the request. Do not retry |
| 401 | `INVALID_SIGNATURE` | Missing, stale, wrong, or replayed signature | Fix signing. If this was a retry, sign with a new timestamp |
| 404 | `NOT_FOUND` | Path is not `/webhooks/anchor` | Fix the URL. Do not retry |
| 404 | `CASHOUT_NOT_FOUND` | No cash-out exists for `claimId` | Check the IDs with ShambaShield operations |
| 405 | `METHOD_NOT_ALLOWED` | Method is not `POST` | Use `POST` |
| 409 | `EXTERNAL_ID_MISMATCH` | `externalId` does not match the stored cash-out | Check the ID with ShambaShield operations |
| 409 | `STATUS_CONFLICT` | Status change is blocked by the status rules | Alert ShambaShield operations. Do not retry blindly |
| 413 | `BODY_TOO_LARGE` | Body is larger than 64 KiB | Send only the three required fields |
| 500 | `INTERNAL_ERROR` | Worker could not read or save the update | Retry with a new timestamp and signature |
| 503 | `ANCHOR_NOT_CONFIGURED` | Worker has no anchor settings | Tell ShambaShield operations |

Retry only on 500 or a network timeout. Use a new timestamp and a new signature for each retry of the same body.
