import { jsonBody, sendAdminRequest } from '@/features/admin/api/request';
import type { AdminRequestResult } from '@/features/admin/api/request';
import type { AdminCourse } from '@/features/admin/utils/courseForm';
import type { components } from '@/types/api';

export type ProgramResetResult = components['schemas']['ProgramResetResult'];

/** POST /api/v1/catalog/{programId}/reset: removes every course and basket from the program. */
export function resetProgram(programId: string, confirmProgramId: string): Promise<AdminRequestResult<ProgramResetResult>> {
    return sendAdminRequest(`/api/v1/catalog/${encodeURIComponent(programId)}/reset`, {
        method: 'POST',
        ...jsonBody({ confirmProgramId }),
    });
}

/** PUT /api/v1/catalog/{programId}/courses/{courseId}: adds an existing course to the program as well. */
export function addCourseToProgram(programId: string, courseId: string): Promise<AdminRequestResult<AdminCourse>> {
    return sendAdminRequest(
        `/api/v1/catalog/${encodeURIComponent(programId)}/courses/${encodeURIComponent(courseId)}`,
        { method: 'PUT' }
    );
}
