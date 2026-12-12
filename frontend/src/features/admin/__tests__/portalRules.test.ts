import { describe, expect, it } from 'vitest';
import {
    ADMIN_ACCOUNTS_HASH,
    ADMIN_BASKETS_HASH,
    ADMIN_COURSES_HASH,
    ADMIN_HASH,
    MIS_UPLOADS_HASH,
    PLANNER_HASH,
    misReviewHash,
    parseHashRoute,
} from '@/core/hashRoute';
import { getProgramCourses } from '@/data/mockCourses';
import { useAuthStore } from '@/features/admin/store/authStore';
import { adminCourseToCourse } from '@/features/admin/utils/courseForm';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import { describePrerequisites, filterCourses, groupBySemester } from '@/features/admin/utils/courseList';
import { countJobs, recentJobs } from '@/features/admin/utils/jobSummary';
import { canOpenPage, navPageFor, selectVisibleNav } from '@/features/admin/utils/portalAccess';
import { ROLE_LABELS, ROLE_SUMMARIES } from '@/features/admin/utils/staffRoles';
import type { ExtractionJob, ExtractionJobStatus } from '@/features/mis/utils/uploadRules';
import { ADMIN_PERMISSIONS, REVIEWER_PERMISSIONS } from './authFixtures';

type AuthState = ReturnType<typeof useAuthStore.getState>;

function stateWith(permissions: string[] | null): AuthState {
    return {
        ...useAuthStore.getState(),
        token: permissions ? 'token-1' : null,
        user: permissions
            ? { username: 'someone', role: permissions === ADMIN_PERMISSIONS ? 'ADMIN' : 'FACULTY_REVIEWER', permissions }
            : null,
    };
}

function job(jobId: string, status: ExtractionJobStatus, createdAt: string): ExtractionJob {
    return {
        jobId,
        filename: `${jobId}.pdf`,
        contentType: 'application/pdf',
        fileHash: jobId,
        status,
        hasDocument: true,
        createdAt,
        updatedAt: createdAt,
    };
}

const asAdminCourses = (programId: string): AdminCourse[] =>
    getProgramCourses(programId).map((course) => ({ ...course, updatedAt: null }));

describe('portal hash routes (CF-215)', () => {
    it.each([
        ['', { name: 'planner' }],
        [PLANNER_HASH, { name: 'planner' }],
        ['#/administrator', { name: 'planner' }],
        [ADMIN_HASH, { name: 'admin-overview' }],
        [`${ADMIN_HASH}/`, { name: 'admin-overview' }],
        [ADMIN_COURSES_HASH, { name: 'admin-courses' }],
        [`${ADMIN_COURSES_HASH}/`, { name: 'admin-courses' }],
        [ADMIN_BASKETS_HASH, { name: 'admin-baskets' }],
        [ADMIN_ACCOUNTS_HASH, { name: 'admin-accounts' }],
        [MIS_UPLOADS_HASH, { name: 'mis-uploads' }],
        [misReviewHash('job-7'), { name: 'mis-review', jobId: 'job-7' }],
        ['#/admin/settings', { name: 'admin-overview' }],
        ['#/admin/uploads/job-7', { name: 'admin-overview' }],
    ])('parses %j', (hash, route) => {
        expect(parseHashRoute(hash)).toEqual(route);
    });

    it('keeps the uploads and review addresses stable for existing links', () => {
        expect(MIS_UPLOADS_HASH).toBe('#/admin/uploads');
        expect(misReviewHash('abc')).toBe('#/admin/uploads/abc/review');
    });
});

describe('portal access by role (CF-215)', () => {
    it('shows administrators every section', () => {
        const nav = selectVisibleNav(stateWith(ADMIN_PERMISSIONS)).map((item) => item.label);

        expect(nav).toEqual(['Overview', 'Courses', 'Baskets', 'Syllabus uploads', 'Accounts']);
        expect(canOpenPage('admin-courses')(stateWith(ADMIN_PERMISSIONS))).toBe(true);
        expect(canOpenPage('admin-baskets')(stateWith(ADMIN_PERMISSIONS))).toBe(true);
        expect(canOpenPage('admin-accounts')(stateWith(ADMIN_PERMISSIONS))).toBe(true);
    });

    it('hides course management from lecturers but keeps uploads and reviews', () => {
        const lecturer = stateWith(REVIEWER_PERMISSIONS);

        expect(selectVisibleNav(lecturer).map((item) => item.label)).toEqual(['Overview', 'Syllabus uploads']);
        expect(canOpenPage('admin-courses')(lecturer)).toBe(false);
        expect(canOpenPage('admin-baskets')(lecturer)).toBe(false);
        expect(canOpenPage('admin-accounts')(lecturer)).toBe(false);
        expect(canOpenPage('mis-uploads')(lecturer)).toBe(true);
        expect(canOpenPage('mis-review')(lecturer)).toBe(true);
    });

    it('trusts the permissions the server sent, not the role name', () => {
        const adminWithoutCourses: AuthState = {
            ...stateWith(REVIEWER_PERMISSIONS),
            user: { username: 'odd', role: 'ADMIN', permissions: REVIEWER_PERMISSIONS },
        };

        expect(canOpenPage('admin-courses')(adminWithoutCourses)).toBe(false);
        expect(canOpenPage('mis-uploads')(stateWith([]))).toBe(false);
        expect(canOpenPage('admin-overview')(stateWith([]))).toBe(true);
    });

    it('files a review under the uploads section', () => {
        expect(navPageFor('mis-review')).toBe('mis-uploads');
        expect(navPageFor('admin-courses')).toBe('admin-courses');
    });

    it('names both roles in plain words', () => {
        expect(ROLE_LABELS).toEqual({ ADMIN: 'Administrator', FACULTY_REVIEWER: 'Lecturer' });
        expect(ROLE_SUMMARIES.FACULTY_REVIEWER).toContain('As a lecturer you can upload syllabi');
        expect(ROLE_SUMMARIES.ADMIN).toContain('As an administrator');
    });
});

