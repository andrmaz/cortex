# Cortex on Claude.ai Free

The private Cortex connector exposes one read-only tool, `query_context`. It searches uploaded Documents under the signed-in User’s current Primary Department Policy and returns a Context Bundle and citations. Each evaluated query creates a Cortex Audit Log entry before Cortex returns a result. Hard Deny returns a reason with an empty Context Bundle and no citations.

## Stage the API

1. Deploy the Cortex API to a public HTTPS origin with a valid certificate and port 443. Anthropic’s cloud must be able to reach it, and the User’s browser must be able to open the OAuth pages. Route `/mcp/http`, both `/.well-known/oauth-*` metadata endpoints, `/authorize`, `/token` and `/mcp/oauth/*` to the same API. Pass through the `Authorization`, `WWW-Authenticate`, `Accept` and `MCP-Protocol-Version` headers. Use one API replica for the pilot because the authorization flow and single-use codes live in that process.
2. Set `CORTEX_MCP_PUBLIC_URL` to that HTTPS origin, for example `https://cortex.example.org`. This is the OAuth issuer. The resource audience and connector URL are that origin followed by `/mcp/http`.
3. Set `CORTEX_MCP_CLAUDE_CLIENT_ID` to the public client ID you want to enter in Claude, for example `cortex-claude-pilot`. This configures one registered client with the exact callback `https://claude.ai/api/mcp/auth_callback`. Leave the client secret field blank in Claude. Cortex advertises public-client authentication and requires S256 PKCE. The Google OAuth client secret belongs in the API environment.
4. Set `CORTEX_MCP_TOKEN_SECRET` to a separate random server secret of at least 32 bytes, for example the output of `openssl rand -base64 48`. Keep it out of the browser and Claude settings.
5. Register `https://cortex.example.org/mcp/oauth/google/callback` as an additional Authorized redirect URI on the Google Web OAuth client identified by `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Keep the existing Admin Web Google callback registered. Map the verified Workspace domain to the existing Organization ID in `GOOGLE_WORKSPACE_ORGANIZATIONS`, for example `example.org=<organization-id>`. Separate multiple mappings with commas. The pilot depends on [Workspace sign-in and enrollment](https://github.com/andrmaz/cortex/issues/94). Have the pilot User sign in to Cortex so their Google subject is enrolled, then have an Admin assign their Primary Department and activate a Policy that allows the upload Source.
6. Upload a pilot-safe Document as an Admin, such as a plain-text handbook with a fictional answer and a distinctive filename. Wait until ingestion completes.

Use a separate pilot Organization and content suitable for sharing with Claude. The connector sends the Policy-permitted content and citations to the User’s Claude chat. Configure the ingress to omit OAuth query strings, form bodies and credentials from access logs.

## Add, connect and reauthorize

Claude.ai Free supports one custom connector. Use a Claude.ai browser account with that slot available.

1. Open the **Connectors** page in Claude.ai. Select **+ Add**, then **Add custom connector**.
2. Enter `https://cortex.example.org/mcp/http` with your staging hostname, then select **Continue**.
3. Under **Sign-in method**, select **OAuth** and **Your own OAuth client**. Enter the registered Cortex client ID, leave the client secret blank, then select **Add**.
4. Choose **Connect**, select your enrolled Google Workspace identity, and select **Allow read access** on the Cortex consent page.
5. Start a chat. Open **+ → Connectors**, enable Cortex and ask Claude to use it to answer the fictional handbook question.

[Anthropic’s custom connector setup](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [Anthropic’s connector authentication guide](https://claude.com/docs/connectors/building/authentication).

Cortex issues an access token for one hour and requires a new browser authorization when it expires. Use **Connect** again from the Cortex connector entry. If Claude still shows the old connection, disconnect it and reconnect using the same client configuration. Restart the browser authorization if the API was restarted during sign-in, the browser step expired, or the one-minute authorization code expired. This pilot uses manual reauthorization.

Existing JWT callers can continue to use JSON `POST /mcp` with their existing credentials. Claude uses `POST /mcp/http` with its Cortex OAuth access token.

## Record the pilot result

Record the staging setup, date, Free plan, connector discovery, a successful chat invocation and the filename in the source citation. In the Admin Web Audit Log, match the invocation to the query, approximate time, citation references and Policy Decision. Record the decision and whether reconnecting after token expiry worked. Omit credentials, callback parameters, personal identifiers and private content from the evidence.

Local protocol verification runs with `pnpm --filter @cortex/api test src/mcp/mcp.e2e.spec.ts src/mcp/mcp.integration.spec.ts`. It uses the SDK against the running Nest HTTP server with synthetic Workspace identity and upload fixtures. The live Claude.ai Free walkthrough is pending.
