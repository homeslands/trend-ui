export type CloneWizardStepId = 'type' | 'items' | 'dates' | 'confirm'

/** Bước "Món" chỉ có khi Tạo (không phải Nhân bản) và có thực đơn để chép. */
export const getCloneWizardSteps = ({
  canCopy,
  isDuplicate,
}: {
  canCopy: boolean
  isDuplicate: boolean
}): CloneWizardStepId[] =>
  canCopy && !isDuplicate
    ? ['type', 'items', 'dates', 'confirm']
    : ['type', 'dates', 'confirm']
