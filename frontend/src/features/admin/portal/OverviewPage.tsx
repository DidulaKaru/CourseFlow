import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
    BookOpen,
    CheckCheck,
    ChevronRight,
    CircleAlert,
    CircleCheck,
    ClipboardCheck,
    FileText,
    FileUp,
    Hourglass,
    Loader2,
    RotateCcw,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ADMIN_COURSES_HASH, MIS_UPLOADS_HASH, misReviewHash } from '@/core/hashRoute';
import { RoleChip } from '@/features/admin/portal/RoleChip';
import { useAuthStore } from '@/features/admin/store/authStore';
import { countJobs, recentJobs } from '@/features/admin/utils/jobSummary';
import type { JobCounts } from '@/features/admin/utils/jobSummary';
import { canOpenPage } from '@/features/admin/utils/portalAccess';
import { ROLE_SUMMARIES } from '@/features/admin/utils/staffRoles';
import { listExtractionJobs } from '@/features/mis/api/extraction';
import { describeUpload } from '@/features/mis/utils/uploadRules';
import type { ExtractionJob, StatusTone } from '@/features/mis/utils/uploadRules';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

type JobsState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; jobs: ExtractionJob[] };

interface CountCard {
    key: keyof JobCounts;
    label: string;
    icon: LucideIcon;
    iconClass: string;
}

const COUNT_CARDS: readonly CountCard[] = [
    { key: 'waitingForReview', label: 'Waiting for review', icon: ClipboardCheck, iconClass: 'bg-accent-soft text-accent-strong' },
    { key: 'processing', label: 'Processing', icon: Hourglass, iconClass: 'bg-surface-muted text-ink-muted' },
    { key: 'failed', label: 'Failed', icon: CircleAlert, iconClass: 'bg-danger-soft text-danger' },
    { key: 'committed', label: 'Committed', icon: CircleCheck, iconClass: 'bg-success-soft text-success' },
];

const TONE_CLASSES: Record<StatusTone, string> = {
    progress: 'bg-accent-soft text-accent-strong',
    success: 'bg-success-soft text-success',
    danger: 'bg-danger-soft text-danger',
    neutral: 'bg-surface-muted text-ink-muted',
};

const TONE_ICONS: Record<StatusTone, LucideIcon> = {
    progress: Hourglass,
    success: ClipboardCheck,
    danger: CircleAlert,
    neutral: CheckCheck,
};

const uploadedFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Portal landing page: what this account can do and where the syllabus uploads stand. */
export function OverviewPage() {
    const user = useAuthStore((state) => state.user);
    const canUpload = useAuthStore(canOpenPage('mis-uploads'));
    const canManageCourses = useAuthStore(canOpenPage('admin-courses'));

    return (
        <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6 lg:py-8">
            <section aria-labelledby="overview-title" className="space-y-3">
                <h1 id="overview-title" className="font-display text-2xl font-bold">
                    Welcome back{user ? `, ${user.username}` : ''}
                </h1>
                {user && (
                    <>
                        <RoleChip role={user.role} />
                        <p className="max-w-prose text-base text-ink-muted">{ROLE_SUMMARIES[user.role]}</p>
                    </>
                )}
                {(canUpload || canManageCourses) && (
                    <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                        {canUpload && (
                            <a
                                href={MIS_UPLOADS_HASH}
                                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-base font-semibold text-on-accent ${FOCUS_RING}`}
                            >
                                <FileUp className="h-5 w-5" aria-hidden="true" />
                                Upload a syllabus
                            </a>
                        )}
                        {canManageCourses && (
                            <a
                                href={ADMIN_COURSES_HASH}
                                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-base font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                            >
                                <BookOpen className="h-5 w-5" aria-hidden="true" />
                                Manage courses
                            </a>
                        )}
                    </div>
                )}
            </section>

            {canUpload && <UploadsSummary />}
        </div>
    );
}

// The jobs endpoint's maximum page; counts cover the newest 200 uploads.
const SUMMARY_JOB_LIMIT = 200;

function UploadsSummary() {
    const [jobsState, setJobsState] = useState<JobsState>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let isCurrent = true;
        void listExtractionJobs({ limit: SUMMARY_JOB_LIMIT }).then((result) => {
            if (!isCurrent) return;
            setJobsState(result.ok ? { status: 'ready', jobs: result.jobs } : { status: 'error', message: result.message });
        });
        return () => {
            isCurrent = false;
        };
    }, [attempt]);

    const retry = () => {
        setJobsState({ status: 'loading' });
        setAttempt((count) => count + 1);
    };

    return (
        <section aria-labelledby="uploads-summary-title" className="space-y-4">
            <h2 id="uploads-summary-title" className="font-display text-lg font-semibold">
                Syllabus uploads
            </h2>
            <UploadsSummaryBody jobsState={jobsState} onRetry={retry} />
        </section>
    );
}

function UploadsSummaryBody({ jobsState, onRetry }: { jobsState: JobsState; onRetry: () => void }) {
    if (jobsState.status === 'loading') {
        return (
            <p role="status" className="flex items-center gap-2 text-base text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Loading your uploads…
            </p>
        );
    }

    if (jobsState.status === 'error') {
        return (
            <div role="alert" className="flex flex-col gap-3 rounded-2xl bg-danger-soft p-4 text-danger sm:flex-row sm:items-center">
                <p className="flex flex-1 items-start gap-2 text-sm">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{jobsState.message}</span>
                </p>
                <button
                    type="button"
                    onClick={onRetry}
                    className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
                >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Try again
                </button>
            </div>
        );
    }

    if (jobsState.jobs.length === 0) {
        return (
            <EmptyPanel>
                No syllabi uploaded yet. Upload a Module Information Sheet and its course details will be
                waiting here for review.
            </EmptyPanel>
        );
    }

    const counts = countJobs(jobsState.jobs);
    return (
        <>
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Uploads by status">
                {COUNT_CARDS.map(({ key, label, icon: Icon, iconClass }) => (
                    <li key={key} className="rounded-2xl border border-line bg-surface p-4 shadow-sm" data-testid={`job-count-${key}`}>
                        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconClass}`}>
                            <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <p className="mt-3 text-2xl font-bold tabular-nums" data-testid="job-count-value">
                            {counts[key]}
                        </p>
                        <p className="text-sm text-ink-muted">{label}</p>
                    </li>
                ))}
            </ul>

            <div className="space-y-2">
                <h3 className="text-base font-semibold">Recent uploads</h3>
                <ul className="divide-y divide-line rounded-2xl border border-line bg-surface" aria-label="Recent uploads">
                    {recentJobs(jobsState.jobs).map((job) => (
                        <RecentJobRow key={job.jobId} job={job} />
                    ))}
                </ul>
            </div>
        </>
    );
}

function RecentJobRow({ job }: { job: ExtractionJob }) {
    const status = describeUpload({ phase: 'job', job, uploadedBefore: false });
    const StatusIcon = TONE_ICONS[status.tone];
    return (
        <li>
            <a
                href={misReviewHash(job.jobId)}
                className={`flex min-h-11 items-center gap-3 px-4 py-3 hover:bg-surface-muted ${FOCUS_RING}`}
                data-testid="recent-job"
            >
                <FileText className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <span className="min-w-0 sm:flex-1">
                        <span className="block truncate text-base font-medium text-ink">{job.filename}</span>
                        <span className="block text-sm text-ink-muted">
                            Uploaded {uploadedFormat.format(Date.parse(job.createdAt))}
                        </span>
                    </span>
                    <span
                        className={`inline-flex shrink-0 items-center gap-1.5 self-start rounded-full px-3 py-1 text-sm font-medium sm:self-auto ${TONE_CLASSES[status.tone]}`}
                        data-testid="recent-job-status"
                    >
                        <StatusIcon className="h-4 w-4" aria-hidden="true" />
                        {status.label}
                    </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </a>
        </li>
    );
}

function EmptyPanel({ children }: { children: ReactNode }) {
    return (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center">
            <FileUp className="mx-auto h-6 w-6 text-ink-muted" aria-hidden="true" />
            <p className="mt-2 text-base text-ink-muted">{children}</p>
            <a
                href={MIS_UPLOADS_HASH}
                className={`mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`}
            >
                Go to syllabus uploads
            </a>
        </div>
    );
}
