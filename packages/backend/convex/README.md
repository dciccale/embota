# Embota backend

Clerk identifies the person who signs in. The studio creates a personal workspace through `@clipin/convex-teams` on first sign-in. Book creation also provisions it for direct API clients. The server verifies ownership and membership and resolves the workspace from the session. Clients cannot select another workspace.

The workspace owns books, characters, pages, versions, exports and usage. Each workflow records who started it. R2 keys use `workspaces/<workspaceId>/books/<bookId>/`. Signed read links expire after ten minutes. The browser refreshes links before expiry.

The signed Clerk deletion webhook closes the personal team and schedules removal of its books and files. Embota keeps the deleted Clerk subject to prevent stale sessions from creating another workspace. It never uses authorship to select books for deletion.

This schema requires workspace IDs. Before upgrading an installation with user-owned books, finish active workflows, migrate existing records and copy their R2 objects to the workspace paths. Empty installations need no data migration.

The workflow pauses for cast approval, optional storyboard review and draft review. The workpool permits four concurrent steps. Every saved model result has a workflow operation ID so that replay can reuse the result. A provider can still charge for a call that fails before its result is saved.

## Vertex authentication

For local use, select a Vertex project and configure Application Default Credentials. For hosted use, set up a dedicated workload identity pool and OIDC provider. Use the deployment's HTTPS site URL as issuer. Map the subject and require an exact subject match. Set the allowed audience to the full provider resource starting with `//iam.googleapis.com/`.

Grant only that subject the Workload Identity User role on a dedicated service account. Grant the service account only `aiplatform.endpoints.predict` in the billing project. Enable the Vertex AI, Security Token Service and IAM Credentials APIs.

Generate an RSA signing key pair with a key ID of `studio`. Upload only the public JSON Web Key Set to the provider. Store the private JSON Web Key as the `key` field of `VERTEX_FEDERATION` in the matching Convex deployment. Include the provider `issuer`, `audience`, expected `subject` and service account `email` in the same JSON object. The server signs short-lived identity assertions and exchanges them for access tokens. Rotate the key pair when changing deployments. Keep production credentials and providers separate.

## Operations

Use the [root setup guide](../../../README.md) for environment variables. Use `bun run test` from the backend workspace to exercise authorization and workflow behavior locally. The tests use the real teams, workflow and rate limiter components with in-memory substitutes for cloud storage and model responses.
