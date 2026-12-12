import type { BasketWrite, CreditBasket } from '@/features/admin/api/baskets';
import type { Course } from '@/types/curriculum';

/** Form state. Credits stay a string so the field can be empty while the user types. */
export interface BasketFormValues {
    name: string;
    requiredCredits: string;
    courseIds: string[];
}

export type BasketFormField = keyof BasketFormValues;
export type BasketFormErrors = Partial<Record<BasketFormField, string>>;

const MAX_NAME_LENGTH = 100;

export function basketToFormValues(basket: CreditBasket | null): BasketFormValues {
    return basket
        ? { name: basket.name, requiredCredits: String(basket.requiredCredits), courseIds: [...basket.courseIds] }
        : { name: '', requiredCredits: '', courseIds: [] };
}

/** Total credits of the chosen courses: the most a basket can require. */
export function selectedCredits(courseIds: readonly string[], courses: readonly Pick<Course, 'id' | 'totalCredits'>[]): number {
    const chosen = new Set(courseIds);
    return courses.reduce((sum, course) => (chosen.has(course.id) ? sum + course.totalCredits : sum), 0);
}

/** Course ID to the name of the other basket that already holds it; a course counts toward one basket only. */
export function coursesInOtherBaskets(baskets: readonly CreditBasket[], editingBasketId: number | null): Map<string, string> {
    const taken = new Map<string, string>();
    for (const basket of baskets) {
        if (basket.id === editingBasketId) continue;
        for (const courseId of basket.courseIds) taken.set(courseId, basket.name);
    }
    return taken;
}

/** The same rules the server applies (backend/app/services/basket_service.py), so most mistakes never leave the form. */
export function validateBasketForm(
    values: BasketFormValues,
    courses: readonly Pick<Course, 'id' | 'totalCredits'>[],
    otherBasketNames: readonly string[]
): BasketFormErrors {
    const errors: BasketFormErrors = {};
    const name = values.name.trim();
    if (name === '') errors.name = 'Give the basket a name students will recognise.';
    else if (name.length > MAX_NAME_LENGTH) errors.name = `Keep the name under ${MAX_NAME_LENGTH} characters.`;
    else if (otherBasketNames.includes(name)) errors.name = 'Another basket in this program already has this name.';

    if (values.courseIds.length === 0) errors.courseIds = 'Choose at least one course for this basket.';

    const credits = Number(values.requiredCredits);
    const available = selectedCredits(values.courseIds, courses);
    if (values.requiredCredits.trim() === '' || !Number.isInteger(credits) || credits < 1) {
        errors.requiredCredits = 'Enter a whole number of credits, 1 or more.';
    } else if (values.courseIds.length > 0 && credits > available) {
        errors.requiredCredits = `The chosen courses add up to ${available} credits. Require ${available} or fewer, or add courses.`;
    }
    return errors;
}

export function toBasketWrite(values: BasketFormValues): BasketWrite {
    return { name: values.name.trim(), requiredCredits: Number(values.requiredCredits), courseIds: values.courseIds };
}
