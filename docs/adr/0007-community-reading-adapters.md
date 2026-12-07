# Community reading adapters

## Context

Reading integrations need the same local events regardless of their publisher. Existing Booklane Labs integrations verify the bytes approved by a desktop build. Declarative themes and commands need neither execution nor reading data.

## Decision

Community code is off by default. Installing a signed adapter is separate from enabling it. The signature establishes continuity for a publisher key and plugin ID. The user's grant authorizes specific event types, fields, and one HTTPS endpoint. Permissions apply to the signed revision shown at approval. Updates retain consent only when the publisher and destination stay the same and the requested events and fields remain within the old grant.

Run community code as WebAssembly in a dedicated worker with fixed memory, a deadline, and a single memory import. Use host-owned outbound delivery with public-address resolution, TLS, and no redirects. Revoking enablement cancels pending work. The local catalog is authoritative and produces events after successful operations.

The official Hardcover adapter uses the host's review and apply flow. Metadata authorization and reading scopes are independent decisions in the UI. Reading status changes require an explicit direction per book. The service matches ISBN editions and validates the account and status again before applying.

## Consequences

The public adapter interface supports best-effort outbound events without exposing files, Electron IPC, tokens, or a generic network API. Integrations that need OAuth or import capabilities require a separate host contract. First-party plugin pins continue to verify release bytes without granting capability to community packages.
