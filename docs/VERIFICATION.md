# Verification scope

The local production build passed strict TypeScript, Vite and Workbox generation. ESLint passed. Vite warned about bundle size and stripped misplaced dependency annotations. The Excel parser is loaded on demand.

Eight Vitest checks cover Arabic digits, status rendering, disabled submission, sheet validation, duplicate IDs, currency precision, installment balances, cancellation, profit, closure and invalid transitions.

Five Playwright scenarios passed against a fresh in-memory fixture using Edge.

- Two branches submitted competing intake proposals for the same membership. Replay returned the original receipt. The losing branch could not fetch the accepted photo. Review, closed-batch collection, stale payment rejection, editing, cancellation, expenses and audit were checked.
- A synthetic image was compressed offline. The page reopened with pending work. Delivery succeeded unpaid. A later payment reduced the debt. The test deliberately discarded a successful upload response, observed replay with the same key and checked the final balance.
- Dashboard and worker layouts were checked for horizontal overflow at 320, 360, 390, 430, 768, 1024, 1440 and 1920 CSS pixels. Search, batch switching and offline reload were exercised.
- Excel preview rejected duplicate identities. A valid sheet imported, closed and reopened. A worker was denied the administration route.
- Service checks covered role restrictions, staff reassignment, password reset, branch deactivation and audit redaction.

These are local browser and fixture results. Simulated viewport widths are not physical phone tests. An uploaded synthetic JPEG is not a hardware camera test. Competing proposals were exercised through HTTP and offline recovery through a browser. Multi-device field acceptance, production authentication, security review and real service integration remain outstanding.
