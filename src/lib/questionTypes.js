/** Canonical question types stored in `questions.question_type`. */
export const QUESTION_TYPES = {
  MULTIPLE_CHOICE: 'multiple_choice',
  TRUE_FALSE: 'true_false',
  SHORT_ANSWER: 'short_answer',
  ESSAY: 'essay',
  IMAGE: 'image',
  CHECKBOX: 'checkbox',
}

/** Normalize legacy / parser aliases to canonical DB values. */
export function normalizeQuestionType(type) {
  if (!type) return QUESTION_TYPES.SHORT_ANSWER
  const t = String(type).toLowerCase().trim()

  if (t === 'mcq' || t === 'multiple_choice' || t === 'multiple choice') {
    return QUESTION_TYPES.MULTIPLE_CHOICE
  }
  if (t === 'true_false' || t === 'true/false' || t === 'boolean') {
    return QUESTION_TYPES.TRUE_FALSE
  }
  if (t === 'essay' || t === 'long_answer' || t === 'long answer') {
    // FIX Bug 1: essay is a valid canonical type — keep it as-is.
    // ExamBuilder renders it as "Short answer / Essay" in the UI.
    return QUESTION_TYPES.ESSAY
  }
  if (t === 'image' || t === 'image_based' || t === 'image-based') {
    return QUESTION_TYPES.IMAGE
  }
  if (t === 'checkbox' || t === 'checkbox_selection' || t === 'checkbox selection') {
    return QUESTION_TYPES.CHECKBOX
  }
  return QUESTION_TYPES.SHORT_ANSWER
}

export function isChoiceType(type) {
  const t = normalizeQuestionType(type)
  return t === QUESTION_TYPES.MULTIPLE_CHOICE || t === QUESTION_TYPES.TRUE_FALSE || t === QUESTION_TYPES.CHECKBOX
}