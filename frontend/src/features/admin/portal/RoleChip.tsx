import { BadgeCheck } from 'lucide-react';
import { ROLE_LABELS } from '@/features/admin/utils/staffRoles';
import type { StaffRole } from '@/features/admin/utils/staffRoles';

export function RoleChip({ role }: { role: StaffRole }) {
    return (
        <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-sm font-medium text-accent-strong"
            data-testid="staff-role-chip"
        >
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            {ROLE_LABELS[role]}
        </span>
    );
}
