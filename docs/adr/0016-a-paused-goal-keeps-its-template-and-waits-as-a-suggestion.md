# A paused goal keeps its template and waits as a suggestion

A recurring goal can be paused from the edit form of the line that stands for it (#125). Pausing is not retiring: ADR 0008 stands, and a paused goal comes back as it was.

- **The pause is on the template.** `pausedAt` and `pausedIn` (the period it was paused on) and `unpausedAt` and `unpausedIn` record the last of each; the goal is paused while its last pause is later than its last unpause. A paused template materializes nothing, and is offered on its section as a suggestion on every period it repeats on, through the same Later (`putOffSuggestions`, by template id) as a carryover.
- **The line on the current period is kept, marked `isPaused`,** and is on no page, the way a line saved for later is. Unpausing on that period brings it back with its checks; on a later period the template writes a fresh line, stamped, at its place. A paused line is never a carryover.
- **Merging** takes the latest pause and the latest unpause across both copies, each by its own stamp, so a stale device's rename or check tap neither unpauses nor re-pauses the goal. An untouched line a stale device materialized on a period after the pause, and before the unpause if there is one, is dropped like a retired template's ghost; a line someone wrote on is kept. × on the suggestion retires the template as removing its line would.
- **Versions.** The pad file is at schema 9 and reads 8 and earlier as written; the cloud layout is at 6, so an app on layout 5, which would write the index back without the pause and draw the paused line, leaves the files alone. The store is at version 6, its earlier shape loading unchanged.

Rejected: tombstoning the paused line, which loses its checks when the goal is unpaused the same day; reusing `isSavedForLater`, which would offer the line as a carryover beside the paused goal; and a pause carried by the template's own `updatedAt`, which a later edit from a device that had not heard would undo.
