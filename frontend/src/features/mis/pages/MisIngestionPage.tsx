import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, Loader2, RefreshCw } from 'lucide-react';
import { listExtractionJobs, uploadSyllabus } from '@/features/mis/api/extraction';
import type { ListJobsResult } from '@/features/mis/api/extraction';
import { DocumentQueueTable } from '@/features/mis/components/DocumentQueueTable';
import { MisUploadDropzone } from '@/features/mis/components/MisUploadDropzone';
import { useExtractionJobPolling } from '@/features/mis/hooks/useExtractionJobPolling';
import { useUploadQueueStore } from '@/features/mis/store/uploadQueueStore';
import { UPLOAD_FILTERS, countUploads, filterUploads, validateUpload } from '@/features/mis/utils/uploadRules';
import type { UploadFilter } from '@/features/mis/utils/uploadRules';

let uploadCounter = 0;
const nextLocalId = () => `upload-${Date.now()}-${(uploadCounter += 1)}`;

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

type ListState = { kind: 'loading' } | { kind: 'loaded' } | { kind: 'failed'; message: string };

/**
 * Faculty screen for uploading Module Information Sheets and tracking their extraction (CF-214).
 * Renders content only; the faculty portal provides the page chrome and sign-in gate.
 */
export function MisIngestionPage() {
    const entries = useUploadQueueStore((state) => state.entries);
    const [rejections, setRejections] = useState<string[]>([]);
    const [filter, setFilter] = useState<UploadFilter>('all');
    const [listState, setListState] = useState<ListState>({ kind: 'loading' });
    useExtractionJobPolling();

    const applyListResult = useCallback((result: ListJobsResult) => {
        if (result.ok) {
            useUploadQueueStore.getState().mergeJobs(result.jobs);
            setListState({ kind: 'loaded' });
        } else {
            setListState({ kind: 'failed', message: result.message });
        }
    }, []);

    useEffect(() => {
        let current = true;
        void listExtractionJobs().then((result) => {
            if (current) applyListResult(result);
        });
        return () => {
            current = false;
        };
    }, [applyListResult]);

    const retryList = () => {
        setListState({ kind: 'loading' });
        void listExtractionJobs().then(applyListResult);
    };

    const counts = useMemo(() => countUploads(entries), [entries]);
    const visibleEntries = useMemo(() => filterUploads(entries, filter), [entries, filter]);

    const handleFiles = (files: File[]) => {
        const { addUpload, setProgress, setUploadFailed, setJob } = useUploadQueueStore.getState();
        const rejected: string[] = [];
        for (const file of files) {
            const problem = validateUpload(file);
            if (problem) {
                rejected.push(problem);
                continue;
            }
            const localId = nextLocalId();
            addUpload({ localId, fileName: file.name, sizeBytes: file.size });
            void uploadSyllabus(file, (fraction) => setProgress(localId, fraction)).then((result) => {
                if (result.ok) setJob(localId, result.job, result.uploadedBefore);
                else setUploadFailed(localId, result.message);
            });
        }
        setRejections(rejected);
        if (rejected.length < files.length) setFilter('all');
    };

    return (
        <div className="mx-auto min-h-0 max-w-5xl space-y-6 px-4 py-6 sm:px-6" data-testid="mis-ingestion-page">
            <div>
                <h1 className="text-2xl font-bold text-ink">Syllabus uploads</h1>
                <p className="mt-1 text-base text-ink-muted">
                    Upload Module Information Sheets and we'll extract the course details for you to review before
                    anything reaches the catalog.
                </p>
            </div>

            <MisUploadDropzone onFiles={handleFiles} />

            {rejections.length > 0 && (
                <div role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">
                    <p className="flex items-center gap-2 font-medium">
                        <CircleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {rejections.length === 1 ? "This file wasn't uploaded:" : `These ${rejections.length} files weren't uploaded:`}
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-10">
                        {rejections.map((message) => (
                            <li key={message}>{message}</li>
                        ))}
                    </ul>
                </div>
            )}

            <section aria-labelledby="mis-queue-heading" className="space-y-3">
                <div>
                    <h2 id="mis-queue-heading" className="text-lg font-semibold text-ink">
                        Uploads
                    </h2>
                    <p className="text-sm text-ink-muted">Everyone's syllabus uploads, newest first. Statuses update automatically.</p>
                </div>

                {listState.kind === 'failed' && (
                    <div className="flex flex-col gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning sm:flex-row sm:items-center sm:justify-between">
                        <p className="flex items-start gap-2">
                            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                                {listState.message} Uploads from this visit are still shown below.
                            </span>
                        </p>
                        <button
                            type="button"
                            onClick={retryList}
                            className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                        >
                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            Try again
                        </button>
                    </div>
                )}

                {entries.length > 0 && (
                    <div role="group" aria-label="Show uploads by status" className="flex flex-wrap gap-2">
                        {UPLOAD_FILTERS.map(({ filter: option, label }) => {
                            const selected = filter === option;
                            return (
                                <button
                                    key={option}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => setFilter(option)}
                                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium ${FOCUS_RING} ${
                                        selected
                                            ? 'border-accent bg-accent-soft text-accent-strong'
                                            : 'border-line bg-surface text-ink hover:bg-surface-muted'
                                    }`}
                                >
                                    {label}
                                    <span className="tabular-nums text-ink-muted">{counts[option]}</span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {entries.length === 0 && listState.kind === 'loading' ? (
                    <p className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface p-6 text-sm text-ink-muted">
                        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        Loading uploads…
                    </p>
                ) : entries.length === 0 ? (
                    <p className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-ink-muted">
                        No uploads yet. Drop a syllabus above to get started.
                    </p>
                ) : visibleEntries.length === 0 ? (
                    <div className="space-y-3 rounded-2xl border border-line bg-surface p-6 text-center text-sm text-ink-muted">
                        <p>No uploads with this status right now.</p>
                        <button
                            type="button"
                            onClick={() => setFilter('all')}
                            className={`inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                        >
                            Show all uploads
                        </button>
                    </div>
                ) : (
                    <DocumentQueueTable entries={visibleEntries} />
                )}
            </section>
        </div>
    );
}
