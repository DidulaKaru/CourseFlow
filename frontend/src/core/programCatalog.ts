import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { resolveApiUrl } from '@/core/api';
import { getProgram } from '@/data/mockCourses';
import type { DegreeProgram, PrerequisiteRule } from '@/types/curriculum';

/**
 * The live curriculum (ADR-003). The backend serves each program from PostgreSQL, so staff edits, general /
 * technical elective types and credit baskets reach students. The last live program is kept in localStorage, so a
 * reload while the backend is unreachable still shows the real curriculum; the bundled catalog is only the
 * first-visit fallback. A response the backend itself served from the bundle is never kept as live.
 */

const prerequisiteRuleSchema: z.ZodType<PrerequisiteRule> = z.lazy(() =>
    z.union([
        z.object({ type: z.literal('COURSE'), courseId: z.string() }),
        z.object({ type: z.literal('CREDIT_THRESHOLD'), minCredits: z.number().int().min(0) }),
        z.object({ type: z.enum(['AND', 'OR']), children: z.array(prerequisiteRuleSchema) }),
    ])
);

const courseSchema = z.object({
    id: z.string(),
    code: z.string(),
    title: z.string(),
    description: z.string(),
    totalCredits: z.number().int(),
    durationSemesters: z.number().int(),
    recommendedSemester: z.number().int(),
    creditDistribution: z.array(z.object({ semesterIndex: z.number().int(), creditsAllocated: z.number().int() })),
    type: z.enum(['CORE', 'GENERAL_ELECTIVE', 'TECHNICAL_ELECTIVE', 'LAB', 'CAPSTONE']),
    prerequisiteRule: prerequisiteRuleSchema.nullable(),
    corequisites: z.array(z.string()),
    offeredSemesters: z.array(z.enum(['FALL', 'SPRING', 'BOTH'])),
    syllabusObjectives: z.array(z.string()).optional(),
    // The API sends null for "not recorded"; the domain type models that as absent.
    contactHours: z
        .object({ lecture: z.number(), lab: z.number(), tutorial: z.number() })
        .nullish()
        .transform((hours) => hours ?? undefined),
});

const degreeProgramSchema = z.object({
    id: z.string(),
    name: z.string(),
    department: z.string(),
    totalCreditsRequired: z.number().int(),
    minCreditsPerSemester: z.number().int(),
    maxCreditsPerSemester: z.number().int(),
    semestersCount: z.number().int(),
    baskets: z.array(
        z.object({
            id: z.number().int(),
            name: z.string(),
            requiredCredits: z.number().int(),
            courseIds: z.array(z.string()),
        })
    ),
    courses: z.array(courseSchema),
});

/** A live program from the API, or null when the response is missing or malformed. */
export function parseLiveProgram(body: unknown): DegreeProgram | null {
    const result = degreeProgramSchema.safeParse(body);
    return result.success ? result.data : null;
}

const LOAD_TIMEOUT_MS = 8000;
export const LIVE_CATALOG_STORAGE_KEY = 'courseflow-live-catalog';
// Mirrors CATALOG_SOURCE_HEADER in backend/app/api/v1/endpoints/programs.py.
const CATALOG_SOURCE_HEADER = 'X-Catalog-Source';

interface ProgramCatalogState {
    livePrograms: Record<string, DegreeProgram>;
    loadProgram: (programId: string) => Promise<void>;
}

/** Stored programs that still match the schema; anything else is dropped rather than shown. */
function validStoredPrograms(stored: unknown): Record<string, DegreeProgram> {
    if (typeof stored !== 'object' || stored === null) return {};
    const programs: Record<string, DegreeProgram> = {};
    for (const [programId, body] of Object.entries(stored)) {
        const program = parseLiveProgram(body);
        if (program && program.id === programId) programs[programId] = program;
    }
    return programs;
}

export const useProgramCatalogStore = create<ProgramCatalogState>()(
    persist(
        (set) => ({
            livePrograms: {},
            loadProgram: async (programId) => {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);
                try {
                    const response = await fetch(resolveApiUrl(`/api/programs/${encodeURIComponent(programId)}`), {
                        headers: { Accept: 'application/json' },
                        signal: controller.signal,
                    });
                    if (!response.ok || response.headers.get(CATALOG_SOURCE_HEADER) === 'bundled') return;
                    const program = parseLiveProgram(await response.json());
                    if (program && program.id === programId) {
                        set((state) => ({ livePrograms: { ...state.livePrograms, [programId]: program } }));
                    }
                } catch {
                    // Offline or backend down: the last live program (or, on a first visit, the bundled catalog) stays.
                } finally {
                    clearTimeout(timeout);
                }
            },
        }),
        {
            name: LIVE_CATALOG_STORAGE_KEY,
            version: 1,
            storage: createJSONStorage(() => localStorage),
            partialize: ({ livePrograms }) => ({ livePrograms }),
            merge: (persisted, current) => ({
                ...current,
                livePrograms: validStoredPrograms((persisted as { livePrograms?: unknown } | undefined)?.livePrograms),
            }),
        }
    )
);

/** The program students see: the latest live one (fetched now or kept from a past visit), else the bundled catalog. */
export function useProgram(programId: string): DegreeProgram {
    const live = useProgramCatalogStore((state) => state.livePrograms[programId]);
    return live ?? getProgram(programId);
}
