import { IdentityPoolClient, OAuth2Client } from "google-auth-library";
import { importJWK, SignJWT } from "jose";
import { z } from "zod";

const federation = z.object({
  issuer: z.url(),
  audience: z.string().startsWith("//iam.googleapis.com/projects/"),
  email: z.string().email().endsWith(".iam.gserviceaccount.com"),
  subject: z.string().min(1),
  key: z.object({
    kty: z.literal("RSA"),
    n: z.string(),
    e: z.string(),
    d: z.string(),
    p: z.string(),
    q: z.string(),
    dp: z.string(),
    dq: z.string(),
    qi: z.string(),
  }),
});
export function vertexAuth() {
  const config = process.env.VERTEX_FEDERATION;
  if (config) {
    const { issuer, audience, email, subject, key } = federation.parse(
      JSON.parse(config),
    );
    return {
      authClient: new IdentityPoolClient({
        audience,
        subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
        service_account_impersonation_url:
          "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" +
          email +
          ":generateAccessToken",
        scopes: ["https://www.googleapis.com/auth/cloud-platform"],
        subject_token_supplier: {
          async getSubjectToken() {
            return new SignJWT({})
              .setProtectedHeader({ alg: "RS256", kid: "studio" })
              .setIssuer(issuer)
              .setSubject(subject)
              .setAudience(audience)
              .setIssuedAt()
              .setExpirationTime("5m")
              .sign(await importJWK(key, "RS256"));
          },
        },
      }),
    };
  }
  const token = process.env.GOOGLE_OAUTH_ACCESS_TOKEN;
  if (token) {
    const authClient = new OAuth2Client();
    authClient.setCredentials({ access_token: token });
    return { authClient };
  }
  return undefined;
}
