import { ClipboardCheck, FileText, FileSearch } from 'lucide-react';
import type { ReactNode } from 'react';
import { misReviewHash } from '@/core/hashRoute';
import { UploadStatusChip } from '@/features/mis/components/UploadStatusChip';
import { describeUpload, detectedCourseCode, formatFileSize, jobAudit } from '@/features/mis/utils/uploadRules';
import type { UploadEntry } from '@/features/mis/utils/uploadRules';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

// One grid for the header and every row, so columns line up on wider screens; phones get stacked cards.
const ROW_GRID = 'md:grid md:grid-cols-[minmax(0,2fr)_7rem_minmax(0,1.6fr)_11.5rem] md:items-center md:gap-4';

const timeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Cell({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-baseline gap-2 md:block">
            <span className="text-sm text-ink-muted md:sr-only">{label}</span>
            <span className="min-w-0 text-sm text-ink">{children}</span>
        </div>
    );
}

function uploadMeta(entry: UploadEntry): string {
    const parts = [timeFormat.format(entry.uploadedAt)];
    if (entry.sizeBytes !== null) parts.unshift(formatFileSize(entry.sizeBytes));
    const uploadedBy = entry.state.phase === 'job' ? jobAudit(entry.state.job).uploadedBy : null;
    if (uploadedBy) parts.push(`by ${uploadedBy}`);
    return parts.join(' · ');
}

function RowAction({ entry }: { entry: UploadEntry }) {
    if (entry.state.phase !== 'job') return null;
    const { job } = entry.state;
    if (job.status === 'EXTRACTED') {
        return (
            <a
                href={misReviewHash(job.jobId)}
                className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent ${FOCUS_RING}`}
            >
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Review extraction
            </a>
        );
    }
    if (job.status === 'COMMITTED') {
        return (
            <a
                href={misReviewHash(job.jobId)}
                className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
            >
                <FileSearch className="h-4 w-4" aria-hidden="true" />
                View summary
            </a>
        );
    }
    return null;
}

export function DocumentQueueTable({ entries }: { entries: UploadEntry[] }) {
    return (
        <div className="rounded-2xl border border-line bg-surface shadow-sm">
            <div className={`hidden border-b border-line px-4 py-3 text-sm font-medium text-ink-muted ${ROW_GRID}`} aria-hidden="true">
                <span>File</span>
                <span>Course code</span>
                <span>Status</span>
                <span className="sr-only">Action</span>
            </div>
            <ul aria-label="Uploaded syllabi" className="divide-y divide-line">
                {entries.map((entry) => {
                    const status = describeUpload(entry.state);
                    const job = entry.state.phase === 'job' ? entry.state.job : null;
                    const code = job ? detectedCourseCode(job) : null;
                    return (
                        <li key={entry.localId} className={`space-y-2 px-4 py-4 md:space-y-0 ${ROW_GRID}`} data-testid="mis-queue-row">
                            <div className="flex min-w-0 items-start gap-2">
                                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
                                <div className="min-w-0">
                                    <p className="break-words text-base font-medium text-ink">{entry.fileName}</p>
                                    <p className="text-sm text-ink-muted">{uploadMeta(entry)}</p>
                                </div>
                            </div>
                            <Cell label="Course code">
                                {code ? <span className="font-medium tracking-wide">{code}</span> : <span className="text-ink-muted">Not found yet</span>}
                            </Cell>
                            <div className="min-w-0">
                                <UploadStatusChip status={status} />
                                {entry.state.phase === 'uploading' && (
                                    <div
                                        role="progressbar"
                                        aria-label={`Uploading ${entry.fileName}`}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                        aria-valuenow={Math.round(entry.state.progress * 100)}
                                        className="mt-2 h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-surface-muted"
                                    >
                                        <div
                                            className="h-full origin-left rounded-full bg-accent transition-transform duration-200 motion-reduce:transition-none"
                                            style={{ transform: `scaleX(${entry.state.progress})` }}
                                        />
                                    </div>
                                )}
                                {status.detail && <p className="mt-1 text-sm text-danger">{status.detail}</p>}
                                {entry.state.phase === 'job' && entry.state.uploadedBefore && (
                                    <p className="mt-1 text-sm text-ink-muted">Uploaded before, so this is its existing extraction.</p>
                                )}
                            </div>
                            <div className="pt-1 md:pt-0 md:text-right">
                                <RowAction entry={entry} />
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
