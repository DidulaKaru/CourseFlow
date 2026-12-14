"""Tests for curriculum Pydantic schemas and contract fidelity."""

import json
from pathlib import Path

import pytest
from app.main import app
from app.schemas.curriculum import (
    Course,
    CourseRuleNode,
    CourseType,
    CreditDistribution,
    CreditThresholdRuleNode,
    DegreeProgram,
    LogicalRuleNode,
    SemesterTerm,
)
from pydantic import ValidationError


def test_course_rule_node_serialization():
    """Verify CourseRuleNode supports camelCase alias and defaults."""
    node = CourseRuleNode.model_validate({"courseId": "EC101"})
    assert node.type == "COURSE"
    assert node.course_id == "EC101"

    dumped = node.model_dump(by_alias=True)
    assert dumped == {"type": "COURSE", "courseId": "EC101"}


def test_credit_threshold_node():
    """Verify CreditThresholdRuleNode validates positive credits."""
    node = CreditThresholdRuleNode.model_validate({"minCredits": 30})
    assert node.type == "CREDIT_THRESHOLD"
    assert node.min_credits == 30

    with pytest.raises(ValidationError):
        CreditThresholdRuleNode.model_validate({"minCredits": -5})


def test_recursive_logical_rule_node():
    """Verify compound recursive AST parses correctly: (EC101 AND EC102) OR (EC105 AND Credits >= 30)."""
    raw_ast = {
        "type": "OR",
        "children": [
            {
                "type": "AND",
                "children": [
                    {"type": "COURSE", "courseId": "EC101"},
                    {"type": "COURSE", "courseId": "EC102"},
                ],
            },
            {
                "type": "AND",
                "children": [
                    {"type": "COURSE", "courseId": "EC105"},
                    {"type": "CREDIT_THRESHOLD", "minCredits": 30},
                ],
            },
        ],
    }

    ast = LogicalRuleNode.model_validate(raw_ast)
    assert ast.type == "OR"
    assert len(ast.children) == 2
    assert isinstance(ast.children[0], LogicalRuleNode)
    assert ast.children[0].type == "AND"

    # Verify round-trip serialization by alias
    dumped = ast.model_dump(by_alias=True)
    assert dumped == raw_ast


def test_credit_distribution_validation():
    """Verify CreditDistribution enforces bounds on semesterIndex and creditsAllocated."""
    dist = CreditDistribution.model_validate(
        {"semesterIndex": 7, "creditsAllocated": 3}
    )
    assert dist.semester_index == 7
    assert dist.credits_allocated == 3

    # Semester index must be between 1 and 8
    with pytest.raises(ValidationError):
        CreditDistribution.model_validate({"semesterIndex": 0, "creditsAllocated": 3})

    with pytest.raises(ValidationError):
        CreditDistribution.model_validate({"semesterIndex": 9, "creditsAllocated": 3})


def test_mock_course_parsing():
    """Verify Course model parses the official mock_course.json data."""
    repo_root = Path(__file__).resolve().parent.parent.parent
    mock_file = (repo_root / "frontend" / "src" / "data" / "mock_course.json" if (repo_root / "frontend" / "src" / "data" / "mock_course.json").exists() else repo_root / "src" / "data" / "mock_course.json")
    assert mock_file.exists(), f"mock_course.json not found at {mock_file}"

    with open(mock_file, encoding="utf-8") as f:
        mock_data = json.load(f)

    course = Course.model_validate(mock_data)
    assert course.id == "CE4001"
    assert course.code == "CE4001"
    assert course.type == CourseType.CORE
    assert course.total_credits == 6
    assert course.duration_semesters == 2
    assert course.recommended_semester == 7
    assert len(course.credit_distribution) == 2
    assert course.offered_semesters == [SemesterTerm.BOTH]


    assert course.corequisites == ["CE4002"]

    # Verify AST structure
    assert course.prerequisite_rule is not None
    assert isinstance(course.prerequisite_rule, LogicalRuleNode)
    assert course.prerequisite_rule.type == "AND"
    assert len(course.prerequisite_rule.children) == 3

    # Serialized keys must match source JSON keys exactly
    dumped = course.model_dump(by_alias=True)
    assert set(dumped.keys()) == set(mock_data.keys())


def test_a_capstone_is_a_core_course_not_a_type_of_its_own():
    assert {member.value for member in CourseType} == {"CORE", "GENERAL_ELECTIVE", "TECHNICAL_ELECTIVE", "LAB"}
    assert "CAPSTONE" not in CourseType.__members__
    mock_file = Path(__file__).resolve().parents[2] / "frontend" / "src" / "data" / "mock_course.json"
    with pytest.raises(ValidationError) as rejected:
        Course.model_validate({**json.loads(mock_file.read_text(encoding="utf-8")), "type": "CAPSTONE"})
    assert rejected.value.errors()[0]["loc"] == ("type",)


def test_degree_program_defaults():
    """Verify DegreeProgram container defaults conform to system invariants."""
    program = DegreeProgram(
        id="computer-eng",
        name="Computer Engineering",
        department="Department of Computer Engineering",
    )
    assert program.total_credits_required == 150
    assert program.min_credits_per_semester == 18
    assert program.max_credits_per_semester == 24
    assert program.semesters_count == 8
    assert program.courses == []


def test_openapi_schema_contains_curriculum_definitions():
    """Verify OpenAPI schema generated by FastAPI contains all curriculum models in camelCase."""
    schema = app.openapi()
    schemas = schema["components"]["schemas"]

    required_models = [
        "Course",
        "CourseRuleNode",
        "CreditThresholdRuleNode",
        "LogicalRuleNode",
        "CreditDistribution",
        "DegreeProgram",
        "CourseType",
        "SemesterTerm",
    ]
    for model_name in required_models:
        assert model_name in schemas, f"Missing {model_name} in OpenAPI schemas"

    course_props = schemas["Course"]["properties"]
    assert "totalCredits" in course_props
    assert "creditDistribution" in course_props
    assert "recommendedSemester" in course_props
    assert "prerequisiteRule" in course_props

    program_props = schemas["DegreeProgram"]["properties"]
    assert "totalCreditsRequired" in program_props
    assert "minCreditsPerSemester" in program_props
    assert "maxCreditsPerSemester" in program_props


def test_jobs_extracted_before_the_ge_te_split_ask_the_reviewer_for_the_type():
    """Stored extraction results may still say ELECTIVE; the reviewer must now choose general or technical."""
    from app.schemas.extraction import ExtractedCourse

    assert ExtractedCourse.model_validate({"courseType": "ELECTIVE"}).course_type is None
    assert ExtractedCourse.model_validate({"courseType": "GENERAL_ELECTIVE"}).course_type == "GENERAL_ELECTIVE"
