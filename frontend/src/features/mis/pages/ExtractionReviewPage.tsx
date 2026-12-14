import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, CircleAlert, CircleCheck, Eye, EyeOff, FileUp, Loader2, RefreshCw } from 'lucide-react';
import { MIS_UPLOADS_HASH, misReviewHash } from '@/core/hashRoute';
import { AVAILABLE_PROGRAMS } from '@/data/mockCourses';
import { fetchExtractionJob, listExtractionJobs } from '@/features/mis/api/extraction';
import { DocumentPreview } from '@/features/mis/components/DocumentPreview';
import { ExtractionReviewForm } from '@/features/mis/components/ExtractionReviewForm';
import type { CommittedReview } from '@/features/mis/components/ExtractionReviewForm';
import { UploadStatusChip } from '@/features/mis/components/UploadStatusChip';
import { POLL_INTERVAL_MS } from '@/features/mis/hooks/useExtractionJobPolling';
import { useUploadQueueStore } from '@/features/mis/store/uploadQueueStore';
import { ACTIVE_JOB_STATUSES, describeUpload, jobAudit } from '@/features/mis/utils/uploadRules';
import type { ExtractionJob } from '@/features/mis/utils/uploadRules';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const SECONDARY_LINK = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`;
const PRIMARY_LINK = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent ${FOCUS_RING}`;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

type LoadState =
    | { kind: 'loading' }
    | { kind: 'gone' }
    | { kind: 'error'; message: string }
    | { kind: 'ready'; job: ExtractionJob };

/** Faculty review screen for one extracted syllabus (CF-215). Renders content only, inside the portal shell. */
export function ExtractionReviewPage({ jobId }: { jobId: string }) {
    // A new job ID starts a fresh review rather than carrying over the last one's edits.
    return <JobReview key={jobId} jobId={jobId} />;
}

