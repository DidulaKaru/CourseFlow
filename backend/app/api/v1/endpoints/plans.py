"""Study plan validation endpoints."""

from fastapi import APIRouter, HTTPException, status

from app.api.deps import DbSession
from app.core.ast_evaluator import evaluate_prerequisite_with_diagnostics
from app.schemas.curriculum import Course, DegreeProgram, is_elective
from app.schemas.plans import (
    BasketValidationDetail,
    PlanValidationRequest,
    PlanValidationResponse,
    PrerequisiteValidationDetail,
    SemesterValidationDetail,
)
from app.services import program_service

router = APIRouter()


def basket_progress(program: DegreeProgram, planned_course_ids: set[str]) -> list[BasketValidationDetail]:
    """Planned credits toward each basket; only courses the program holds count."""
    credits_by_id = {course.id: course.total_credits for course in program.courses}
    details: list[BasketValidationDetail] = []
    for basket in program.baskets:
        planned = sum(credits_by_id.get(course_id, 0) for course_id in basket.course_ids if course_id in planned_course_ids)
        details.append(
            BasketValidationDetail(
                basket_id=basket.id,
                name=basket.name,
                required_credits=basket.required_credits,
                planned_credits=planned,
                is_satisfied=planned >= basket.required_credits,
            )
        )
    return details


@router.post(
    "/validate",
    response_model=PlanValidationResponse,
    summary="Validate Study Plan Constraints",
    description="Validates per-semester credit minimums (>= 18 credits), term caps, and prerequisite AST satisfiability.",
)
def validate_plan(request: PlanValidationRequest, db: DbSession) -> PlanValidationResponse:
    """Validate a student's study plan against the active curriculum rules."""
    program = program_service.read_program(db, request.program_id)
    if not program:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Degree program '{request.program_id}' was not found.",
        )

    selected_electives_set = set(request.selected_elective_ids)
    completed_courses_set = set(request.completed_course_ids)

    # 1. Identify all planned courses
    planned_courses: list[Course] = []
    for course in program.courses:
        if is_elective(course.type):
            if course.id in selected_electives_set:
                planned_courses.append(course)
        else:
            planned_courses.append(course)

    # 2. Map courses to discrete semester windows and calculate term loads
    semester_courses_map: dict[int, list[str]] = {s: [] for s in range(1, program.semesters_count + 1)}
    semester_credits_map: dict[int, int] = {s: 0 for s in range(1, program.semesters_count + 1)}

    for course in planned_courses:
        if course.credit_distribution:
            for dist in course.credit_distribution:
                sem = dist.semester_index
                if 1 <= sem <= program.semesters_count:
                    semester_credits_map[sem] += dist.credits_allocated
                    if course.id not in semester_courses_map[sem]:
                        semester_courses_map[sem].append(course.id)
        else:
            sem = course.recommended_semester
            if 1 <= sem <= program.semesters_count:
                semester_credits_map[sem] += course.total_credits
                semester_courses_map[sem].append(course.id)

    # 3. Validate semester credit loads
    semester_details: list[SemesterValidationDetail] = []
    warnings: list[str] = []
    errors: list[str] = []
    overall_valid = True

    for sem in range(1, program.semesters_count + 1):
        credits_in_sem = semester_credits_map[sem]
        term_valid = True
        term_warning: str | None = None

        if credits_in_sem < program.min_credits_per_semester:
            term_valid = False
            term_warning = (
                f"Semester {sem} load ({credits_in_sem} cr) falls below the minimum "
                f"{program.min_credits_per_semester} credits requirement."
            )
            warnings.append(term_warning)
        elif credits_in_sem > program.max_credits_per_semester:
            term_valid = False
            term_warning = (
                f"Semester {sem} load ({credits_in_sem} cr) exceeds term cap of "
                f"{program.max_credits_per_semester} credits."
            )
            warnings.append(term_warning)

        semester_details.append(
            SemesterValidationDetail(
                semester_index=sem,
                total_credits=credits_in_sem,
                is_valid=term_valid,
                warning=term_warning,
                course_ids=semester_courses_map[sem],
            )
        )

    # 4. Validate prerequisite AST satisfiability & co-requisite rules
    prereq_details: list[PrerequisiteValidationDetail] = []

    # Track courses completed prior to each semester
    courses_prior_to_sem: set[str] = set(completed_courses_set)
    credits_prior_to_sem = 0

    for sem in range(1, program.semesters_count + 1):
        sem_course_ids = semester_courses_map[sem]
        sem_courses = [c for c in planned_courses if c.id in sem_course_ids]

        for course in sem_courses:
            # Check mandatory co-requisites (must be registered in same term or prior term)
            if course.corequisites:
                for coreq_id in course.corequisites:
                    if coreq_id not in sem_course_ids and coreq_id not in courses_prior_to_sem:
                        coreq_warning = (
                            f"Mandatory co-requisite '{coreq_id}' for {course.code} is missing "
                            f"in Semester {sem} and was not completed previously."
                        )
                        warnings.append(coreq_warning)

            if course.prerequisite_rule:
                diag = evaluate_prerequisite_with_diagnostics(
                    course.prerequisite_rule,
                    courses_prior_to_sem,
                    credits_prior_to_sem,
                )

                if not diag.is_satisfied:
                    overall_valid = False
                    errors.append(
                        f"Unmet prerequisite for {course.code} in Semester {sem}: {diag.summary}"
                    )

                prereq_details.append(
                    PrerequisiteValidationDetail(
                        course_id=course.id,
                        course_title=course.title,
                        is_satisfied=diag.is_satisfied,
                        missing_prerequisite_ids=diag.missing_course_ids,
                        credit_deficit=diag.credit_deficit,
                        summary=diag.summary,
                    )
                )

        # Accumulate courses and credits for subsequent semesters
        for course in sem_courses:
            courses_prior_to_sem.add(course.id)
            credits_prior_to_sem += course.total_credits

    # 5. Calculate cumulative degree totals
    total_planned = sum(c.total_credits for c in planned_courses)
    total_earned = sum(
        c.total_credits for c in program.courses if c.id in completed_courses_set
    )
    baskets = basket_progress(program, {course.id for course in planned_courses})
    meets_total = total_planned >= program.total_credits_required
    is_grad_eligible = meets_total and all(basket.is_satisfied for basket in baskets)

    if not meets_total:
        warnings.append(
            f"Planned credits ({total_planned} cr) fall short of the "
            f"{program.total_credits_required} credits graduation requirement."
        )
    for basket in baskets:
        if not basket.is_satisfied:
            warnings.append(
                f"{basket.name}: {basket.planned_credits} of {basket.required_credits} required credits planned."
            )

    return PlanValidationResponse(
        is_valid=overall_valid,
        total_planned_credits=total_planned,
        total_earned_credits=total_earned,
        total_credits_required=program.total_credits_required,
        is_graduation_eligible=is_grad_eligible,
        baskets=baskets,
        semesters=semester_details,
        prerequisite_validations=prereq_details,
        errors=errors,
        warnings=warnings,
    )
