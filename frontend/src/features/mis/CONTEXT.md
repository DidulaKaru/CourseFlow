# Syllabus (MIS) Upload & Review Feature Slice

User-facing behaviour is described in `docs/ADMIN_PORTAL_GUIDE.md`.

## Responsibilities
- **`pages/MisIngestionPage.tsx` (CF-214):** upload area and staging table (`#/admin/uploads`).
- **`pages/ExtractionReviewPage.tsx` (CF-215):** document preview beside the editable form (`#/admin/uploads/{jobId}/review`). Word documents are downloaded, not previewed.
- **`components/ExtractionReviewForm.tsx`, `ConfidenceBadge.tsx`:** confidence is high at 0.9 or more, check from 0.7, low below that (`utils/reviewForm.ts`).
- **`store/uploadQueueStore.ts`:** in memory only; the server's job list rebuilds it after a refresh.
- **`hooks/useExtractionJobPolling.ts`:** polls every 2 seconds while a job is `PENDING` or `PROCESSING`.
- **`api/extraction.ts`:** upload with progress, job list, status, document and commit requests.

## Invariants
- Job states are `PENDING`, `PROCESSING`, `EXTRACTED`, `COMMITTED`, `FAILED`; `uploading` exists only in the browser.
- Uploads are PDF or DOCX up to 15 MB.
- Nothing is committed without a person confirming it.