function JobReview({ jobId }: { jobId: string }) {
    const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
    const [attempt, setAttempt] = useState(0);
    const [committed, setCommitted] = useState<CommittedReview | null>(null);
    const [showDocument, setShowDocument] = useState(false);

    useEffect(() => {
        let current = true;
        void fetchExtractionJob(jobId).then((result) => {
            if (!current) return;
            if (result.ok) setLoad({ kind: 'ready', job: result.job });
            else setLoad(result.gone ? { kind: 'gone' } : { kind: 'error', message: result.message });
        });
        return () => {
            current = false;
        };
    }, [jobId, attempt]);

    const job = load.kind === 'ready' ? load.job : null;
    const isActive = job !== null && ACTIVE_JOB_STATUSES.includes(job.status);

    // While the extractor is still working, re-read the job until it settles.
    useEffect(() => {
        if (!isActive) return;
        let inFlight = false;
        const timer = setInterval(() => {
            if (inFlight) return;
            inFlight = true;
            void fetchExtractionJob(jobId).then((result) => {
                inFlight = false;
                if (result.ok) {
                    setLoad({ kind: 'ready', job: result.job });
                    useUploadQueueStore.getState().mergeJobs([result.job]);
                } else if (result.gone) {
                    setLoad({ kind: 'gone' });
                }
            });
        }, POLL_INTERVAL_MS);
        return () => clearInterval(timer);
    }, [jobId, isActive]);

    const retry = () => {
        setLoad({ kind: 'loading' });
        setAttempt((count) => count + 1);
    };

    return (
        <div className="mx-auto min-h-0 max-w-6xl space-y-6 px-4 py-6 sm:px-6" data-testid="extraction-review-page">
            <a href={MIS_UPLOADS_HASH} className={`-ml-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to uploads
            </a>

            <header className="space-y-2">
                <h1 className="text-2xl font-bold text-ink">Review extraction</h1>
                {job && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <p className="min-w-0 break-words text-base text-ink-muted">{job.filename}</p>
                        {!committed && <UploadStatusChip status={describeUpload({ phase: 'job', job, uploadedBefore: false })} />}
                    </div>
                )}
                {job && jobAudit(job).uploadedBy && (
                    <p className="text-sm text-ink-muted">
                        Uploaded by {jobAudit(job).uploadedBy} on {dateFormat.format(new Date(job.createdAt))}
                    </p>
                )}
            </header>

            {load.kind === 'loading' && (
                <p className="flex items-center gap-2 text-base text-ink-muted">
                    <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    Loading this upload…
                </p>
            )}

            {load.kind === 'gone' && (
                <StateCard icon={<CircleAlert className="h-6 w-6 text-warning" aria-hidden="true" />} title="This upload is no longer on the server">
                    <p>It may have been removed. Upload the file again to extract it.</p>
                    <a href={MIS_UPLOADS_HASH} className={PRIMARY_LINK}>
                        <FileUp className="h-4 w-4" aria-hidden="true" />
                        Go to uploads
                    </a>
                </StateCard>
            )}

            {load.kind === 'error' && (
                <StateCard icon={<CircleAlert className="h-6 w-6 text-warning" aria-hidden="true" />} title="We couldn't load this upload">
                    <p>{load.message} Nothing has changed in the catalog.</p>
                    <button type="button" onClick={retry} className={SECONDARY_LINK}>
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Try again
                    </button>
                </StateCard>
            )}

            {committed !== null ? (
                <CommitSuccess committed={committed} />
            ) : (
                job && <JobBody job={job} onCommitted={setCommitted} showDocument={showDocument} onToggleDocument={() => setShowDocument((shown) => !shown)} />
            )}
        </div>
    );
}

function StateCard({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
    return (
        <section className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6" aria-labelledby="review-state-title">
            <div className="shrink-0">{icon}</div>
            <div className="min-w-0 space-y-3 text-base text-ink-muted">
                <h2 id="review-state-title" className="text-lg font-semibold text-ink">
                    {title}
                </h2>
                {children}
            </div>
        </section>
    );
}

interface JobBodyProps {
    job: ExtractionJob;
    onCommitted: (result: CommittedReview) => void;
    showDocument: boolean;
    onToggleDocument: () => void;
}

function JobBody({ job, onCommitted, showDocument, onToggleDocument }: JobBodyProps) {
    switch (job.status) {
        case 'PENDING':
        case 'PROCESSING':
            return (
                <StateCard icon={<Loader2 className="h-6 w-6 animate-spin text-accent motion-reduce:animate-none" aria-hidden="true" />} title="Still reading this syllabus">
                    <p>
                        {job.status === 'PENDING' ? 'It is waiting its turn.' : 'The course details are being extracted.'} This
                        usually takes under a minute, and the form opens here as soon as it is ready.
                    </p>
                    <div role="progressbar" aria-label="Extracting course details" className="h-1.5 w-full max-w-64 overflow-hidden rounded-full bg-surface-muted">
                        <div className="h-full w-1/3 rounded-full bg-accent" />
                    </div>
                </StateCard>
            );
        case 'FAILED':
            return (
                <StateCard icon={<CircleAlert className="h-6 w-6 text-danger" aria-hidden="true" />} title="We couldn't extract this syllabus">
                    <p>{job.errorMessage ?? 'The document could not be read.'} Nothing was added to the catalog.</p>
                    <a href={MIS_UPLOADS_HASH} className={PRIMARY_LINK}>
                        <FileUp className="h-4 w-4" aria-hidden="true" />
                        Upload again
                    </a>
                </StateCard>
            );
        case 'COMMITTED': {
            const { committedBy } = jobAudit(job);
            return (
                <StateCard icon={<CircleCheck className="h-6 w-6 text-success" aria-hidden="true" />} title="Already in the catalog">
                    <p>
                        This syllabus was committed
                        {job.committedCourseId && (
                            <>
                                {' '}as <span className="font-medium tracking-wide text-ink">{job.committedCourseId}</span>
                            </>
                        )}
                        {committedBy && ` by ${committedBy}`} on {dateFormat.format(new Date(job.updatedAt))}. To change the
                        course now, edit it from the catalog.
                    </p>
                    <a href={MIS_UPLOADS_HASH} className={SECONDARY_LINK}>
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        Back to uploads
                    </a>
                </StateCard>
            );
        }
        case 'EXTRACTED':
            return (
                <div className="space-y-4">
                    <button
                        type="button"
                        onClick={onToggleDocument}
                        aria-expanded={showDocument}
                        aria-controls="review-document-pane"
                        className={`${SECONDARY_LINK} w-full lg:hidden`}
                    >
                        {showDocument ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                        {showDocument ? 'Hide document' : 'View document'}
                    </button>
                    <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
                        <div id="review-document-pane" className={`${showDocument ? 'block' : 'hidden'} mb-6 lg:sticky lg:top-4 lg:mb-0 lg:block`}>
                            <DocumentPreview job={job} />
                        </div>
                        <ExtractionReviewForm job={job} onCommitted={onCommitted} />
                    </div>
                </div>
            );
    }
}

type NextUpload = { kind: 'looking' } | { kind: 'found'; jobId: string; filename: string } | { kind: 'none' };

function CommitSuccess({ committed }: { committed: CommittedReview }) {
    const { course, job, programId } = committed;
    const programName = AVAILABLE_PROGRAMS.find((program) => program.id === programId)?.name ?? programId;
    const [next, setNext] = useState<NextUpload>({ kind: 'looking' });

    useEffect(() => {
        let current = true;
        void listExtractionJobs({ status: 'EXTRACTED', limit: 5 }).then((result) => {
            if (!current) return;
            const candidate = result.ok ? result.jobs.find((entry) => entry.jobId !== job.jobId) : undefined;
            setNext(candidate ? { kind: 'found', jobId: candidate.jobId, filename: candidate.filename } : { kind: 'none' });
        });
        return () => {
            current = false;
        };
    }, [job.jobId]);

    return (
        <section role="status" className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6" data-testid="review-commit-success">
            <div className="flex items-start gap-3">
                <CircleCheck className="h-6 w-6 shrink-0 text-success" aria-hidden="true" />
                <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-ink">Committed to the catalog</h2>
                    <p className="mt-1 text-base text-ink">
                        <span className="font-medium tracking-wide">{course.code}</span> · {course.title}
                    </p>
                    <p className="text-sm text-ink-muted">
                        {programName} · {course.totalCredits} credits
                    </p>
                </div>
            </div>
            {next.kind === 'none' && <p className="text-sm text-ink-muted">No other uploads are waiting for review.</p>}
            <div className="flex flex-col gap-2 sm:flex-row">
                {next.kind === 'found' && (
                    <a href={misReviewHash(next.jobId)} className={PRIMARY_LINK} aria-label={`Review next upload: ${next.filename}`}>
                        Review next upload
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                )}
                <a href={MIS_UPLOADS_HASH} className={SECONDARY_LINK}>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back to uploads
                </a>
            </div>
        </section>
    );
}
