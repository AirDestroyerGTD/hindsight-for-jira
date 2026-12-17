# Seeding a demo incident (about 2 minutes)

Create these in a Jira project (for example, key `OPS`) so Hindsight has a story to tell. Do the steps in order, waiting a few seconds between them, so the timestamps differ.

## Past incident (for "Seen before?")

1. Create an issue: **"Checkout payments timing out for EU customers"**, label `payments`, component `Checkout` (create the component if needed).
2. Comment: *"Root cause: payments-db connection pool exhausted after the 2.14 deploy. Raised pool size from 20 to 80 and added an alert on pool saturation."*
3. Transition it to **Done** with resolution **Done**/**Fixed**.

## Current incident

1. Create: **"Payments failing at checkout for EU shoppers"**, priority **High**, label `payments`, component `Checkout`.
2. Comment as the reporter: *"About 30% of EU checkouts failing since 09:00."*
3. Assign to yourself, move to **In Progress**, comment: *"Looking now. Errors are timeouts from payments-db."*
4. Change priority to **Highest**. Reassign to a teammate (or back and forth if you are alone).
5. Move to **Done**. Then reopen it (move back to **In Progress**) with comment *"Still seeing failures on the Klarna path."*
6. Comment *"Pool saturation again. Increased pool to 120 and rolled back the retry change."* and move to **Done** again.

Open the current incident: the panel shows the timeline, the reopen, the handoffs and where time went, and *Seen before?* finds the past incident with its fix.
