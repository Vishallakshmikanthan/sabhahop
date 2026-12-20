import { createPublicKey, verify } from "node:crypto";
import {
  CognitoIdentityProviderClient,
  SignUpCommand,
  ConfirmSignUpCommand,
  ResendConfirmationCodeCommand,
  InitiateAuthCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { Fault } from "./commerce";

export type Principal = {
  actor: string;
  email: string;
  name: string;
  admin: boolean;
};

type Jwk = Record<string, unknown> & { kid?: string; alg?: string };
let jwksCache: { fetchedAt: number; keys: Jwk[] } | null = null;

function cognitoConfig() {
  const poolId = process.env.COGNITO_USER_POOL_ID || "";
  const clientId = process.env.COGNITO_CLIENT_ID || "";
  const region =
    process.env.COGNITO_REGION ||
    poolId.split("_")[0] ||
    process.env.AWS_REGION ||
    "ap-south-1";
  return { poolId, clientId, region };
}

export function isCognitoConfigured() {
  const { poolId, clientId } = cognitoConfig();
  return !!(poolId && clientId);
}

function adminEmails() {
  return new Set(
    (process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

async function fetchJwks(issuer: string): Promise<Jwk[]> {
  if (jwksCache && Date.now() - jwksCache.fetchedAt < 3600_000)
    return jwksCache.keys;
  const res = await fetch(issuer + "/.well-known/jwks.json", {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Fault("Authentication service unavailable", 503);
  const data = (await res.json()) as { keys: Jwk[] };
  jwksCache = { fetchedAt: Date.now(), keys: data.keys || [] };
  return jwksCache.keys;
}

export async function verifyCognitoToken(
  authHeader?: string,
): Promise<Principal | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) throw new Fault("Invalid session token", 401);
  const { poolId, clientId, region } = cognitoConfig();
  if (!poolId || !clientId)
    throw new Fault("Authentication not configured", 503);
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${poolId}`;

  let header: { kid?: string; alg?: string };
  let payload: Record<string, any>;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Fault("Malformed session token", 401);
  }
  if (header.alg !== "RS256" || !header.kid)
    throw new Fault("Unsupported token algorithm", 401);

  let keys = await fetchJwks(issuer);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    jwksCache = null;
    keys = await fetchJwks(issuer);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Fault("Unknown signing key", 401);

  const pub = createPublicKey({ key: jwk as never, format: "jwk" });
  const ok = verify(
    "RSA-SHA256",
    Buffer.from(parts[0] + "." + parts[1]),
    pub,
    Buffer.from(parts[2], "base64url"),
  );
  if (!ok) throw new Fault("Invalid token signature", 401);

  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== issuer) throw new Fault("Invalid token issuer", 401);
  if (payload.token_use !== "id") throw new Fault("ID token required", 401);
  if (payload.aud !== clientId) throw new Fault("Invalid token audience", 401);
  if (typeof payload.exp !== "number" || payload.exp <= now)
    throw new Fault("Session expired. Please sign in again.", 401);

  const email = String(payload.email || "").toLowerCase();
  const groups: string[] = Array.isArray(payload["cognito:groups"])
    ? payload["cognito:groups"]
    : [];
  return {
    actor: String(payload.sub),
    email,
    name: String(payload.name || email.split("@")[0] || "Attendee"),
    admin:
      groups.includes("platform-admin") ||
      (email !== "" && adminEmails().has(email)),
  };
}

let cognitoClient: CognitoIdentityProviderClient | null = null;
function client() {
  if (!cognitoClient) {
    cognitoClient = new CognitoIdentityProviderClient({
      region: cognitoConfig().region,
    });
  }
  return cognitoClient;
}

function mapCognitoError(err: unknown): never {
  const name = (err as { name?: string })?.name || "";
  const msg = (err as { message?: string })?.message || "Authentication failed";
  if (name === "NotAuthorizedException")
    throw new Fault("Incorrect email or password.", 401);
  if (name === "UserNotConfirmedException")
    throw new Fault(
      "Please verify your email with the 6-digit code first.",
      403,
    );
  if (name === "UsernameExistsException")
    throw new Fault("An account with this email already exists.", 409);
  if (name === "InvalidPasswordException")
    throw new Fault(
      "Password must be at least 8 characters with upper, lower, and a number.",
      400,
    );
  if (name === "CodeMismatchException" || name === "ExpiredCodeException")
    throw new Fault("Invalid or expired verification code.", 400);
  if (name === "LimitExceededException" || name === "TooManyRequestsException")
    throw new Fault("Too many attempts. Please wait a minute and retry.", 429);
  throw new Fault(msg, 400);
}

export async function handleAuthRoute(path: string, body: Record<string, any>) {
  const { clientId } = cognitoConfig();
  if (!clientId) throw new Fault("Authentication is not configured", 503);
  try {
    if (path === "/auth/signup") {
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      const password = String(body.password || "");
      const name = String(body.name || "").trim() || email.split("@")[0];
      if (!email.includes("@") || password.length < 8)
        throw new Fault(
          "Provide a valid email and a password of at least 8 characters.",
          400,
        );
      const out = await client().send(
        new SignUpCommand({
          ClientId: clientId,
          Username: email,
          Password: password,
          UserAttributes: [
            { Name: "email", Value: email },
            { Name: "name", Value: name },
          ],
        }),
      );
      return {
        confirmed: !!out.UserConfirmed,
        email,
        destination: out.CodeDeliveryDetails?.Destination || email,
      };
    }
    if (path === "/auth/confirm") {
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      const code = String(body.code || "").trim();
      if (!email || !code)
        throw new Fault("Email and verification code are required.", 400);
      await client().send(
        new ConfirmSignUpCommand({
          ClientId: clientId,
          Username: email,
          ConfirmationCode: code,
        }),
      );
      return { confirmed: true, email };
    }
    if (path === "/auth/resend") {
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      if (!email) throw new Fault("Email is required.", 400);
      await client().send(
        new ResendConfirmationCodeCommand({
          ClientId: clientId,
          Username: email,
        }),
      );
      return { sent: true };
    }
    if (path === "/auth/login") {
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      const password = String(body.password || "");
      if (!email || !password)
        throw new Fault("Email and password are required.", 400);
      const out = await client().send(
        new InitiateAuthCommand({
          ClientId: clientId,
          AuthFlow: "USER_PASSWORD_AUTH",
          AuthParameters: { USERNAME: email, PASSWORD: password },
        }),
      );
      const res = out.AuthenticationResult;
      if (!res?.IdToken) throw new Fault("Sign-in incomplete.", 401);
      const user = await verifyCognitoToken("Bearer " + res.IdToken);
      return {
        idToken: res.IdToken,
        refreshToken: res.RefreshToken,
        expiresIn: res.ExpiresIn,
        user,
      };
    }
    if (path === "/auth/refresh") {
      const refreshToken = String(body.refreshToken || "");
      if (!refreshToken) throw new Fault("Refresh token required.", 401);
      const out = await client().send(
        new InitiateAuthCommand({
          ClientId: clientId,
          AuthFlow: "REFRESH_TOKEN_AUTH",
          AuthParameters: { REFRESH_TOKEN: refreshToken },
        }),
      );
      const res = out.AuthenticationResult;
      if (!res?.IdToken) throw new Fault("Session expired.", 401);
      const user = await verifyCognitoToken("Bearer " + res.IdToken);
      return {
        idToken: res.IdToken,
        expiresIn: res.ExpiresIn,
        user,
      };
    }
  } catch (err) {
    if (err instanceof Fault) throw err;
    mapCognitoError(err);
  }
  throw new Fault("Unknown auth route", 404);
}
