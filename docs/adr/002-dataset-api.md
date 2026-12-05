# ADR-002: A versioned dataset API, keyed by SRD version

## Decision

The SRD data is published as static JSON and JSON Schema at `/api/v1/<srd version>/`, following
SU-SRD's dataset API (`/api/v1/`, additive only, schema from zod, content hashes in a manifest) with
one change: the SRD version is a path segment, so every data version is tied to one SRD version.
Spec: [dataset-api.md](../architecture/dataset-api.md).

## Not done

- **No npm package.** SU-SRD published `salvageunion-reference` to npm and then stopped; the API
  serves the same data with the attribution inside every file, and needs no release process.
- **No query Worker.** Every file is pre-rendered; add a Worker only for a query static files cannot answer.
