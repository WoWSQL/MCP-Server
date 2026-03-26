/** Parsed from MCP server URL query string (Supabase-style). */
const DEFAULT_FEATURES = [
    "account",
    "database",
    "docs",
];
export function parseMcpQuery(searchParams) {
    const projectRef = searchParams.get("project_ref") || searchParams.get("project_id");
    const readOnly = searchParams.get("read_only") === "true" || searchParams.get("read_only") === "1";
    const raw = searchParams.get("features");
    const features = new Set();
    if (raw) {
        for (const f of raw.split(",").map((s) => s.trim().toLowerCase())) {
            if (f === "account" || f === "database" || f === "docs" || f === "storage") {
                features.add(f);
            }
        }
    }
    else {
        for (const f of DEFAULT_FEATURES) {
            features.add(f);
        }
    }
    if (!features.has("storage")) {
        /* optional */
    }
    return {
        projectRef: projectRef && projectRef.trim() ? projectRef.trim() : null,
        readOnly,
        features,
    };
}
export function projectScopedFeatures(opts) {
    if (!opts.projectRef) {
        return opts.features;
    }
    const next = new Set(opts.features);
    next.delete("account");
    return next;
}
