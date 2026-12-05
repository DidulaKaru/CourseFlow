import type { ExtractionJob } from '@/features/mis/utils/uploadRules';

export interface JobCounts {
    /** EXTRACTED: waiting for a lecturer or administrator to review. */
    waitingForReview: number;
    /** PENDING or PROCESSING. */
    processing: number;
    failed: number;
    committed: number;
}

export function countJobs(jobs: readonly ExtractionJob[]): JobCounts {
    const counts: JobCounts = { waitingForReview: 0, processing: 0, failed: 0, committed: 0 };
    for (const job of jobs) {
        switch (job.status) {
            case 'EXTRACTED':
                counts.waitingForReview += 1;
                break;
            case 'PENDING':
            case 'PROCESSING':
                counts.processing += 1;
                break;
            case 'FAILED':
                counts.failed += 1;
                break;
            case 'COMMITTED':
                counts.committed += 1;
                break;
        }
    }
    return counts;
}

/** The newest uploads first, by when they were uploaded. */
export function recentJobs(jobs: readonly ExtractionJob[], limit = 5): ExtractionJob[] {
    return [...jobs].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, limit);
}