describe('upload summary (CF-215)', () => {
    const jobs = [
        job('a', 'EXTRACTED', '2026-11-20T09:00:00Z'),
        job('b', 'EXTRACTED', '2026-11-26T09:00:00Z'),
        job('c', 'PENDING', '2026-11-21T09:00:00Z'),
        job('d', 'PROCESSING', '2026-11-25T09:00:00Z'),
        job('e', 'FAILED', '2026-11-22T09:00:00Z'),
        job('f', 'COMMITTED', '2026-11-24T09:00:00Z'),
        job('g', 'COMMITTED', '2026-11-23T09:00:00Z'),
    ];

    it('counts uploads by what staff need to do next', () => {
        expect(countJobs(jobs)).toEqual({ waitingForReview: 2, processing: 2, failed: 1, committed: 2 });
        expect(countJobs([])).toEqual({ waitingForReview: 0, processing: 0, failed: 0, committed: 0 });
    });

    it('lists the five newest uploads first without reordering the input', () => {
        expect(recentJobs(jobs).map((entry) => entry.jobId)).toEqual(['b', 'd', 'f', 'g', 'e']);
        expect(jobs[0].jobId).toBe('a');
    });
});

describe('course list helpers (CF-215)', () => {
    it.each(['computer-eng', 'electrical-eng'])('groups every %s course under its starting semester in code order', (programId) => {
        const courses = asAdminCourses(programId);
        const groups = groupBySemester(courses);

        expect(groups.map((group) => group.semester)).toEqual([...groups.map((group) => group.semester)].sort((a, b) => a - b));
        expect(groups.reduce((sum, group) => sum + group.courses.length, 0)).toBe(courses.length);
        for (const group of groups) {
            expect(group.courses.every((course) => course.recommendedSemester === group.semester)).toBe(true);
            const codes = group.courses.map((course) => course.code);
            expect(codes).toEqual([...codes].sort((a, b) => a.localeCompare(b)));
        }
    });

    it('searches by code or title, ignoring case and spaces', () => {
        const courses = asAdminCourses('computer-eng');
        const sample = courses[0];

        expect(filterCourses(courses, `  ${sample.code.toLowerCase()} `).map((course) => course.id)).toContain(sample.id);
        expect(filterCourses(courses, sample.title.toUpperCase()).map((course) => course.id)).toContain(sample.id);
        expect(filterCourses(courses, '')).toHaveLength(courses.length);
        expect(filterCourses(courses, 'no course is called this')).toEqual([]);
    });

    it('summarises prerequisite rules for the list', () => {
        expect(describePrerequisites(null)).toBe('No prerequisites');
        expect(describePrerequisites(undefined)).toBe('No prerequisites');
        expect(
            describePrerequisites({
                type: 'AND',
                children: [
                    { type: 'COURSE', courseId: 'CO1010' },
                    { type: 'CREDIT_THRESHOLD', minCredits: 30 },
                ],
            })
        ).toBe('CO1010 AND ≥ 30 Credits');
    });

    it('turns an API course into a catalog course, filling optional lists', () => {
        const minimal: AdminCourse = {
            id: 'CO9999',
            code: 'CO9999',
            title: 'Special Topics',
            description: '',
            totalCredits: 3,
            durationSemesters: 1,
            recommendedSemester: 7,
            type: 'TECHNICAL_ELECTIVE',
        };

        expect(adminCourseToCourse(minimal)).toEqual({
            ...minimal,
            creditDistribution: [],
            prerequisiteRule: null,
            corequisites: [],
            offeredSemesters: [],
            syllabusObjectives: [],
            contactHours: undefined,
        });
    });
});
