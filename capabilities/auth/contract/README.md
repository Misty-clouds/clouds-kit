# auth.http/v1 contract

Every auth client (NestJS server, Next.js hooks, Flutter repository) is written against these
routes and the fixtures in `fixtures/`. A fixture change is a contract change: update every module
in the same release.

Routes are mounted under the module's `route` option (default `auth`). Responses are bare payloads;
errors are JSON `{ statusCode, message, fieldErrors? }`.

| Method and path | Body | Success | Errors |
| --- | --- | --- | --- |
| `POST /auth/register` | `register-input.json` | `201` session | `400` validation (`validation-error.json`), `409` email already registered |
| `POST /auth/login` | `login-input.json` | `200` session | `400` validation, `401` wrong email or password (one message for both) |
| `GET /auth/me` | — | `200` user (`user.json`) | `401` not signed in |
| `POST /auth/logout` | — | `204`, clears the cookie | — |

**Sessions.** `session` in the request body chooses how the client holds the session:

- `"cookie"` (default, browsers): the API sets an httpOnly, `SameSite=Lax` cookie and the response
  carries `token: null` (`session-cookie.json`). Browser JavaScript never sees the token.
- `"bearer"` (native apps): the response carries the token (`session-bearer.json`); the client
  sends `Authorization: Bearer <token>` and stores the token itself.

The API accepts either on every request. Tokens are signed (HMAC-SHA256) and expire at `expiresAt`.

**Validation.** `email` is trimmed and lower-cased and must look like an address; `password` is 8–200
characters; `name` (register only) is 1–100 characters after trimming.
