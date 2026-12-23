# Photo attachments

The interactive prototype supports **Add Photo** on browser-local inventory items and entry records, including after posting. This document is the design and acceptance checklist for the server-backed workflow, scheduled to start in the inventory phase.

## User workflow

- On supported entry forms, users can select multiple photos or take a photo with a supported mobile device. They can preview selected photos and remove a selection before saving.
- When posting succeeds, the successfully attached photos belong to that exact entry. Upload failures are visible and can be retried without creating a second entry or stock movement.
- Authorized users can open a saved entry, including a posted entry, and add photos later. A later upload leaves the posted quantities, dates, and ledger records intact.
- Initial coverage is inventory and asset records. Assignments, returns, stock receipts, consumable issues, and maintenance adopt the same workflow as their modules are delivered.

## Persistence and permissions

Store image bytes in private object storage. Store the parent record reference, object key, content type, size, uploader, and upload timestamp in PostgreSQL. Recheck the parent record permissions for upload and retrieval. Use server-controlled object keys and provide access through an authorized response or a short-lived URL issued after the permission check.

Validate allowed image types, actual file contents, and size on the server. Establish supported formats and limits before releasing the first upload workflow. Audit additions to posted entries. Keep storage errors and internal object details out of user-facing error responses.

Object storage and PostgreSQL can fail independently. The design must make pending uploads distinguishable from completed attachments, retry safely, and clean up orphaned objects. Define when the UI considers the entry posted and when an attachment is complete.

## Acceptance checks

- Attach one and several photos to a new record and reopen it to verify they persist.
- Add a photo to an existing posted record and compare the stock movement, posting date, and quantities before and after.
- Cancel a photo selection or close the form and verify no completed attachment exists.
- Reject unsupported files, invalid image contents, and oversized files with an actionable message.
- Simulate storage and database failures. Retry the affected upload and verify there is no duplicate entry, stock movement, or attachment from the retry.
- Verify that viewers and editors receive only the access allowed for the parent record. Try direct requests for a record the user cannot access.
- Verify preview, keyboard access, file selection, and camera capture on supported mobile devices.
