import { normalizeQuestionType } from '../lib/questionTypes'
import { questionService } from './supabase'

export function mapDbQuestionToBuilder(q) {
  let correct_idx = 0
  let correct_answers = null
  if (q.question_type === 'multiple_choice' && Array.isArray(q.options)) {
    const idx = q.options.indexOf(q.correct_answer)
    if (idx !== -1) correct_idx = idx
  } else if (q.question_type === 'checkbox' && q.correct_answer) {
    try {
      correct_answers = JSON.parse(q.correct_answer)
    } catch {
      correct_answers = null
    }
  }
  return {
    id: q.id,
    _id: q.id,
    question_text: q.question_text,
    question_type: normalizeQuestionType(q.question_type),
    marks: q.marks,
    options: q.options?.length ? [...q.options] : ['', '', '', ''],
    correct_idx: q.question_type === 'true_false' ? (q.correct_answer === 'false' ? 1 : 0) : correct_idx,
    image_url: q.image_url || null,
    correct_answers: correct_answers
  }
}

/**
 * Persist builder question state to the `questions` table (exams & assignments).
 */
export async function syncQuestionsForAssessment(assessmentId, questions, { publish = false } = {}) {
  const toSave = publish
    ? questions
    : questions.filter(q => q.question_text?.trim())

  const existingQs = await questionService.getQuestions(assessmentId)
  const existingIds = new Set((existingQs || []).map(q => q.id))
  const keptIds = new Set()
  const saved = []

  for (let i = 0; i < toSave.length; i++) {
    const q = toSave[i]
    // Sanitize question text: remove inline image markdown that duplicates
    // the dedicated `image_url` field and deduplicate repeated inline images.
    const sanitizeMarkdownImages = (text = '', mainUrl = null) => {
      if (!text) return ''
      const mdRegex = /!\[([^\]]*)\]\(([^)]+)\)/g
      const found = []
      let m
      while ((m = mdRegex.exec(text)) !== null) {
        found.push({ alt: m[1] || 'Image', src: m[2] })
      }
      if (!found.length) return text
      // Keep unique srcs in order
      const seen = new Set()
      const unique = []
      for (const f of found) {
        if (!seen.has(f.src)) {
          seen.add(f.src)
          unique.push(f)
        }
      }
      // If a main image_url is present, remove any inline occurrence that
      // exactly matches it to avoid rendering the same image twice.
      const filtered = unique.filter(u => !(mainUrl && u.src === mainUrl))
      // Rebuild text with plain text (remove all inline image markdown and
      // re-append only the filtered unique images at the end).
      let plain = text.replace(mdRegex, '').trim()
      if (filtered.length) {
        plain = plain + '\n' + filtered.map(i => `![${i.alt}](${i.src})`).join('')
      }
      return plain
    }
    const canonicalType = normalizeQuestionType(q.question_type)
    let correctAnswer = ''
    if (canonicalType === 'multiple_choice') {
      correctAnswer = q.options?.[q.correct_idx] ?? ''
    } else if (canonicalType === 'true_false') {
      correctAnswer = q.correct_idx === 1 ? 'false' : 'true'
    } else if (canonicalType === 'checkbox') {
      // For checkbox, store correct_answers as JSON string in correct_answer field
      correctAnswer = Array.isArray(q.correct_answers) ? JSON.stringify(q.correct_answers) : null
    }
    const qPayload = {
      question_text: (sanitizeMarkdownImages(q.question_text, q.image_url) || '').trim(),
      question_type: canonicalType,
      marks: Math.max(1, parseInt(q.marks, 10) || 1),
      order_number: i + 1,
      options: (canonicalType === 'multiple_choice' || canonicalType === 'checkbox') ? (q.options || []).filter(o => o?.trim()) : null,
      correct_answer: correctAnswer || null,
      image_url: q.image_url || null
    }

    let row
    try {
      if (q.id && existingIds.has(q.id)) {
        row = await questionService.updateQuestion(q.id, qPayload)
        keptIds.add(q.id)
      } else {
        row = await questionService.addQuestion(assessmentId, qPayload)
        if (row?.id) keptIds.add(row.id)
      }
    } catch (err) {
      // Re-throw with payload context for easier debugging in the UI console
      const e = new Error(`Error saving question (type=${qPayload.question_type}): ${err.message}`)
      e.cause = { original: err, payload: qPayload }
      throw e
    }
    saved.push({ ...row, originalId: q._id })
  }

  for (const eq of existingQs || []) {
    if (!keptIds.has(eq.id)) await questionService.deleteQuestion(eq.id)
  }

  return saved.filter(Boolean).map((q, idx) => {
    let correct_idx = 0
    let correct_answers = null
    if (q.question_type === 'multiple_choice' && Array.isArray(q.options)) {
      const idx = q.options.indexOf(q.correct_answer)
      if (idx !== -1) correct_idx = idx
    } else if (q.question_type === 'checkbox' && q.correct_answer) {
      try {
        correct_answers = JSON.parse(q.correct_answer)
      } catch {
        correct_answers = null
      }
    } else if (q.question_type === 'true_false') {
      correct_idx = q.correct_answer === 'false' ? 1 : 0
    }
    return {
      id: q.id,
      _id: q.originalId || q.id,
      question_text: q.question_text,
      question_type: q.question_type,
      marks: q.marks,
      options: q.options?.length ? [...q.options] : ['', '', '', ''],
      correct_idx: correct_idx,
      image_url: q.image_url || null,
      correct_answers: correct_answers,
      images: [] // Ensure images array is always present
    }
  })
}
