// Retired: superseded by nfq-source-refresh (scheduled monthly, token-authorised).
// Kept deployed only so earlier calls fail safely; it no longer contacts CFTR2.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
Deno.serve(() => Response.json({ error: "retired: use nfq-source-refresh" }, { status: 410 }));
