# Embota backend

Clerk issues the session. Public functions use its subject as the owner. Workflows carry that owner through internal steps. Every asset is private to a book prefix. Signed read links expire after ten minutes. The browser refreshes links before expiry.

The workflow pauses for cast approval, optional storyboard review and draft review. The workpool permits four concurrent steps. Every saved model result has a workflow operation ID so that replay can reuse the result. A provider can still charge for a call that fails before its result is saved.

## Vertex authentication

For local use, select a Vertex project and configure Application Default Credentials. For hosted use, set up a dedicated workload identity pool and OIDC provider. Use the deployment's HTTPS site URL as issuer. Map the subject and require an exact subject match. Set the allowed audience to the full provider resource starting with `//iam.googleapis.com/`.

Grant only that subject the Workload Identity User role on a dedicated service account. Grant the service account only `aiplatform.endpoints.predict` in the billing project. Enable the Vertex AI, Security Token Service and IAM Credentials APIs.

Generate an RSA signing key pair with a key ID of `studio`. Upload only the public JSON Web Key Set to the provider. Store the private JSON Web Key as the `key` field of `VERTEX_FEDERATION` in the matching Convex deployment. Include the provider `issuer`, `audience`, expected `subject` and service account `email` in the same JSON object. The server signs short-lived identity assertions and exchanges them for access tokens. Rotate the key pair when changing deployments. Keep production credentials and providers separate.

## Operations

Use the [root setup guide](../../../README.md) for environment variables. Use `bun run test` from the backend workspace to exercise authorization and workflow behavior locally. The tests use the real workflow and rate limiter components with in-memory substitutes for cloud storage and model responses.
