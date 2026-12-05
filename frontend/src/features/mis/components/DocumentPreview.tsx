import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CircleAlert, Download, ExternalLink, FileText, Loader2, RefreshCw } from 'lucide-react';
import { fetchJobDocument } from '@/features/mis/api/extraction';
import { PDF_CONTENT_TYPE } from '@/features/mis/utils/uploadRules';
import type { ExtractionJob } from '@/features/mis/utils/uploadRules';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const SECONDARY_LINK = `inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted ${FOCUS_RING}`;

type PreviewState =
    | { kind: 'loading' }
    | { kind: 'ready'; url: string }
    | { kind: 'missing' }
    | { kind: 'error'; message: string };

function Note({ children }: { children: ReactNode }) {
    return (
        <div className="flex items-start gap-2 rounded-xl bg-surface-muted p-4 text-sm text-ink-muted">
            <FileText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-3">{children}</div>
        </div>
    );
}

/**
 * The uploaded syllabus beside the review form. PDFs render in the browser's own viewer from a
 * blob URL (the endpoint needs the bearer token, so a plain link would not work); Word files can
 * only be downloaded.
 */
export function DocumentPreview({ job }: { job: ExtractionJob }) {
    const { jobId, contentType, filename } = job;
    const storedOnServer = job.hasDocument;
    const [state, setState] = useState<PreviewState>(storedOnServer ? { kind: 'loading' } : { kind: 'missing' });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!storedOnServer) return;
        let current = true;
        let url: string | null = null;
        void fetchJobDocument(jobId, contentType).then((result) => {
            if (!current) return;
            if (result.ok) {
                url = URL.createObjectURL(result.blob);
                setState({ kind: 'ready', url });
            } else {
                setState(result.missing ? { kind: 'missing' } : { kind: 'error', message: result.message });
            }
        });
        return () => {
            current = false;
            if (url !== null) URL.revokeObjectURL(url);
        };
    }, [jobId, contentType, storedOnServer, attempt]);

    const isPdf = contentType === PDF_CONTENT_TYPE;

    return (
        <section aria-labelledby="review-document-heading" className="space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <div>
                <h2 id="review-document-heading" className="text-lg font-semibold text-ink">
                    Original document
                </h2>
                <p className="break-words text-sm text-ink-muted">{filename}</p>
            </div>

            {state.kind === 'loading' && (
                <p className="flex items-center gap-2 text-sm text-ink-muted">
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    Loading the document…
                </p>
            )}

            {state.kind === 'ready' && isPdf && (
                <>
                    <iframe
                        src={state.url}
                        title={`Syllabus document: ${filename}`}
                        className="h-[70dvh] w-full rounded-xl border border-line bg-surface-muted"
                        data-testid="review-document-frame"
                    />
                    <a href={state.url} target="_blank" rel="noopener noreferrer" className={SECONDARY_LINK}>
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        Open in new tab
                    </a>
                </>
            )}

            {state.kind === 'ready' && !isPdf && (
                <Note>
                    <p>Word documents can't be previewed here. Download it to read it alongside the form.</p>
                    <a href={state.url} download={filename} className={SECONDARY_LINK}>
                        <Download className="h-4 w-4" aria-hidden="true" />
                        Download document
                    </a>
                </Note>
            )}

            {state.kind === 'missing' && (
                <Note>
                    <p>
                        The original file isn't stored for this upload, so it can't be shown here. Check the fields
                        against your own copy of {filename}. Uploading the same file again attaches it.
                    </p>
                </Note>
            )}

            {state.kind === 'error' && (
                <div className="space-y-3 rounded-xl bg-warning-soft p-4 text-sm text-warning">
                    <p className="flex items-start gap-2">
                        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{state.message}</span>
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            setState({ kind: 'loading' });
                            setAttempt((count) => count + 1);
                        }}
                        className={`${SECONDARY_LINK} w-full justify-center sm:w-auto`}
                    >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Try again
                    </button>
                </div>
            )}
        </section>
    );
}
