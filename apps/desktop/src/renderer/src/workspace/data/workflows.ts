import { translate } from '@/i18n'
import { prepareWorkflow as prepareSharedWorkflow } from '@desktop/shared/workflow/workflows'
import type { CustomSkillRecord, GenerationRequest } from '@desktop/shared/workspace'
import type { PreparedWorkflow } from '@desktop/shared/workflow/workflows'

export * from '@desktop/shared/workflow/workflows'

export function prepareWorkflow(
  request: GenerationRequest,
  customSkills: CustomSkillRecord[] = [],
): PreparedWorkflow {
  return prepareSharedWorkflow(request, customSkills, translate)
}
